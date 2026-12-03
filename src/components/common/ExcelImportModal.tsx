import { ReusableSelect } from "@/components/ui/ReusableSelect";
/**
 * ExcelImportModal.tsx  (v2)
 *
 * Full-screen split-pane import modal:
 *   Left  → live scrollable data table of all uploaded rows
 *   Right → step panel (Template / Upload / Mapping & Preview / Result)
 *
 * For Inventory:
 *   • Fetches backend categories + units on open
 *   • Fuzzy-matches Excel "Category" + "Unit" columns to backend records
 *   • Unmatched values surface as mandatory dropdowns the user must resolve
 *   • Resolved category_id / unit_id are injected into every bulk payload row
 *
 * For Customer / Supplier: identical to v1 (no category/unit logic needed).
 */

import React, {
  FC,
  useRef,
  useState,
  useCallback,
  useEffect,
  useMemo,
} from "react";
import { createPortal } from "react-dom";
import * as XLSX from "xlsx";
import {
  X,
  Download,
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  ChevronRight,
  ChevronLeft,
  Loader2,
  AlertCircle,
  Table2,
  FileUp,
  Tag,
  Ruler,
  ArrowRight,
  Search,
  CheckCheck,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { QuickCreateProductModal } from "@/features/common/QuickCreate/QuickCreateProductModal";
import {
  ImportColumnDef,
  EntityType,
  getColumnsForEntity,
  validateAllRows,
  transformRowToPayload,
  isStockTrackingEnabled,
} from "./excelImportSchemas";
import { useApi } from "@/context/ApiContext";
import { useToast } from "@/context/ToastContext";
import { ENDPOINTS, getShopId } from "@/services/endpoints";
import { utilityApi } from "@/services/api/utility";
import { shopApi } from "@/services/api/shop";
import { inventoryApi } from "@/services/api/inventory";

// ─── Types ───────────────────────────────────────────────────────────────────

interface ExcelImportModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  entityType: EntityType;
  onCompleteStockImport?: () => void;
}

type Step = "intro" | "upload" | "mapping" | "submitting" | "result";

interface ParsedRow {
  _rowIndex: number;
  [key: string]: any;
}

interface RowValidationError {
  rowIndex: number;
  errors: Record<string, string>;
}

interface FailedImportItem {
  rowNumber: number;
  name: string;
  error: string;
}

interface BackendRecord { id: string; name: string; }

// ─── Entity meta ─────────────────────────────────────────────────────────────

const ENTITY_META = {
  customer: {
    label: "Customers",
    bulkEndpoint: ENDPOINTS.CUSTOMERS + "/bulk",
    gradientFrom: "#7c3aed",
    gradientTo: "#a855f7",
    hasCategoryUnit: false,
  },
  supplier: {
    label: "Suppliers",
    bulkEndpoint: ENDPOINTS.SUPPLIERS + "/bulk",
    gradientFrom: "#2563eb",
    gradientTo: "#3b82f6",
    hasCategoryUnit: false,
  },
  inventory: {
    label: "Initial Stocks",
    bulkEndpoint: ENDPOINTS.INVENTORIES + "/bulk-import",
    gradientFrom: "#059669",
    gradientTo: "#10b981",
    hasCategoryUnit: true,
  },
  product: {
    label: "Products",
    bulkEndpoint: ENDPOINTS.INVENTORIES + "/bulk-import",
    gradientFrom: "#0284c7",
    gradientTo: "#38bdf8",
    hasCategoryUnit: true,
  },
} as const;

// ─── Helpers ─────────────────────────────────────────────────────────────────

function downloadSampleXlsx(columns: ImportColumnDef[], entityLabel: string, hasCategUnit = false) {
  const extraCols = hasCategUnit ? ["Category", "Unit"] : [];
  const headers = [...columns.map((c) => c.label), ...extraCols];
  const exampleRow = [
    ...columns.map((c) => c.example ?? ""),
    ...(hasCategUnit ? ["Electronics", "Pieces"] : []),
  ];
  const ws = XLSX.utils.aoa_to_sheet([headers, exampleRow]);
  ws["!cols"] = headers.map(() => ({ wch: 22 }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, entityLabel);
  XLSX.writeFile(wb, `${entityLabel.toLowerCase()}_import_template.xlsx`);
}

function parseXlsxFile(file: File): Promise<Record<string, any>[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = e.target?.result;
        const wb = XLSX.read(data, { type: "binary" });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows: Record<string, any>[] = XLSX.utils.sheet_to_json(ws, {
          defval: "",
          raw: false,
        });
        resolve(rows);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsBinaryString(file);
  });
}

function normalizeRows(
  rawRows: Record<string, any>[],
  columns: ImportColumnDef[],
  hasCategUnit: boolean
): ParsedRow[] {
  // Build label→key map from schema columns
  const labelToKey = Object.fromEntries(
    columns.map((c) => [c.label.toLowerCase().trim(), c.key])
  );
  // Also map category + unit column headers
  if (hasCategUnit) {
    labelToKey["category"] = "_category_text";
    labelToKey["category name"] = "_category_text";
    labelToKey["categories"] = "_category_text";
    labelToKey["product category"] = "_category_text";
    labelToKey["item category"] = "_category_text";
    labelToKey["unit"] = "_unit_text";
    labelToKey["unit name"] = "_unit_text";
    labelToKey["units"] = "_unit_text";
    labelToKey["uom"] = "_unit_text";
    labelToKey["unit of measure"] = "_unit_text";
  }

  return rawRows.map((raw, i) => {
    const row: ParsedRow = { _rowIndex: i + 2 };
    for (const [rawKey, val] of Object.entries(raw)) {
      const normalized = rawKey.toLowerCase().trim();
      const colKey = labelToKey[normalized] || normalized;
      row[colKey] = val;
    }
    return row;
  });
}

/** Fuzzy match: lowercase trim comparison */
function fuzzyMatch(text: string, records: BackendRecord[]): BackendRecord | null {
  const needle = text.trim().toLowerCase();
  if (!needle) return null;
  // Exact match first
  const exact = records.find((r) => r.name.toLowerCase() === needle);
  if (exact) return exact;
  // Starts-with match
  const sw = records.find((r) => r.name.toLowerCase().startsWith(needle));
  if (sw) return sw;
  // Contains match
  const contains = records.find((r) => r.name.toLowerCase().includes(needle));
  if (contains) return contains;
  return null;
}

/** Collect unique unmatched category/unit text values from rows */
function collectUnmatchedValues(
  rows: ParsedRow[],
  field: "_category_text" | "_unit_text",
  records: BackendRecord[]
): string[] {
  const uniqueTexts = [...new Set(rows.map((r) => String(r[field] || "").trim()).filter(Boolean))];
  return uniqueTexts.filter((t) => !fuzzyMatch(t, records));
}

/** Resolve category/unit status and names for a single row */
function resolveRowCategoryUnit(
  row: ParsedRow,
  hasCategoryUnit: boolean,
  categories: BackendRecord[],
  units: BackendRecord[],
  categoryMapping: Record<string, string>,
  unitMapping: Record<string, string>
) {
  if (!hasCategoryUnit) {
    return { catResolved: true, unitResolved: true, categoryName: "", unitName: "", catText: "", unitText: "" };
  }
  const catText = String(row._category_text || "").trim();
  const unitText = String(row._unit_text || "").trim();
  const resolvedCatId = catText
    ? (categoryMapping[catText] || fuzzyMatch(catText, categories)?.id || null)
    : null;
  const resolvedUnitId = unitText
    ? (unitMapping[unitText] || fuzzyMatch(unitText, units)?.id || null)
    : null;
  const catResolved = !catText || !!resolvedCatId;
  const unitResolved = !unitText || !!resolvedUnitId;
  const categoryName = resolvedCatId ? (categories.find((c) => c.id === resolvedCatId)?.name || catText) : catText;
  const unitName = resolvedUnitId ? (units.find((u) => u.id === resolvedUnitId)?.name || unitText) : unitText;
  return { catResolved, unitResolved, categoryName, unitName, catText, unitText };
}

/** Parse partial failure details from bulk import response ({ detail: { msg, errors }, data }) */
function parseBulkPartialErrors(res: any): {
  byName: Map<string, string>;
  errorList: string[];
  fallbackMessage: string;
} {
  const byName = new Map<string, string>();
  const errorList: string[] = [];

  const addErrorEntry = (rawEntry: string) => {
    const trimmed = rawEntry.trim();
    if (!trimmed) return;
    errorList.push(trimmed);
    const match = trimmed.match(/^['"]?([^'":]+?)['"]?\s*:\s*(.+)$/);
    if (match) {
      const nameKey = match[1].trim().toLowerCase();
      const reason = match[2].trim();
      if (nameKey && reason && !byName.has(nameKey)) {
        byName.set(nameKey, reason);
      }
    }
  };

  const rawErrorsArray = Array.isArray(res?.detail?.errors)
    ? res.detail.errors
    : Array.isArray(res?.errors)
      ? res.errors
      : null;

  if (rawErrorsArray) {
    for (const item of rawErrorsArray) {
      if (typeof item === "string") {
        addErrorEntry(item);
      } else if (item && typeof item === "object") {
        const itemName = String(item.name || item.product_name || item.title || "").trim();
        const itemReason = String(item.error || item.reason || item.message || item.detail || "").trim();
        if (itemName && itemReason) {
          byName.set(itemName.toLowerCase(), itemReason);
          errorList.push(`${itemName}: ${itemReason}`);
        } else if (itemReason) {
          addErrorEntry(itemReason);
        }
      }
    }
  }

  const detailMsg = String(res?.detail?.msg || res?.msg || res?.message || "").trim();
  if (detailMsg) {
    const failedIdx = detailMsg.search(/\bfailed\s*:/i);
    if (failedIdx !== -1) {
      let afterFailed = detailMsg.slice(failedIdx).replace(/^failed\s*:\s*/i, "").trim();
      // Strip matching outer closing parenthesis from "... (99 created, 1 failed: ...)"
      if (detailMsg.slice(0, failedIdx).includes("(") && afterFailed.endsWith(")")) {
        afterFailed = afterFailed.slice(0, -1).trim();
      }
      const parts = afterFailed.split(/;\s*|\s*,\s*(?=['"])/).map((p) => p.trim()).filter(Boolean);
      for (const part of parts) {
        addErrorEntry(part);
      }
    }
  }

  return {
    byName,
    errorList,
    fallbackMessage: errorList[0] || detailMsg || "Failed to import item on server.",
  };
}

// ─── Step Indicator ───────────────────────────────────────────────────────────

const VISIBLE_STEPS = [
  { id: "intro" as Step, label: "Template" },
  { id: "upload" as Step, label: "Upload" },
  { id: "mapping" as Step, label: "Preview" },
  { id: "result" as Step, label: "Done" },
];

const StepIndicator: FC<{ current: Step }> = ({ current }) => {
  const currentIdx = VISIBLE_STEPS.findIndex((s) => s.id === current);
  const isDone = current === "result";

  return (
    <div className="flex items-center gap-0 w-full">
      {VISIBLE_STEPS.map((step, idx) => {
        const done = idx < currentIdx || isDone;
        const active = idx === currentIdx && !isDone;
        return (
          <React.Fragment key={step.id}>
            <div className="flex flex-col items-center gap-1 shrink-0">
              <div
                className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-medium transition-all duration-300 ${done || active ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-400"}`}
              >
                {done ? <CheckCircle2 size={14} /> : idx + 1}
              </div>
              <span className={`text-[11px] font-medium leading-none whitespace-nowrap mt-1 ${active ? "text-slate-900" : done ? "text-slate-600" : "text-slate-400"}`}>
                {step.label}
              </span>
            </div>
            {idx < VISIBLE_STEPS.length - 1 && (
              <div
                className={`flex-1 h-px mx-2 transition-all duration-500 ${idx < currentIdx || isDone ? "bg-slate-900" : "bg-slate-200"}`}
              />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
};

// ─── Data Table (left panel of preview/mapping step) ─────────────────────────

const DataTable: FC<{
  rows: ParsedRow[];
  columns: ImportColumnDef[];
  hasCategoryUnit: boolean;
  rowErrors: RowValidationError[];
  errorRowIndices: Set<number>;
  categories: BackendRecord[];
  units: BackendRecord[];
  categoryMapping: Record<string, string>;
  unitMapping: Record<string, string>;
  entityType?: EntityType;
  filterMode: "all" | "errors";
  onFilterModeChange: (mode: "all" | "errors") => void;
  onRowChange?: (rowIndex: number, key: string, value: any) => void;
  onDeleteRow?: (rowIndex: number) => void;
}> = ({
  rows,
  columns,
  hasCategoryUnit,
  rowErrors,
  errorRowIndices,
  categories,
  units,
  categoryMapping,
  unitMapping,
  entityType,
  filterMode,
  onFilterModeChange,
  onRowChange,
  onDeleteRow,
}) => {
  const displayCols = columns;
  const rowErrorMap = useMemo(
    () => new Map(rowErrors.map((e) => [e.rowIndex, e])),
    [rowErrors]
  );

  const errorCount = errorRowIndices.size;
  const validCount = rows.length - errorCount;

  const filteredRows = useMemo(
    () =>
      filterMode === "errors"
        ? rows.filter((r) => errorRowIndices.has(r._rowIndex))
        : rows,
    [rows, filterMode, errorRowIndices]
  );

  const getInputWidthClass = (key: string) => {
    if (key === "name" || key === "description" || key === "full_address") return "w-44";
    if (key === "email" || key === "storage_location" || key === "contact_person_name") return "w-36";
    if (key === "buy_price" || key === "sell_price" || key === "mrp" || key === "stocks" || key === "reorder_point") return "w-24";
    return "w-28";
  };

  return (
    <div className="flex-1 min-w-0 overflow-hidden flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-100 bg-slate-50 shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <Table2 size={14} className="text-slate-500" />
            <span className="text-[12px] font-bold text-slate-700">Uploaded Data</span>
          </div>
          <div className="flex items-center gap-1 bg-slate-200/70 p-0.5 rounded-lg">
            <button
              type="button"
              onClick={() => onFilterModeChange("all")}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                filterMode === "all"
                  ? "bg-white text-slate-800 shadow-xs"
                  : "text-slate-500 hover:text-slate-700"
              }`}
            >
              All ({rows.length})
            </button>
            <button
              type="button"
              onClick={() => onFilterModeChange("errors")}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                filterMode === "errors"
                  ? "bg-white text-red-600 shadow-xs"
                  : errorCount > 0
                    ? "text-red-500 hover:text-red-700"
                    : "text-slate-400 hover:text-slate-600"
              }`}
            >
              Errors Only ({errorCount})
            </button>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-emerald-600 font-bold bg-emerald-50 px-2 py-0.5 rounded-full">
            {validCount} valid
          </span>
          {errorCount > 0 && (
            <span className="text-[11px] text-red-500 font-bold bg-red-50 px-2 py-0.5 rounded-full">
              {errorCount} errors
            </span>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-auto">
        <table className="w-full text-[11px] border-collapse">
          <thead className="sticky top-0 z-10">
            <tr className="bg-slate-800 text-white">
              <th className="px-3 py-2.5 text-left font-semibold text-slate-300 whitespace-nowrap w-12">#</th>
              <th className="px-2 py-2.5 text-center font-semibold text-slate-300 whitespace-nowrap w-10" title="Remove row"></th>
              {/* Status column */}
              <th className="px-3 py-2.5 text-left font-semibold whitespace-nowrap w-16">Status</th>
              {displayCols.map((col) => (
                <th key={col.key} className="px-3 py-2.5 text-left font-semibold whitespace-nowrap">
                  {col.label}
                  {col.key === "stocks" && entityType === "inventory" ? (
                    <span className="text-amber-400 ml-0.5 text-[11px]" title="Mandatory when stock tracking is True">*</span>
                  ) : entityType === "product" && (col.key === "buy_price" || col.key === "sell_price" || col.key === "mrp") ? (
                    <span className="text-amber-400 ml-0.5 text-[11px]" title="Mandatory when Have Tracking is False">*</span>
                  ) : (
                    col.required && <span className="text-red-400 ml-0.5">*</span>
                  )}
                </th>
              ))}
              {hasCategoryUnit && (
                <>
                  <th className="px-3 py-2.5 text-left font-semibold whitespace-nowrap">
                    <span className="flex items-center gap-1"><Tag size={10} />Category</span>
                  </th>
                  <th className="px-3 py-2.5 text-left font-semibold whitespace-nowrap">
                    <span className="flex items-center gap-1"><Ruler size={10} />Unit</span>
                  </th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {filteredRows.length === 0 ? (
              <tr>
                <td
                  colSpan={displayCols.length + 3 + (hasCategoryUnit ? 2 : 0)}
                  className="px-4 py-12 text-center"
                >
                  <div className="flex flex-col items-center gap-2">
                    <CheckCircle2 size={24} className="text-emerald-500" />
                    <p className="text-[12px] font-bold text-slate-700">
                      {filterMode === "errors" ? "No rows with errors remaining!" : "No rows to display."}
                    </p>
                    {filterMode === "errors" && rows.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onFilterModeChange("all")}
                        className="mt-1 px-3 py-1 rounded-md bg-slate-900 text-white text-[11px] font-semibold hover:bg-slate-800 transition-colors"
                      >
                        Show all {rows.length} rows
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ) : (
              filteredRows.map((row) => {
                const rowErr = rowErrorMap.get(row._rowIndex);
                const isValid = !rowErr;
                const { catResolved, unitResolved, categoryName, unitName, catText, unitText } =
                  resolveRowCategoryUnit(row, hasCategoryUnit, categories, units, categoryMapping, unitMapping);

                return (
                  <tr
                    key={row._rowIndex}
                    className={`border-t border-slate-100 transition-colors align-top ${
                      isValid && catResolved && unitResolved
                        ? "hover:bg-emerald-50/30"
                        : "bg-red-50/40 hover:bg-red-50/60"
                    }`}
                  >
                    <td className="px-3 py-2.5 font-mono text-slate-400 text-[10px]">{row._rowIndex}</td>
                    <td className="px-2 py-2 text-center">
                      {onDeleteRow && (
                        <button
                          type="button"
                          onClick={() => onDeleteRow(row._rowIndex)}
                          className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-100/70 transition-colors"
                          title={`Remove row ${row._rowIndex}`}
                          aria-label={`Remove row ${row._rowIndex}`}
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      {isValid && catResolved && unitResolved ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 font-bold text-[10px]">
                          <CheckCircle2 size={11} /> OK
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-red-500 font-bold text-[10px]">
                          <AlertTriangle size={11} /> Error
                        </span>
                      )}
                    </td>
                    {displayCols.map((col) => {
                      const cellErr = rowErr?.errors[col.key];
                      const val = row[col.key];

                      if (col.key === "stocks" && (entityType === "inventory" || columns.some((c) => c.key === "stocks"))) {
                        const isTracking = isStockTrackingEnabled(row, entityType);
                        return (
                          <td key={col.key} className="px-3 py-2 whitespace-nowrap">
                            {isTracking ? (
                              <div className="flex flex-col">
                                <input
                                  type="number"
                                  min="0"
                                  className={`w-20 text-[11px] border ${cellErr ? "border-red-400 bg-red-50/40" : "border-slate-200 bg-white"} rounded px-2 py-1 focus:border-blue-400 focus:outline-none`}
                                  value={val === undefined || val === null ? "" : val}
                                  onChange={(e) => onRowChange && onRowChange(row._rowIndex, col.key, e.target.value)}
                                  placeholder="0"
                                  title={cellErr || undefined}
                                />
                                {cellErr && (
                                  <span className="text-[9px] text-red-600 font-medium mt-0.5 max-w-[140px] truncate" title={cellErr}>
                                    {cellErr.replace(`"${col.label}" `, "")}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span
                                className="text-[10px] font-medium text-slate-400 bg-slate-100 px-2 py-1 rounded border border-slate-200 inline-block select-none"
                                title="Stock tracking is disabled for this product; stock count is not needed and will be ignored."
                              >
                                Ignored (Untracked)
                              </span>
                            )}
                          </td>
                        );
                      }

                      if (col.type === "boolean") {
                        const rawStr = val === undefined || val === null ? "" : String(val).trim().toLowerCase();
                        const selectVal =
                          ["true", "1", "yes"].includes(rawStr)
                            ? "true"
                            : ["false", "0", "no"].includes(rawStr)
                              ? "false"
                              : rawStr === ""
                                ? ""
                                : "__invalid__";
                        return (
                          <td key={col.key} className="px-3 py-2 whitespace-nowrap">
                            <div className="flex flex-col">
                              <select
                                className={`w-28 text-[11px] border ${cellErr ? "border-red-400 bg-red-50/40" : "border-slate-200 bg-white"} rounded px-1.5 py-1 focus:border-blue-400 focus:outline-none font-medium`}
                                value={selectVal}
                                onChange={(e) => onRowChange && onRowChange(row._rowIndex, col.key, e.target.value)}
                                title={cellErr || undefined}
                              >
                                <option value="">
                                  {col.key === "have_tracking" && entityType === "inventory" ? "Default (true)" : "—"}
                                </option>
                                {selectVal === "__invalid__" && (
                                  <option value="__invalid__" disabled>
                                    {String(val)} (invalid)
                                  </option>
                                )}
                                <option value="true">true</option>
                                <option value="false">false</option>
                              </select>
                              {cellErr && (
                                <span className="text-[9px] text-red-600 font-medium mt-0.5 max-w-[140px] truncate" title={cellErr}>
                                  {cellErr.replace(`"${col.label}" `, "")}
                                </span>
                              )}
                            </div>
                          </td>
                        );
                      }

                      if (col.type === "number") {
                        return (
                          <td key={col.key} className="px-3 py-2 whitespace-nowrap">
                            <div className="flex flex-col">
                              <input
                                type="number"
                                step="any"
                                min="0"
                                className={`${getInputWidthClass(col.key)} text-[11px] border ${cellErr ? "border-red-400 bg-red-50/40" : "border-slate-200 bg-white"} rounded px-2 py-1 focus:border-blue-400 focus:outline-none font-medium`}
                                value={val === undefined || val === null ? "" : val}
                                onChange={(e) => onRowChange && onRowChange(row._rowIndex, col.key, e.target.value)}
                                placeholder={col.example || "0"}
                                title={cellErr || undefined}
                              />
                              {cellErr && (
                                <span className="text-[9px] text-red-600 font-medium mt-0.5 max-w-[150px] truncate" title={cellErr}>
                                  {cellErr.replace(`"${col.label}" `, "")}
                                </span>
                              )}
                            </div>
                          </td>
                        );
                      }

                      return (
                        <td key={col.key} className="px-3 py-2 whitespace-nowrap">
                          <div className="flex flex-col">
                            <input
                              type="text"
                              className={`${getInputWidthClass(col.key)} text-[11px] border ${cellErr ? "border-red-400 bg-red-50/40" : "border-slate-200 bg-white"} rounded px-2 py-1 focus:border-blue-400 focus:outline-none font-medium text-slate-700`}
                              value={val === undefined || val === null ? "" : String(val)}
                              onChange={(e) => onRowChange && onRowChange(row._rowIndex, col.key, e.target.value)}
                              placeholder="—"
                              title={cellErr || String(val || "")}
                            />
                            {cellErr && (
                              <span className="text-[9px] text-red-600 font-medium mt-0.5 max-w-[176px] truncate" title={cellErr}>
                                {cellErr.replace(`"${col.label}" `, "")}
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                    {hasCategoryUnit && (
                      <>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {catResolved ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-full">
                              <CheckCircle2 size={10} />{categoryName || "—"}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded-full">
                              <AlertTriangle size={10} />{catText || "—"}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {unitResolved ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-full">
                              <CheckCircle2 size={10} />{unitName || "—"}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded-full">
                              <AlertTriangle size={10} />{unitText || "—"}
                            </span>
                          )}
                        </td>
                      </>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
        {filteredRows.length > 50 && (
          <div className="px-4 py-2 bg-slate-50 border-t border-slate-100 text-[11px] text-slate-400 font-semibold text-center">
            Showing {filteredRows.length} of {rows.length} rows
          </div>
        )}
      </div>
    </div>
  );
};

// ─── Category/Unit Mapping Panel ──────────────────────────────────────────────

const MappingPanel: FC<{
  unmatchedCategories: string[];
  unmatchedUnits: string[];
  categories: BackendRecord[];
  units: BackendRecord[];
  categoryMapping: Record<string, string>;
  unitMapping: Record<string, string>;
  onCategoryMap: (text: string, id: string) => void;
  onUnitMap: (text: string, id: string) => void;
  loadingDropdowns: boolean;
}> = ({
  unmatchedCategories,
  unmatchedUnits,
  categories,
  units,
  categoryMapping,
  unitMapping,
  onCategoryMap,
  onUnitMap,
  loadingDropdowns,
}) => {
    const [catSearch, setCatSearch] = useState("");
    const [unitSearch, setUnitSearch] = useState("");

    const filteredCats = useMemo(() =>
      categories.filter(c => c.name.toLowerCase().includes(catSearch.toLowerCase())),
      [categories, catSearch]
    );
    const filteredUnits = useMemo(() =>
      units.filter(u => u.name.toLowerCase().includes(unitSearch.toLowerCase())),
      [units, unitSearch]
    );

    const allResolved =
      unmatchedCategories.every((t) => !!categoryMapping[t]) &&
      unmatchedUnits.every((t) => !!unitMapping[t]);

    if (loadingDropdowns) {
      return (
        <div className="flex flex-col items-center justify-center gap-3 py-12">
          <Loader2 className="animate-spin text-slate-400" size={24} />
          <p className="text-[12px] text-slate-400 font-medium">Loading categories & units…</p>
        </div>
      );
    }

    if (unmatchedCategories.length === 0 && unmatchedUnits.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center gap-3 py-8">
          <div className="w-14 h-14 rounded-2xl bg-emerald-50 flex items-center justify-center">
            <CheckCheck size={28} className="text-emerald-500" />
          </div>
          <div className="text-center">
            <p className="text-[14px] font-bold text-slate-800">All Matched!</p>
            <p className="text-[11px] text-slate-400 mt-1">Every category and unit was automatically resolved.</p>
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-5 overflow-y-auto flex-1">
        {/* Unmatched Categories */}
        {unmatchedCategories.length > 0 && (
          <div>
            <div className="flex items-center gap-2 mb-3">
              <Tag size={13} className="text-violet-500" />
              <span className="text-[12px] font-bold text-slate-700">
                Unmatched Categories ({unmatchedCategories.length})
              </span>
            </div>

            {/* Search categories */}
            <div className="relative mb-2">
              <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search categories…"
                value={catSearch}
                onChange={(e) => setCatSearch(e.target.value)}
                className="w-full pl-7 pr-3 py-1.5 text-[11px] border border-slate-200 rounded-lg focus:outline-none focus:border-violet-400 bg-slate-50"
              />
            </div>

            <div className="space-y-2">
              {unmatchedCategories.map((text) => {
                const mappedId = categoryMapping[text];
                const mappedName = mappedId ? categories.find(c => c.id === mappedId)?.name : null;
                return (
                  <div key={text} className="bg-white border border-slate-200 rounded-xl p-3 shadow-sm">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                        From Excel: "{text}"
                      </span>
                      <ArrowRight size={12} className="text-slate-300" />
                      {mappedName ? (
                        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                          ✓ {mappedName}
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-400 font-medium">Select below</span>
                      )}
                    </div>
                    <ReusableSelect
                      value={mappedId || ""}
                      placeholder="— Choose category —"
                      onValueChange={(val) => onCategoryMap(text, val)}
                      options={filteredCats.map((c) => ({ label: c.name, value: c.id }))}
                      className="text-[11px]"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Unmatched Units */}
        {unmatchedUnits.length > 0 && (
          <div>
            <div className="flex items-center gap-2 mb-3">
              <Ruler size={13} className="text-blue-500" />
              <span className="text-[12px] font-bold text-slate-700">
                Unmatched Units ({unmatchedUnits.length})
              </span>
            </div>

            {/* Search units */}
            <div className="relative mb-2">
              <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search units…"
                value={unitSearch}
                onChange={(e) => setUnitSearch(e.target.value)}
                className="w-full pl-7 pr-3 py-1.5 text-[11px] border border-slate-200 rounded-lg focus:outline-none focus:border-blue-400 bg-slate-50"
              />
            </div>

            <div className="space-y-2">
              {unmatchedUnits.map((text) => {
                const mappedId = unitMapping[text];
                const mappedName = mappedId ? units.find(u => u.id === mappedId)?.name : null;
                return (
                  <div key={text} className="bg-white border border-slate-200 rounded-xl p-3 shadow-sm">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                        From Excel: "{text}"
                      </span>
                      <ArrowRight size={12} className="text-slate-300" />
                      {mappedName ? (
                        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                          ✓ {mappedName}
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-400 font-medium">Select below</span>
                      )}
                    </div>
                    <ReusableSelect
                      value={mappedId || ""}
                      placeholder="— Choose unit —"
                      onValueChange={(val) => onUnitMap(text, val)}
                      options={filteredUnits.map((u) => ({ label: u.name, value: u.id }))}
                      className="text-[11px]"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* All resolved banner */}
        {allResolved && (
          <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200">
            <CheckCircle2 size={16} className="text-emerald-500 shrink-0" />
            <p className="text-[12px] font-bold text-emerald-700">All mappings resolved! Ready to import.</p>
          </div>
        )}
      </div>
    );
  };

// ─── Main Component ───────────────────────────────────────────────────────────

const ExcelImportModal: FC<ExcelImportModalProps> = ({
  open,
  onClose,
  onSuccess,
  entityType,
  onCompleteStockImport,
}) => {
  const { postData, getLastError } = useApi();
  const { showProgress, updateProgress, completeProgress, failProgress } = useToast();
  const meta = ENTITY_META[entityType];
  const columns = getColumnsForEntity(entityType);
  const hasCategoryUnit = meta.hasCategoryUnit;

  // Steps
  const [step, setStep] = useState<Step>("intro");

  // File / rows
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showStockConfirmModal, setShowStockConfirmModal] = useState(false);
  const [showQuickCreate, setShowQuickCreate] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [rowErrors, setRowErrors] = useState<RowValidationError[]>([]);
  const [existingProductNames, setExistingProductNames] = useState<string[]>([]);

  // Category / Unit backend data
  const [categories, setCategories] = useState<BackendRecord[]>([]);
  const [units, setUnits] = useState<BackendRecord[]>([]);
  const [loadingDropdowns, setLoadingDropdowns] = useState(false);

  // Manual mappings: excelText → backendId
  const [categoryMapping, setCategoryMapping] = useState<Record<string, string>>({});
  const [unitMapping, setUnitMapping] = useState<Record<string, string>>({});

  // Submit result
  const [tableFilterMode, setTableFilterMode] = useState<"all" | "errors">("all");
  const [submittingTotal, setSubmittingTotal] = useState(0);
  const [submitProgress, setSubmitProgress] = useState(0);
  const isBackgroundRef = useRef(false);
  const [submitResult, setSubmitResult] = useState<{
    success: boolean;
    message: string;
    count?: number;
    failedCount?: number;
    failedItems?: FailedImportItem[];
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleRowChange = useCallback((rowIndex: number, key: string, value: any) => {
    setRows((prev) => {
      const newRows = [...prev];
      const rowIdx = newRows.findIndex((r) => r._rowIndex === rowIndex);
      if (rowIdx > -1) {
        newRows[rowIdx] = { ...newRows[rowIdx], [key]: value };
        const errs = validateAllRows(newRows, columns, entityType, existingProductNames);
        setRowErrors(errs);
      }
      return newRows;
    });
  }, [columns, entityType, existingProductNames]);

  const handleDeleteRow = useCallback((rowIndex: number) => {
    setRows((prev) => {
      const newRows = prev.filter((r) => r._rowIndex !== rowIndex);
      const errs = validateAllRows(newRows, columns, entityType, existingProductNames);
      setRowErrors(errs);
      return newRows;
    });
  }, [columns, entityType, existingProductNames]);

  // ── Reset on open/close ───────────────────────────────────────────────────
  useEffect(() => {
    if (open) {
      document.body.style.overflow = "hidden";
      setStep("intro");
      setFile(null);
      setRows([]);
      setRowErrors([]);
      setTableFilterMode("all");
      setParseError(null);
      setSubmitResult(null);
      setCategoryMapping({});
      setUnitMapping({});
    } else {
      document.body.style.overflow = "";
    }
    return () => { document.body.style.overflow = ""; };
  }, [open]);

  // ── Fetch categories + units when inventory modal opens ───────────────────
  useEffect(() => {
    if (!open || !hasCategoryUnit) return;
    const currentShopId = getShopId() || (typeof window !== "undefined" ? localStorage.getItem("shop_id") || "" : "");
    if (!currentShopId) return;
    setLoadingDropdowns(true);
    Promise.all([
      utilityApi.getShopCategories(currentShopId),
      utilityApi.getShopUnits(currentShopId),
    ])
      .then(([catRes, unitRes]) => {
        if (catRes?.data) {
          const cats = Array.isArray(catRes.data) ? catRes.data : (catRes.data?.datas ?? []);
          setCategories(cats.filter((c: any) => c?.id && c?.name));
        }
        if (unitRes?.data) {
          const uns = Array.isArray(unitRes.data) ? unitRes.data : (unitRes.data?.datas ?? []);
          setUnits(uns.filter((u: any) => u?.id && u?.name));
        }
      })
      .catch(() => { })
      .finally(() => setLoadingDropdowns(false));
  }, [open, hasCategoryUnit]);

  // ── Fetch existing product names when modal opens ────────────────────────
  useEffect(() => {
    if (!open) return;
    const currentShopId = getShopId() || (typeof window !== "undefined" ? localStorage.getItem("shop_id") || "" : "");
    if (!currentShopId) return;
    if (entityType === "product" || entityType === "inventory") {
      inventoryApi.getProductNames(currentShopId)
        .then((res: any) => {
          const names = Array.isArray(res?.data) ? res.data : (Array.isArray(res) ? res : []);
          setExistingProductNames(names);
        })
        .catch(() => {});
    }
  }, [open, entityType]);

  // Re-run validation whenever existingProductNames finishes loading
  useEffect(() => {
    if (rows.length > 0) {
      setRowErrors(validateAllRows(rows, columns, entityType, existingProductNames));
    }
  }, [existingProductNames]);

  // ── Computed: unmatched values ────────────────────────────────────────────
  const unmatchedCategories = useMemo(() => {
    if (!hasCategoryUnit || rows.length === 0) return [];
    return collectUnmatchedValues(rows, "_category_text", categories).filter(
      (t) => !categoryMapping[t]
    );
  }, [rows, categories, categoryMapping, hasCategoryUnit]);

  const unmatchedUnits = useMemo(() => {
    if (!hasCategoryUnit || rows.length === 0) return [];
    return collectUnmatchedValues(rows, "_unit_text", units).filter(
      (t) => !unitMapping[t]
    );
  }, [rows, units, unitMapping, hasCategoryUnit]);

  const allMappingsDone = unmatchedCategories.length === 0 && unmatchedUnits.length === 0;

  // ── Unified row error + category/unit resolution tracking ─────────────────
  const { mappingErrorRowIndices, errorRowIndices } = useMemo(() => {
    const validationIndices = new Set(rowErrors.map((e) => e.rowIndex));
    const mappingIndices = new Set<number>();
    if (hasCategoryUnit) {
      for (const row of rows) {
        const { catResolved, unitResolved } = resolveRowCategoryUnit(
          row,
          true,
          categories,
          units,
          categoryMapping,
          unitMapping
        );
        if (!catResolved || !unitResolved) {
          mappingIndices.add(row._rowIndex);
        }
      }
    }
    const combined = new Set<number>([...validationIndices, ...mappingIndices]);
    return { mappingErrorRowIndices: mappingIndices, errorRowIndices: combined };
  }, [rowErrors, rows, hasCategoryUnit, categories, units, categoryMapping, unitMapping]);

  // ── Valid row count ───────────────────────────────────────────────────────
  const errorCount = errorRowIndices.size;
  const validRowCount = rows.length - errorCount;

  const handleRemoveErrorRows = useCallback(() => {
    const newRows = rows.filter((r) => !errorRowIndices.has(r._rowIndex));
    const errs = validateAllRows(newRows, columns, entityType, existingProductNames);
    setRows(newRows);
    setRowErrors(errs);
    if (errs.length === 0) {
      setTableFilterMode("all");
    }
  }, [rows, errorRowIndices, columns, entityType, existingProductNames]);

  // ── File handling ─────────────────────────────────────────────────────────
  const handleFileSelect = useCallback(
    async (f: File) => {
      const ext = f.name.split(".").pop()?.toLowerCase();
      if (!["xlsx", "xls", "csv"].includes(ext || "")) {
        setParseError("Please upload an .xlsx, .xls or .csv file.");
        return;
      }
      setParseError(null);
      setFile(f);
      try {
        const rawRows = await parseXlsxFile(f);
        if (rawRows.length === 0) {
          setParseError("The file appears to be empty or has no data rows.");
          return;
        }
        const normalized = normalizeRows(rawRows, columns, hasCategoryUnit);
        setRows(normalized);
        setTableFilterMode("all");
        const errs = validateAllRows(normalized, columns, entityType, existingProductNames);
        setRowErrors(errs);
        setStep("mapping");
      } catch {
        setParseError("Failed to parse the file. Please use the provided sample template.");
      }
    },
    [columns, hasCategoryUnit, entityType, existingProductNames]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      const f = e.dataTransfer.files?.[0];
      if (f) handleFileSelect(f);
    },
    [handleFileSelect]
  );

  // ── Submit ────────────────────────────────────────────────────────────────
  const handleSubmit = async () => {
    // Recompute validation errors and category/unit resolution strictly before submitting
    const currentErrors = validateAllRows(rows, columns, entityType, existingProductNames);
    setRowErrors(currentErrors);

    let hasUnresolvedMapping = false;
    if (hasCategoryUnit) {
      for (const row of rows) {
        const { catResolved, unitResolved } = resolveRowCategoryUnit(
          row,
          true,
          categories,
          units,
          categoryMapping,
          unitMapping
        );
        if (!catResolved || !unitResolved) {
          hasUnresolvedMapping = true;
          break;
        }
      }
    }

    if (currentErrors.length > 0 || hasUnresolvedMapping) {
      setStep("mapping");
      setTableFilterMode("errors");
      return;
    }

    const currentShopId = getShopId() || (typeof window !== "undefined" ? localStorage.getItem("shop_id") || "" : "");
    if (!currentShopId) {
      setSubmitResult({
        success: false,
        message: "No shop selected. Please select a shop before importing.",
      });
      setStep("result");
      return;
    }

    const validRows: ParsedRow[] = [...rows];
    const failedItems: FailedImportItem[] = [];

    if (validRows.length === 0) {
      setSubmitResult({
        success: false,
        message: "No valid rows to import.",
        count: 0,
        failedCount: 0,
        failedItems: [],
      });
      setStep("result");
      return;
    }

    setStep("submitting");
    setSubmitProgress(0);

    const payloads = validRows.map((row) => {
      const payload = transformRowToPayload(row, columns, currentShopId, entityType);

      if (hasCategoryUnit) {
        // Resolve category_id
        const catText = String(row._category_text || "").trim();
        let catId = catText
          ? (categoryMapping[catText] || fuzzyMatch(catText, categories)?.id || "")
          : "";
        if (!catId && categories.length > 0) {
          const defaultCat = categories.find(c => c.name.toUpperCase() === "GENERAL") || categories[0];
          catId = defaultCat?.id || "";
        }
        payload.category_id = catId;

        // Resolve unit_id
        const unitText = String(row._unit_text || "").trim();
        let unitId = unitText
          ? (unitMapping[unitText] || fuzzyMatch(unitText, units)?.id || "")
          : "";
        if (!unitId && units.length > 0) {
          const defaultUnit = units.find(u => ["PIECE", "PCS", "PIECES"].includes(u.name.toUpperCase())) || units[0];
          unitId = defaultUnit?.id || "";
        }
        payload.unit_id = unitId;
      }

      return payload;
    });

    setStep("submitting");
    setSubmitProgress(0);
    setSubmittingTotal(payloads.length);
    isBackgroundRef.current = false;

    const CHUNK_SIZE = 100;
    const totalItems = payloads.length;
    const totalChunks = Math.ceil(totalItems / CHUNK_SIZE);
    let successfulCount = 0;

    const recordBatchFailure = (chunkRows: ParsedRow[], errDetail: string) => {
      chunkRows.forEach((r) => {
        const rName = (r.name as string) || (r.title as string) || `Row ${r._rowIndex}`;
        let rowMsg = errDetail;
        if (errDetail.includes(";")) {
          const parts = errDetail.split(";").map((p: string) => p.trim()).filter(Boolean);
          const matchingPart = parts.find((p: string) => rName && p.toLowerCase().includes(rName.toLowerCase()));
          if (matchingPart) {
            rowMsg = matchingPart.replace(new RegExp(`^['"]?${rName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}['"]?:?\\s*`, "i"), "").trim() || matchingPart;
          } else {
            rowMsg = parts[0] || errDetail;
          }
        }
        failedItems.push({
          rowNumber: r._rowIndex,
          name: rName,
          error: rowMsg,
        });
      });
    };

    const toastId = showProgress(
      `Importing ${meta.label}...`,
      0,
      `0 of ${totalItems} items processed`
    );

    try {
      for (let chunkIdx = 0; chunkIdx < totalChunks; chunkIdx++) {
        const start = chunkIdx * CHUNK_SIZE;
        const end = Math.min(start + CHUNK_SIZE, totalItems);
        const chunk = payloads.slice(start, end);
        const chunkRows = validRows.slice(start, end);

        const currentProg = Math.round((start / totalItems) * 100);
        setSubmitProgress(currentProg);
        updateProgress(
          toastId,
          currentProg,
          `Importing ${meta.label}...`,
          `Processing items ${start + 1}–${end} of ${totalItems} (${currentProg}%)`
        );

        try {
          const res = await postData(meta.bulkEndpoint, chunk);
          if (res === null) {
            recordBatchFailure(chunkRows, getLastError() || "The server rejected this batch.");
          } else {
            const createdItems = Array.isArray(res?.data) ? res.data : null;
            if (createdItems !== null) {
              if (createdItems.length >= chunk.length) {
                successfulCount += chunk.length;
              } else {
                // Partial failure inside chunk: count only created items and match uncreated rows
                successfulCount += createdItems.length;
                const createdNameCounts = new Map<string, number>();
                for (const item of createdItems) {
                  const itemName = String(item?.name || item?.product_name || item?.title || "")
                    .trim()
                    .toLowerCase();
                  if (itemName) {
                    createdNameCounts.set(itemName, (createdNameCounts.get(itemName) || 0) + 1);
                  }
                }

                const uncreatedIndices: number[] = [];
                chunkRows.forEach((r, idx) => {
                  const pName = String(chunk[idx]?.name || "").trim().toLowerCase();
                  const rName = String(r.name || r.title || "").trim().toLowerCase();
                  if (pName && (createdNameCounts.get(pName) || 0) > 0) {
                    createdNameCounts.set(pName, createdNameCounts.get(pName)! - 1);
                  } else if (rName && (createdNameCounts.get(rName) || 0) > 0) {
                    createdNameCounts.set(rName, createdNameCounts.get(rName)! - 1);
                  } else {
                    uncreatedIndices.push(idx);
                  }
                });

                const { byName, errorList, fallbackMessage } = parseBulkPartialErrors(res);
                const findErrorForRow = (pName: string, rName: string): string => {
                  const pKey = pName.trim().toLowerCase();
                  const rKey = rName.trim().toLowerCase();
                  if (pKey && byName.has(pKey)) return byName.get(pKey)!;
                  if (rKey && byName.has(rKey)) return byName.get(rKey)!;
                  for (const [k, reason] of byName.entries()) {
                    if ((pKey && (k.includes(pKey) || pKey.includes(k))) || (rKey && (k.includes(rKey) || rKey.includes(k)))) {
                      return reason;
                    }
                  }
                  return errorList[0] || fallbackMessage;
                };

                if (uncreatedIndices.length > 0) {
                  for (const idx of uncreatedIndices) {
                    const row = chunkRows[idx];
                    const pName = String(chunk[idx]?.name || "").trim();
                    const rName = String(row.name || row.title || `Row ${row._rowIndex}`).trim();
                    failedItems.push({
                      rowNumber: row._rowIndex,
                      name: rName,
                      error: findErrorForRow(pName, rName),
                    });
                  }
                } else {
                  const missingCount = chunk.length - createdItems.length;
                  for (let k = 0; k < missingCount; k++) {
                    const row = chunkRows[k];
                    failedItems.push({
                      rowNumber: row?._rowIndex ?? 0,
                      name: String(row?.name || row?.title || `Batch ${chunkIdx + 1} item ${k + 1}`),
                      error: errorList[k] || fallbackMessage,
                    });
                  }
                }
              }
            } else {
              // No data array returned; check if detail.msg explicitly indicates partial failure
              const detailMsg = String(res?.detail?.msg || res?.msg || "");
              const failedCountMatch = detailMsg.match(/\b(\d+)\s+failed\b/i);
              const msgFailedCount = failedCountMatch ? Number(failedCountMatch[1]) : 0;
              if (msgFailedCount > 0) {
                const { byName, errorList, fallbackMessage } = parseBulkPartialErrors(res);
                const succeededInChunk = Math.max(0, chunk.length - msgFailedCount);
                successfulCount += succeededInChunk;
                if (byName.size > 0) {
                  for (const [nameKey, reason] of byName.entries()) {
                    const matchedRow = chunkRows.find((r, idx) => {
                      const pName = String(chunk[idx]?.name || "").trim().toLowerCase();
                      const rName = String(r.name || r.title || "").trim().toLowerCase();
                      return pName === nameKey || rName === nameKey;
                    });
                    failedItems.push({
                      rowNumber: matchedRow?._rowIndex ?? 0,
                      name: String(matchedRow?.name || matchedRow?.title || nameKey),
                      error: reason,
                    });
                  }
                } else {
                  for (let k = 0; k < msgFailedCount; k++) {
                    failedItems.push({
                      rowNumber: 0,
                      name: `Batch ${chunkIdx + 1}`,
                      error: errorList[k] || fallbackMessage,
                    });
                  }
                }
              } else {
                successfulCount += chunk.length;
              }
            }
          }
        } catch (chunkErr: any) {
          recordBatchFailure(chunkRows, chunkErr?.message || "Failed to process batch");
        }
      }

      setSubmitProgress(100);

      if (failedItems.length === 0) {
        const successMsg = `Successfully imported all ${successfulCount} ${meta.label.toLowerCase()}.`;
        setSubmitResult({
          success: true,
          message: successMsg,
          count: successfulCount,
        });
        completeProgress(toastId, "Import Complete!", successMsg);
        onSuccess();
      } else if (successfulCount > 0) {
        const partialMsg = `Import completed with ${successfulCount} succeeded and ${failedItems.length} failed.`;
        setSubmitResult({
          success: false,
          message: partialMsg,
          count: successfulCount,
          failedCount: failedItems.length,
          failedItems,
        });
        failProgress(
          toastId,
          "Import Completed with Errors",
          `${successfulCount} imported, ${failedItems.length} failed.`
        );
        onSuccess();
      } else {
        const rawFirstErr = failedItems[0]?.error || "The server rejected the request.";
        // Semicolon cleanup for individual item error
        let cleanFirst = rawFirstErr.includes(";")
          ? rawFirstErr.split(";")[0].trim()
          : rawFirstErr.trim();

        // Check how many items failed because they already exist
        const existsCount = failedItems.filter((item) => {
          const lower = item.error.toLowerCase();
          return lower.includes("already exist") || lower.includes("duplicate");
        }).length;

        let toastDesc = cleanFirst;
        let resultMsg = `Failed to import ${meta.label.toLowerCase()}: ${cleanFirst}`;

        const isMostlyExists = existsCount > 0 && existsCount >= Math.ceil(failedItems.length * 0.5);

        if (isMostlyExists) {
          if (failedItems.length === 1) {
            const firstName = failedItems[0]?.name ? `'${failedItems[0].name}'` : "Product";
            toastDesc = `${firstName} already exists in this shop.`;
            resultMsg = `${firstName} already exists in this shop.`;
          } else {
            const firstName = failedItems[0]?.name ? `'${failedItems[0].name}'` : "Product";
            toastDesc = `${firstName} and ${failedItems.length - 1} other products already exist.`;
            resultMsg = `${failedItems.length} products already exist in this shop.`;
          }
        } else if (failedItems.length > 1) {
          const shortFirst = cleanFirst.length > 55 ? cleanFirst.slice(0, 52) + "…" : cleanFirst;
          toastDesc = `${shortFirst} (+${failedItems.length - 1} more)`;
          resultMsg = `Failed to import ${failedItems.length} ${meta.label.toLowerCase()}: ${cleanFirst}`;
        }

        // Keep toast description strictly under 100 characters
        if (toastDesc.length > 95) {
          toastDesc = toastDesc.slice(0, 92) + "…";
        }

        setSubmitResult({
          success: false,
          message: resultMsg,
          count: 0,
          failedCount: failedItems.length,
          failedItems,
        });
        failProgress(toastId, "Import Failed", toastDesc);
      }
    } catch (err: any) {
      let errMsg = err?.message ?? "Unexpected error during import.";
      if (errMsg.includes(";")) {
        const parts = errMsg.split(";").map((p: string) => p.trim()).filter(Boolean);
        errMsg = parts.length > 1 ? `${parts[0]} (+${parts.length - 1} more)` : parts[0];
      }
      if (errMsg.length > 95) {
        errMsg = errMsg.slice(0, 92) + "…";
      }
      setSubmitResult({
        success: false,
        message: errMsg,
        count: successfulCount,
        failedCount: totalItems - successfulCount,
        failedItems,
      });
      failProgress(toastId, "Import Failed", errMsg);
    }

    if (!isBackgroundRef.current) {
      setStep("result");
    }
  };

  if (!open) return null;

  const isMapping = step === "mapping";
  const isPreviewStep = isMapping || step === "submitting" || step === "result";

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4"
      style={{ background: "rgba(15,23,42,0.72)", backdropFilter: "blur(10px)" }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        style={{
          width: isPreviewStep ? "min(96vw, 1400px)" : "min(94vw, 580px)",
          height: isPreviewStep ? "min(92vh, 860px)" : "auto",
          maxHeight: "92vh",
          animation: "modalIn 0.25s cubic-bezier(0.34,1.56,0.64,1)",
          transition: "width 0.35s cubic-bezier(0.4,0,0.2,1), height 0.35s cubic-bezier(0.4,0,0.2,1)",
        }}
      >
        {/* ── Header ── */}
        <div className="relative flex items-center justify-between px-4 sm:px-6 py-3 sm:py-4 shrink-0 border-b border-slate-200 bg-white">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="text-slate-600" size={18} />
            </div>
            <div className="min-w-0">
              <h2 className="text-slate-900 font-semibold text-sm sm:text-[15px] leading-tight truncate">Import {meta.label}</h2>
              <p className="text-slate-500 text-[11px] sm:text-[12px] truncate">Bulk import from Excel spreadsheet</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-md hover:bg-slate-100 flex items-center justify-center text-slate-500 transition-colors shrink-0"
          >
            <X size={16} />
          </button>
        </div>

        {step !== "submitting" && (
          <div className="px-4 sm:px-6 pt-3 pb-2.5 sm:pt-4 sm:pb-3 border-b border-slate-100 shrink-0 overflow-x-auto scrollbar-hide">
            <StepIndicator current={step} />
          </div>
        )}

        {/* ── Body ── */}
        <div className={`flex-1 min-h-0 flex ${step === "mapping" ? "flex-col lg:flex-row" : ""} overflow-hidden`}>

          {/* ═══ INTRO STEP ═══ */}
          {step === "intro" && (
            <div className="flex-1 p-4 sm:p-6 overflow-y-auto space-y-4 sm:space-y-5">
              {entityType === "inventory" && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-emerald-100 flex items-center justify-center text-emerald-600 shrink-0">
                      <CheckCheck size={16} />
                    </div>
                    <div>
                      <p className="text-[12px] font-bold text-emerald-900">Finished initial stock import?</p>
                      <p className="text-[11px] text-emerald-700/80">Click when all your initial stocks have been imported</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowStockConfirmModal(true)}
                    className="w-full sm:w-auto px-3 py-2 sm:py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition-all shadow-sm shrink-0 flex items-center justify-center gap-1.5"
                  >
                    <CheckCheck size={13} />
                    All stocks imported successfully
                  </button>
                </div>
              )}
              {entityType === "inventory" && (
                <div className="rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50/90 to-blue-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                      <Plus size={20} />
                    </div>
                    <div>
                      <p className="text-[13px] font-bold text-slate-800">Have Variants or Batch Products?</p>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        Excel import only supports simple products. Use the Product Creator to enter opening stocks directly for Variant, Batch, and Variant + Batch products.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowQuickCreate(true)}
                    className="w-full sm:w-auto px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[12px] font-bold transition-all shadow-sm shrink-0 flex items-center justify-center gap-1.5 active:scale-95"
                  >
                    <Plus size={14} />
                    Add Product (Opening Stock)
                  </button>
                </div>
              )}
              <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5 sm:p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Table2 size={15} className="text-slate-500" />
                  <span className="text-[13px] font-bold text-slate-700">Required columns for {meta.label}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {columns.map((col) => (
                    <div key={col.key} className="flex items-center gap-2">
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${col.required ? "bg-red-400" : "bg-slate-300"}`} />
                      <span className="text-[11px] font-semibold text-slate-600 truncate">{col.label}</span>
                      {col.required && <span className="text-[9px] font-bold text-red-500 bg-red-50 px-1 rounded shrink-0">REQ</span>}
                    </div>
                  ))}
                  {hasCategoryUnit && (
                    <>
                      <div className="flex items-center gap-2">
                        <span className="w-1.5 h-1.5 rounded-full shrink-0 bg-violet-400" />
                        <span className="text-[11px] font-semibold text-slate-600">Category</span>
                        <span className="text-[9px] font-bold text-violet-600 bg-violet-50 px-1 rounded shrink-0">MATCH</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-1.5 h-1.5 rounded-full shrink-0 bg-blue-400" />
                        <span className="text-[11px] font-semibold text-slate-600">Unit</span>
                        <span className="text-[9px] font-bold text-blue-600 bg-blue-50 px-1 rounded shrink-0">MATCH</span>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {hasCategoryUnit && (
                <div className="rounded-xl border border-violet-200 bg-violet-50 p-4 flex items-start gap-3">
                  <Tag size={15} className="text-violet-500 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-[12px] font-bold text-violet-800">Smart Category & Unit Matching</p>
                    <p className="text-[11px] text-violet-700/80 mt-1 leading-relaxed">
                      Add "Category" and "Unit" columns in your Excel. We'll automatically match them to your shop's categories and units.
                      For any unmatched values, you'll be prompted to select the correct one before importing.
                    </p>
                  </div>
                </div>
              )}

              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3">
                <AlertCircle className="text-amber-500 shrink-0 mt-0.5" size={15} />
                <div>
                  <p className="text-[12px] font-bold text-amber-800">Before you begin</p>
                  <ul className="mt-1 space-y-0.5 text-[11px] text-amber-700/80 list-disc list-inside">
                    <li>Download the sample template for the correct column structure</li>
                    <li>Fill in your data starting from Row 2 (Row 1 = headers)</li>
                    <li>Fields marked REQ must not be empty</li>
                    <li>Boolean fields: use <code className="bg-amber-100 px-0.5 rounded">true</code> or <code className="bg-amber-100 px-0.5 rounded">false</code></li>
                  </ul>
                </div>
              </div>

              <button
                onClick={() => downloadSampleXlsx(columns, meta.label, hasCategoryUnit)}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-lg border border-slate-300 text-[13px] font-medium text-slate-700 bg-white hover:bg-slate-50 transition-colors"
              >
                <Download size={16} />
                Download Sample Template (.xlsx)
              </button>
            </div>
          )}

          {/* ═══ UPLOAD STEP ═══ */}
          {step === "upload" && (
            <div className="flex-1 p-6 overflow-y-auto space-y-4">
              <div
                onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`relative cursor-pointer rounded-xl border-2 border-dashed transition-all duration-300 p-10 flex flex-col items-center gap-3 ${isDragging ? "border-slate-400 bg-slate-50" : "border-slate-300 bg-slate-50/50 hover:bg-slate-50"}`}
              >
                <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center border border-slate-200">
                  <FileUp className="text-slate-500" size={24} />
                </div>
                <div className="text-center">
                  <p className="text-[14px] font-medium text-slate-700">
                    {isDragging ? "Drop your file here" : "Click to upload or drag & drop"}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1 font-medium">Supports .xlsx, .xls and .csv files</p>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileSelect(f);
                  }}
                />
              </div>
              {parseError && (
                <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 p-3">
                  <AlertTriangle size={14} className="text-red-500 shrink-0 mt-0.5" />
                  <p className="text-[12px] text-red-700 font-semibold">{parseError}</p>
                </div>
              )}
            </div>
          )}

          {/* ═══ MAPPING + PREVIEW STEP (split pane) ═══ */}
          {step === "mapping" && (
            <>
              {/* Left: Full data table */}
              <div className="flex-1 min-w-0 min-h-[200px] border-b lg:border-b-0 lg:border-r border-slate-100 flex flex-col overflow-hidden">
                <DataTable
                  rows={rows}
                  columns={columns}
                  hasCategoryUnit={hasCategoryUnit}
                  rowErrors={rowErrors}
                  errorRowIndices={errorRowIndices}
                  categories={categories}
                  units={units}
                  categoryMapping={categoryMapping}
                  unitMapping={unitMapping}
                  entityType={entityType}
                  filterMode={tableFilterMode}
                  onFilterModeChange={setTableFilterMode}
                  onRowChange={handleRowChange}
                  onDeleteRow={handleDeleteRow}
                />
              </div>

              {/* Right: Mapping panel / stats */}
              <div className="w-full lg:w-80 shrink-0 max-h-[42vh] lg:max-h-none flex flex-col overflow-hidden border-t lg:border-t-0 lg:border-l border-slate-100">
                {/* File info bar */}
                <div className="px-4 py-3 border-b border-slate-100 bg-slate-50 shrink-0">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-bold text-slate-500 truncate">{file?.name}</span>
                    <button
                      onClick={() => { setFile(null); setRows([]); setRowErrors([]); setTableFilterMode("all"); setStep("upload"); }}
                      className="text-[10px] font-bold text-slate-400 hover:text-red-500 transition-colors shrink-0 ml-2"
                    >
                      Change
                    </button>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-center">
                      <p className="text-[10px] text-slate-400 font-semibold">TOTAL</p>
                      <p className="text-[17px] font-black text-slate-800">{rows.length}</p>
                    </div>
                    <div className="w-px h-7 bg-slate-200" />
                    <div className="text-center">
                      <p className="text-[10px] text-emerald-500 font-semibold">VALID</p>
                      <p className="text-[17px] font-black text-emerald-600">{validRowCount}</p>
                    </div>
                    {errorCount > 0 && (
                      <>
                        <div className="w-px h-7 bg-slate-200" />
                        <div className="text-center">
                          <p className="text-[10px] text-red-400 font-semibold">ERRORS</p>
                          <p className="text-[17px] font-black text-red-500">{errorCount}</p>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Mapping + Validation errors summary panel */}
                <div className="flex-1 overflow-y-auto p-4 space-y-4">
                  {hasCategoryUnit && (
                    <div>
                      {allMappingsDone && rowErrors.length > 0 ? (
                        <div className="flex items-center gap-2 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                          <CheckCheck size={15} className="text-emerald-600 shrink-0" />
                          <span className="text-[11px] font-bold text-emerald-700">
                            Categories &amp; units matched
                          </span>
                        </div>
                      ) : (
                        <>
                          {/* Header for mapping section */}
                          <div className="flex items-center gap-2 mb-3">
                            <div className="w-6 h-6 rounded-md bg-slate-900 flex items-center justify-center text-white text-[11px] font-semibold">
                              {unmatchedCategories.length + unmatchedUnits.length > 0
                                ? (unmatchedCategories.length + unmatchedUnits.length)
                                : "✓"}
                            </div>
                            <span className="text-[12px] font-bold text-slate-700">
                              {allMappingsDone ? "Mappings resolved" : "Resolve mappings"}
                            </span>
                          </div>
                          <MappingPanel
                            unmatchedCategories={unmatchedCategories}
                            unmatchedUnits={unmatchedUnits}
                            categories={categories}
                            units={units}
                            categoryMapping={categoryMapping}
                            unitMapping={unitMapping}
                            onCategoryMap={(text, id) => setCategoryMapping((prev) => ({ ...prev, [text]: id }))}
                            onUnitMap={(text, id) => setUnitMapping((prev) => ({ ...prev, [text]: id }))}
                            loadingDropdowns={loadingDropdowns}
                          />
                        </>
                      )}
                    </div>
                  )}

                  {/* Always show validation errors summary whenever rowErrors.length > 0 */}
                  {rowErrors.length > 0 && (
                    <div className="rounded-xl border border-red-200 bg-red-50 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <AlertTriangle size={13} className="text-red-500 shrink-0" />
                          <p className="text-[12px] font-bold text-red-700">
                            {rowErrors.length} row{rowErrors.length > 1 ? "s have" : " has"} errors
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {tableFilterMode !== "errors" && (
                            <button
                              type="button"
                              onClick={() => setTableFilterMode("errors")}
                              className="text-[10px] font-bold text-red-600 hover:text-red-800 underline shrink-0"
                            >
                              Filter table
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={handleRemoveErrorRows}
                            className="text-[10px] font-bold text-red-700 hover:text-red-900 bg-red-100 hover:bg-red-200 px-2 py-0.5 rounded transition-colors shrink-0"
                            title="Remove all rows that currently have errors"
                          >
                            Remove error rows
                          </button>
                        </div>
                      </div>
                      {mappingErrorRowIndices.size > 0 && (
                        <p className="text-[10px] text-amber-700 font-semibold">
                          +{mappingErrorRowIndices.size} row(s) with unmapped category/unit
                        </p>
                      )}
                      <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                        {rowErrors.map((re) => {
                          const rowItem = rows.find((r) => r._rowIndex === re.rowIndex);
                          const rowName = rowItem?.name ? String(rowItem.name).trim() : "";
                          return (
                            <div
                              key={re.rowIndex}
                              className="text-[10px] text-red-700 bg-white/80 border border-red-100 rounded-lg px-2 py-1.5"
                            >
                              <div className="font-bold text-slate-800 flex items-center justify-between gap-1">
                                <span>Row {re.rowIndex}</span>
                                {rowName && (
                                  <span className="truncate font-semibold text-slate-500 max-w-[140px]" title={rowName}>
                                    {rowName}
                                  </span>
                                )}
                              </div>
                              <p className="text-red-600 mt-0.5 leading-snug">
                                {Object.values(re.errors).join("; ")}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {!hasCategoryUnit && errorCount === 0 && (
                    <div className="flex flex-col items-center gap-2 py-6">
                      <CheckCheck size={28} className="text-emerald-400" />
                      <p className="text-[12px] font-bold text-slate-700">All rows are valid!</p>
                      <p className="text-[11px] text-slate-400">Click import to proceed.</p>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {/* ═══ SUBMITTING ═══ */}
          {step === "submitting" && (
            <div className="flex-1 flex flex-col items-center justify-center gap-5 p-8">
              <div className="w-16 h-16 rounded-full bg-slate-100 flex items-center justify-center">
                <Loader2 className="text-slate-600 animate-spin" size={32} />
              </div>
              <div className="text-center">
                <p className="text-[16px] font-bold text-slate-800">Importing {meta.label}…</p>
                <p className="text-[12px] text-slate-500 mt-1">
                  Processing in batches of 100 items ({submittingTotal || validRowCount} valid records)
                </p>
              </div>
              <div className="w-full max-w-sm space-y-2">
                <div className="flex justify-between text-[11px] font-medium text-slate-600">
                  <span>Progress</span>
                  <span>{submitProgress}%</span>
                </div>
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-slate-900 rounded-full transition-all duration-300"
                    style={{ width: `${submitProgress}%` }}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  isBackgroundRef.current = true;
                  onClose();
                }}
                className="mt-2 px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-[12px] font-semibold text-slate-600 transition-colors shadow-sm"
              >
                Run in Background
              </button>
            </div>
          )}

          {/* ═══ RESULT ═══ */}
          {step === "result" && submitResult && (
            <div className="flex-1 flex flex-col items-center justify-center gap-4 p-6 overflow-y-auto">
              <div
                className={`w-14 h-14 rounded-full flex items-center justify-center shrink-0 ${submitResult.success ? "bg-emerald-100" : "bg-red-100"
                  }`}
              >
                {submitResult.success ? (
                  <CheckCircle2 className="text-emerald-600" size={28} />
                ) : (
                  <AlertTriangle className="text-red-600" size={28} />
                )}
              </div>
              <div className="text-center max-w-md">
                <p className="text-[16px] font-black text-slate-800">
                  {submitResult.success
                    ? "Import Complete!"
                    : submitResult.count && submitResult.count > 0
                      ? "Import Completed with Warnings"
                      : "Import Failed"}
                </p>
                <p className="text-[12px] text-slate-500 mt-1.5 leading-relaxed">{submitResult.message}</p>
              </div>

              {submitResult.count !== undefined && submitResult.count > 0 && (
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 text-[12px] font-bold">
                  <CheckCircle2 size={14} className="text-emerald-600" />
                  <span>{submitResult.count} {meta.label} successfully imported</span>
                </div>
              )}

              {/* Detailed Failed Items Breakdown */}
              {submitResult.failedItems && submitResult.failedItems.length > 0 && (
                <div className="w-full max-w-lg mt-2 border border-red-200 bg-red-50/50 rounded-xl p-3.5 max-h-56 overflow-y-auto">
                  <div className="flex items-center justify-between mb-2 pb-1 border-b border-red-100">
                    <span className="text-[12px] font-bold text-red-700">
                      Failed Records ({submitResult.failedItems.length})
                    </span>
                    <span className="text-[10px] text-red-500 font-medium">Please review before retrying</span>
                  </div>
                  <div className="space-y-1.5">
                    {submitResult.failedItems.map((item, idx) => (
                      <div key={idx} className="flex items-start gap-2 bg-white p-2 rounded-lg border border-red-100 text-[11px] shadow-xs">
                        <span className="font-bold text-slate-700 shrink-0">Row {item.rowNumber}:</span>
                        <span className="font-semibold text-slate-800 truncate max-w-[130px] shrink-0" title={item.name}>
                          {item.name}
                        </span>
                        <span className="text-red-600 break-words flex-1 select-text" title={item.error}>
                          {item.error}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ── Footer ── */}
        <div className="px-4 sm:px-6 py-3 sm:py-4 border-t border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-2 shrink-0">
          {/* Left nav */}
          <div>
            {step === "upload" && (
              <button
                onClick={() => setStep("intro")}
                className="flex items-center gap-1.5 text-[12px] font-semibold text-slate-500 hover:text-slate-700 transition-colors"
              >
                <ChevronLeft size={14} /> Back
              </button>
            )}
            {step === "mapping" && (
              <button
                onClick={() => { setStep("upload"); setRows([]); setRowErrors([]); setFile(null); }}
                className="flex items-center gap-1.5 text-[12px] font-semibold text-slate-500 hover:text-slate-700 transition-colors"
              >
                <ChevronLeft size={14} /> Back
              </button>
            )}
            {step === "result" && (
              <button
                onClick={() => setStep("mapping")}
                className="flex items-center gap-1.5 text-[12px] font-semibold text-slate-600 hover:text-slate-800 transition-colors h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 shadow-xs"
              >
                <ChevronLeft size={14} /> Back to Preview
              </button>
            )}
          </div>

          {/* Right actions */}
          <div className="flex items-center gap-2">
            {step !== "submitting" && step !== "result" && (
              <button
                onClick={onClose}
                className="h-9 px-4 rounded-lg border border-slate-200 text-slate-600 text-[12px] font-semibold hover:bg-slate-100 transition-colors"
              >
                Cancel
              </button>
            )}

            {step === "intro" && (
              <button
                onClick={() => setStep("upload")}
                className="h-9 px-5 rounded-md bg-slate-900 text-white text-[12px] font-medium flex items-center gap-1.5 hover:bg-slate-800 transition-colors"
              >
                Next: Upload File <ChevronRight size={14} />
              </button>
            )}

            {step === "upload" && (
              <button
                disabled
                className="h-9 px-5 rounded-md bg-slate-900 text-white text-[12px] font-medium flex items-center gap-1.5 opacity-50 cursor-not-allowed"
              >
                <Upload size={14} /> Select a file to continue
              </button>
            )}

            {step === "mapping" && (
              <button
                onClick={handleSubmit}
                disabled={errorCount > 0 || validRowCount === 0 || (hasCategoryUnit && !allMappingsDone)}
                title={
                  hasCategoryUnit && !allMappingsDone
                    ? "Resolve all category & unit mappings first"
                    : errorCount > 0
                      ? `Fix or remove ${errorCount} error row(s) before importing`
                      : validRowCount === 0
                        ? "No valid rows to import"
                        : ""
                }
                className="h-9 px-5 rounded-md bg-slate-900 text-white text-[12px] font-medium flex items-center gap-1.5 hover:bg-slate-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Upload size={14} />
                {hasCategoryUnit && !allMappingsDone
                  ? `Resolve ${unmatchedCategories.length + unmatchedUnits.length} mapping(s)`
                  : errorCount > 0
                    ? `Fix ${errorCount} Error(s) Before Import`
                    : `Import ${validRowCount} ${meta.label}`}
              </button>
            )}

            {step === "result" && (
              <div className="flex items-center gap-2">
                {submitResult && !submitResult.success && (
                  <button
                    onClick={handleSubmit}
                    className="h-9 px-4 rounded-lg bg-emerald-600 text-white text-[12px] font-semibold flex items-center gap-1.5 hover:bg-emerald-700 transition-colors shadow-sm"
                  >
                    <RefreshCw size={13} /> Retry Import
                  </button>
                )}
                <button
                  onClick={onClose}
                  className="h-9 px-5 rounded-md bg-slate-900 text-white text-[12px] font-medium flex items-center gap-1.5 hover:bg-slate-800 transition-colors"
                >
                  Done
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

        {/* Confirmation Modal for All Stocks Imported */}
        {showStockConfirmModal && (
          <div
            className="fixed inset-0 z-[10000] flex items-center justify-center p-4"
            style={{ background: "rgba(15,23,42,0.6)", backdropFilter: "blur(4px)" }}
          >
            <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-md w-full animate-in zoom-in-95 duration-200">
              <div className="flex flex-col items-center text-center">
                <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mb-4">
                  <CheckCheck size={28} />
                </div>
                <h3 className="text-[16px] font-bold text-slate-800 mb-2">
                  Are you confirm you have been imported all the stocks?
                </h3>
                <p className="text-[12px] text-slate-500 leading-relaxed mb-6">
                  Once confirmed, the initial stock import option on the stock list will be permanently removed for this shop.
                </p>
                <div className="flex items-center gap-3 w-full">
                  <button
                    type="button"
                    onClick={() => setShowStockConfirmModal(false)}
                    className="flex-1 h-9 rounded-lg border border-slate-200 text-slate-600 text-[12px] font-semibold hover:bg-slate-50 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const currentShopId = getShopId() || (typeof window !== "undefined" ? localStorage.getItem("shop_id") || "" : "");
                      try {
                        if (currentShopId) {
                          await shopApi.completeInitialStockImport(currentShopId);
                          localStorage.setItem(`stock_import_completed_${currentShopId}`, "true");
                        }
                      } catch (err) {
                        console.error("Failed to persist initial stock import completion to DB:", err);
                      }
                      setShowStockConfirmModal(false);
                      onClose();
                      if (onCompleteStockImport) onCompleteStockImport();
                    }}
                    className="flex-1 h-9 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-bold transition-colors shadow-sm"
                  >
                    Yes, Confirm
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {showQuickCreate && (
          <QuickCreateProductModal
            isOpen={showQuickCreate}
            onClose={() => setShowQuickCreate(false)}
            isInitialStockMode={true}
            onSuccess={() => {
              setShowQuickCreate(false);
              onSuccess();
            }}
          />
        )}

      <style>{`
        @keyframes modalIn {
          from { opacity: 0; transform: scale(0.94) translateY(12px); }
          to   { opacity: 1; transform: scale(1)    translateY(0px); }
        }
      `}</style>
    </div>,
    document.body
  );
};

export default ExcelImportModal;
