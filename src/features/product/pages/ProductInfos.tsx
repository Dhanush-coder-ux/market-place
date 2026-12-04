import React, { useRef, useState, useEffect, useMemo, useCallback, Fragment } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  Package, Search, Filter, Trash2,
  ChevronDown, ChevronRight, Layers,
  AlertCircle, Calendar, Hash, ExternalLink,
  Copy, Check, Pencil, Eye, MoreVertical, RefreshCw, History, Plus,
  FileUp, Download
} from "lucide-react";
import ActionMenu, { ActionMenuItem, ActionMenuDivider } from "@/components/common/ActionMenu";
import ExcelImportModal from "@/components/common/ExcelImportModal";
import ProductExportModal from "../components/ProductExportModal";
import { VariantRows, BatchCards, SerialBadgeList, analyzeProductStock } from "../../inventory/components/StockTree";
import { Modal } from "@/components/common/SuperUI";
import { useHeader } from "@/context/HeaderContext";
import { useApi } from "@/context/ApiContext";
import { useInfiniteScroll } from "@/hooks/useInfiniteScroll";
import { useToast } from "@/context/ToastContext";
import { ColumnPicker } from "@/components/common/ColumnPicker";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { PaginationFooter, PaginationCountPill } from "@/components/common/PaginationFooter";
import { GradientButton, SearchBar, Button } from "@/components/ui";
import { StatCard } from "@/components/common/StatsCard";
import SkeletonLoader from "@/components/common/SkeletonLoader";
import { ENDPOINTS, getShopId } from "@/services/endpoints";
import type { InventoryRecord } from "@/types/api";
import { RightSidebarFilter } from "@/components/common/RightSidebarFilter";
import { ReusableSelect } from "@/components/ui/ReusableSelect";
import { AntBadge } from "@/components/ui/AntBadge";
import { PriceCell } from "@/components/common/PriceCell";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { getOutOfStockInactivationInfo, getOutOfStockBadgeClass } from "@/utils/outOfStockStatus";
import { resolveAssetUrl } from "@/utils/assetUrl";

// --- Helpers (logic unchanged) ---
const formatCurrency = (amount?: any) => {
  if (amount === undefined || amount === null || amount === "—") return "—";
  const num = Number(amount);
  if (isNaN(num)) return amount;
  return `₹${num.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const columnLabels: Record<string, string> = {
  barcode: "Barcode",
  buy_price: "Buy Price",
  sell_price: "Sell Price",
  stocks: "Stock",
  status: "Status",
  category: "Category",
  unit: "Unit",
  supplier: "Supplier",
  serial_number: "Serials",
  storage_location: "Storage Location",
};

const columnOrder = [
  "category",
  "supplier",
  "unit",
  "buy_price",
  "sell_price",
  "stocks",
  "status",
  "storage_location",
  "barcode",
  "serial_number"
];

const hiddenProductColumns = new Set(["cost_to_make", "stocks", "status", "reorder_point"]);

const sortKeys = (keys: string[]) => {
  return [...keys].sort((a, b) => {
    const idxA = columnOrder.indexOf(a);
    const idxB = columnOrder.indexOf(b);
    if (idxA === -1 && idxB === -1) return a.localeCompare(b);
    if (idxA === -1) return 1;
    if (idxB === -1) return -1;
    return idxA - idxB;
  });
};

const getColumnLabel = (key: string) => {
  if (columnLabels[key]) return columnLabels[key];
  return key
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
};

const calculateProductStock = (p: any) => {
  const normalizeVariants = (raw: any): any[] => {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw;
    if (typeof raw === 'object') return Object.values(raw);
    return [];
  };
  const combinations = normalizeVariants(p.variant_infos || p.variants).filter((v: any) => v && v.id !== null);
  const batches = (() => {
    const bs = p.batch_infos || p.batches;
    if (Array.isArray(bs)) return bs.filter((b: any) => b && b.id !== null);
    if (bs && typeof bs === 'object' && Object.keys(bs).length > 0) return [bs];
    return [];
  })();

  const hasVariants = !!(p.type_infos?.has_variant) || combinations.length > 0;
  const hasBatches = !!(p.type_infos?.has_batch) || batches.length > 0;

  const calculateVariantStock = (comb: any) => {
    const vBatches = comb.batch_infos ?? comb.batches ?? [];
    const vHasBatches = vBatches.length > 0;
    let vStock = Number(comb.stock_infos?.available_stocks ?? comb.stock_infos?.physical_stocks ?? comb.stocks ?? comb.stock ?? comb.datas?.stocks ?? comb.datas?.datas?.stocks ?? 0);
    if (vHasBatches && vStock === 0) {
      vStock = vBatches.reduce((acc: number, b: any) => acc + Number(b.stock_infos?.available_stocks ?? b.stock_infos?.physical_stocks ?? b.stocks ?? 0), 0);
    }
    return vStock;
  };

  let computedStock = Number(p.stock_infos?.available_stocks ?? p.stock_infos?.physical_stocks ?? p.stocks ?? p.quantity ?? 0);
  if (hasVariants) {
    computedStock = combinations.reduce((acc: number, comb: any) => acc + calculateVariantStock(comb), 0);
  } else if (hasBatches && computedStock === 0) {
    computedStock = batches.reduce((acc: number, b: any) => acc + Number(b.stock_infos?.available_stocks ?? b.stock_infos?.physical_stocks ?? b.stocks ?? 0), 0);
  }
  return computedStock;
};







// --- Copy SKU Button with Micro-Animation ---
const CopySKUButton = ({ val }: { val: string }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(val);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`inline-flex items-center justify-center p-0.5 rounded transition-all duration-200 ${copied ? "text-emerald-500 bg-emerald-50" : "text-slate-350 hover:text-blue-600 hover:bg-slate-100/80"
        }`}
      title="Copy SKU"
    >
      {copied ? (
        <Check size={10} className="animate-in zoom-in duration-200" />
      ) : (
        <Copy size={10} className="transition-transform duration-200 active:scale-75" />
      )}
    </button>
  );
};

// --- Dropdown for Variant / Batch Product Columns (replaces "—") ---
interface VariantColumnDropdownProps {
  columnKey: "buy_price" | "sell_price" | "price" | "mrp" | "barcode" | "sku" | "hsn";
  columnLabel: string;
  items: any[];
  isVariant: boolean;
  gstRate: number | string;
  isExpanded: boolean;
  onToggleExpand: () => void;
}

const VariantColumnDropdown: React.FC<VariantColumnDropdownProps> = ({
  columnKey,
  columnLabel,
  items,
  isVariant,
  gstRate,
  isExpanded,
  onToggleExpand,
}) => {
  const cleanGstRate = typeof gstRate === "string"
    ? parseFloat(gstRate.replace(/[^0-9.]/g, "")) || 0
    : Number(gstRate) || 0;

  const details = useMemo(() => {
    return items.map((it, idx) => {
      const name =
        it.variant_name ||
        it.name ||
        it.batch_number ||
        it.batch_name ||
        it.batch ||
        (it.combination ? Object.values(it.combination).join(" / ") : null) ||
        `${isVariant ? "Variant" : "Batch"} ${idx + 1}`;

      const pInfo = it.pricing_infos || it;

      if (columnKey === "buy_price") {
        const rawBuy = pInfo.buy_price ?? it.buy_price ?? it.cost_price;
        const numBuy = rawBuy !== undefined && rawBuy !== null && !isNaN(Number(rawBuy)) && Number(rawBuy) > 0 ? Number(rawBuy) : null;
        if (numBuy !== null) {
          let totalBuy = numBuy;
          let gstAmt = 0;
          if (cleanGstRate > 0) {
            const rawTotal = numBuy * (1 + cleanGstRate / 100);
            totalBuy = Math.abs(rawTotal - Math.round(rawTotal)) < 0.01 ? Math.round(rawTotal) : Math.round(rawTotal * 100) / 100;
            gstAmt = Math.round((totalBuy - numBuy) * 100) / 100;
          }
          return {
            name,
            numVal: totalBuy,
            display: formatCurrency(totalBuy),
            subDisplay: gstAmt > 0 ? `${formatCurrency(numBuy)} + ${formatCurrency(gstAmt)} GST` : null,
            hasValue: true,
          };
        }
        return { name, numVal: null, display: "Set on purchase", subDisplay: null, hasValue: false };
      }

      if (columnKey === "sell_price" || columnKey === "price") {
        const rawSell = pInfo.sell_price ?? it.sell_price ?? it.price;
        const numSell = rawSell !== undefined && rawSell !== null && !isNaN(Number(rawSell)) && Number(rawSell) > 0 ? Number(rawSell) : null;
        if (numSell !== null) {
          return {
            name,
            numVal: numSell,
            display: formatCurrency(numSell),
            subDisplay: null,
            hasValue: true,
          };
        }
        return { name, numVal: null, display: "Set on purchase", subDisplay: null, hasValue: false };
      }

      if (columnKey === "mrp") {
        const rawMrp = pInfo.mrp ?? it.mrp ?? it.additional_infos?.mrp;
        const numMrp = rawMrp !== undefined && rawMrp !== null && !isNaN(Number(rawMrp)) && Number(rawMrp) > 0 ? Number(rawMrp) : null;
        if (numMrp !== null) {
          return {
            name,
            numVal: numMrp,
            display: formatCurrency(numMrp),
            subDisplay: null,
            hasValue: true,
          };
        }
        return { name, numVal: null, display: "—", subDisplay: null, hasValue: false };
      }

      if (columnKey === "hsn") {
        const hsnVal = it.hsn || it.hsn_code || it.additional_infos?.hsn || it.additional_infos?.hsn_code || "";
        if (hsnVal) {
          return {
            name,
            numVal: null,
            display: String(hsnVal),
            subDisplay: null,
            hasValue: true,
          };
        }
        return { name, numVal: null, display: "—", subDisplay: null, hasValue: false };
      }

      if (columnKey === "barcode") {
        const bc = it.barcode || it.additional_infos?.barcode || "";
        if (bc) {
          return {
            name,
            numVal: null,
            display: String(bc),
            subDisplay: null,
            hasValue: true,
          };
        }
        return { name, numVal: null, display: "—", subDisplay: null, hasValue: false };
      }

      if (columnKey === "sku") {
        const skuVal = it.sku || it.additional_infos?.sku || "";
        if (skuVal) {
          return {
            name,
            numVal: null,
            display: String(skuVal),
            subDisplay: null,
            hasValue: true,
          };
        }
        return { name, numVal: null, display: "—", subDisplay: null, hasValue: false };
      }

      return { name, numVal: null, display: "—", subDisplay: null, hasValue: false };
    });
  }, [items, columnKey, isVariant, cleanGstRate]);

  // Compute summary for button
  const validNumbers = details.map((d) => d.numVal).filter((v): v is number => v !== null && v > 0);
  let summaryText = "";

  if (validNumbers.length > 0) {
    const min = Math.min(...validNumbers);
    const max = Math.max(...validNumbers);
    if (min === max) {
      summaryText = formatCurrency(min);
    } else {
      summaryText = `${formatCurrency(min)} – ${formatCurrency(max)}`;
    }
  }

  const defaultBadgeText = isVariant ? "Available in variant tab" : "Available in batch tab";
  const buttonLabel = (summaryText && (columnKey === "buy_price" || columnKey === "sell_price")) ? summaryText : defaultBadgeText;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 border border-indigo-100 rounded-lg text-indigo-600 transition-colors cursor-pointer group shadow-2xs"
          title={`Available in ${isVariant ? "variant" : "batch"} tab - click to view ${columnLabel}`}
        >
          <Layers size={11} className="text-indigo-500 shrink-0" />
          <span className="text-[11px] font-bold text-indigo-600 truncate max-w-[155px]">
            {buttonLabel}
          </span>
          <ChevronDown
            size={11}
            className="text-indigo-400 group-hover:text-indigo-600 transition-transform group-data-[state=open]:rotate-180 shrink-0"
          />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-72 p-0 rounded-xl bg-white shadow-xl border border-slate-200 overflow-hidden z-50 animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-slate-50 px-3 py-2 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Layers size={13} className="text-blue-600" />
            <span className="text-[11px] font-bold text-slate-700">
              {columnLabel} · {isVariant ? `${items.length} Variants` : `${items.length} Batches`}
            </span>
          </div>
          <span className="text-[10px] text-slate-400 font-medium">Breakdown</span>
        </div>

        <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 p-1">
          {details.map((it, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between px-2.5 py-1.5 hover:bg-slate-50 rounded-lg transition-colors text-[11px]"
            >
              <span className="font-medium text-slate-700 truncate mr-2" title={it.name}>
                {it.name}
              </span>
              <div className="flex flex-col items-end shrink-0">
                <span
                  className={`tabular-nums ${
                    it.hasValue ? "font-bold text-slate-800" : "font-medium text-slate-400 text-[10.5px]"
                  }`}
                >
                  {it.display}
                </span>
                {it.subDisplay && (
                  <span className="text-[9.5px] text-slate-400 font-medium">
                    {it.subDisplay}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="p-1.5 bg-slate-50 border-t border-slate-100">
          <button
            type="button"
            onClick={() => {
              onToggleExpand();
            }}
            className="w-full flex items-center justify-center gap-1.5 py-1 px-2 rounded-lg text-[11px] font-bold text-blue-600 hover:text-blue-700 hover:bg-blue-100/50 transition-colors"
          >
            <Layers size={12} />
            {isExpanded ? "Collapse in table" : "Expand all in table"}
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
};

/* â”€â”€â”€ Product Row â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
const ProductRow = React.memo(
  ({
    p,
    isSelected,
    onSelect,
    isExpanded,
    toggleExpand,
    selectedKeys,
    onDelete,
    innerRef: _innerRef,
  }: {
    p: InventoryRecord;
    isSelected: boolean;
    onSelect: (p: InventoryRecord) => void;
    isExpanded: boolean;
    toggleExpand: (id: string) => void;
    selectedKeys: string[];
    onDelete: (p: InventoryRecord) => void;
    innerRef?: React.Ref<HTMLTableRowElement>;
  }) => {
    const navigate = useNavigate();
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [showVariantModal, setShowVariantModal] = useState(false);
    const [showBatchModal, setShowBatchModal] = useState(false);
    const [showSerialModal, setShowSerialModal] = useState(false);
    const menuTriggerRef = useRef<HTMLButtonElement>(null);
    const datas = (p.additional_infos as any) || (p.datas as any) || {};

    const extractSerials = (val: any): string[] => {
      if (!val) return [];
      const getNames = (arr: any[]): string[] => {
        return arr.map((v: any) => typeof v === 'object' && v !== null ? v.name || v.serial || "" : String(v)).filter(Boolean);
      };
      if (Array.isArray(val)) return getNames(val);
      if (val && typeof val === "object") {
        if (Array.isArray(val.serial_numbers)) return getNames(val.serial_numbers);
        if (Array.isArray(val.serialno_infos)) return getNames(val.serialno_infos);
      }
      return [];
    };

    // Normalize variants: backend may return a dict {id: {...}} or an array
    const normalizeVariants = (raw: any): any[] => {
      if (!raw) return [];
      if (Array.isArray(raw)) return raw;
      if (typeof raw === 'object') return Object.values(raw);
      return [];
    };

    const combinations = useMemo(
      () => normalizeVariants(p.variant_infos || p.variants || datas.variant_infos || datas.variants || datas.combinations).filter((v: any) => v && v.id !== null),
      [p.variant_infos, p.variants, datas.variant_infos, datas.variants, datas.combinations]
    );

    const batches = useMemo(
      () => {
        const bs = p.batch_infos || p.batches || datas.batch_infos || datas.batches;
        if (Array.isArray(bs)) return bs.filter((b: any) => b && b.id !== null);
        if (bs && typeof bs === 'object' && Object.keys(bs).length > 0) return [bs];
        return [];
      },
      [p.batch_infos, p.batches, datas.batch_infos, datas.batches]
    );

    const hasVariants = !!(p.type_infos?.has_variant || datas.has_variants || datas.has_varients) || combinations.length > 0;
    const hasBatches = !!(p.type_infos?.has_batch || datas.has_batch) || batches.length > 0;

    const rootSerials = extractSerials((p as any).serialno_infos || (p as any).serials || (p as any).serial_number);
    const hasSerials = !!(p.type_infos?.has_serialno) || rootSerials.length > 0;
    const isExpandable = hasVariants || hasBatches || hasSerials;

    let computedStock = calculateProductStock(p);
    const oosInfo = getOutOfStockInactivationInfo(p, computedStock <= 0);

    let computedSellPrice = p.pricing_infos?.sell_price ?? (p as any).sell_price ?? (p as any).selling_price ?? (p as any).datas?.sell_price ?? (p as any).datas?.selling_price;
    let computedBuyPrice = p.pricing_infos?.buy_price ?? (p as any).buy_price ?? (p as any).cost_to_make ?? (p as any).cost_price ?? (p as any).raw_buy_price ?? (p as any).pricing_infos?.cost_price ?? (p as any).datas?.buy_price ?? (p as any).datas?.cost_to_make ?? (p as any).datas?.cost_price ?? (p as any).additional_infos?.buy_price ?? (p as any).additional_infos?.cost_to_make;
    if (!hasVariants && hasBatches && (computedSellPrice === undefined || computedSellPrice === null)) {
      const firstBatch = batches[0];
      if (firstBatch) {
        computedSellPrice = firstBatch.pricing_infos?.sell_price ?? firstBatch.sell_price ?? firstBatch.selling_price;
        computedBuyPrice = firstBatch.pricing_infos?.buy_price ?? firstBatch.buy_price ?? firstBatch.cost_price ?? firstBatch.cost_to_make;
      }
    }

    const { totalSerials, totalBatches } = useMemo(() => {
      let ts = rootSerials.length;
      let tb = batches.length;
      if (hasVariants) {
        combinations.forEach((c: any) => {
          const cDatas = c.additional_infos || c.datas || {};
          const cSerials = extractSerials(
            c.serialno_infos ||
            c.serial_numbers ||
            cDatas.serial_numbers ||
            (cDatas.datas && cDatas.datas.serial_numbers)
          );
          ts += cSerials.length;
          const cBatches = c.batch_infos || c.batches;
          const cBatchesList = Array.isArray(cBatches) ? cBatches : (cBatches && Object.keys(cBatches).length > 0 ? [cBatches] : []);
          tb += cBatchesList.length;
          cBatchesList.forEach((cb: any) => {
            ts += extractSerials(
              cb.serialno_infos || cb.serial_numbers || (cb.additional_infos && cb.additional_infos.serial_numbers)
            ).length;
          });
        });
      }
      return { totalSerials: ts, totalBatches: tb };
    }, [rootSerials, batches, hasVariants, combinations]);

    const [showAllBadges, setShowAllBadges] = useState(false);

    const badges: React.ReactNode[] = [];



    if (hasVariants) {
      badges.push(
        <AntBadge key="var" variant="at-variant" type="tag" icon={<Layers size={9} />}>
          {combinations.length} variants
        </AntBadge>
      );
    }

    const trackingInfo: any[] = [];
    if (!hasVariants) {
      if (totalBatches > 0) trackingInfo.push({ label: `${totalBatches} batches`, icon: Calendar, color: "coral", bg: "bg-[var(--at-batch-bg)]", text: "text-[var(--at-batch-tx)] border-[var(--at-batch-bd)]" });
      if (totalSerials > 0) trackingInfo.push({ label: `${totalSerials} serials`, icon: Hash, color: "rose", bg: "bg-[var(--at-serial-bg)]", text: "text-[var(--at-serial-tx)] border-[var(--at-serial-bd)]" });
    }

    const visibleBadges = showAllBadges ? badges : badges.slice(0, 2);
    const remainingBadges = badges.length - 2;

    const productName = p.name || "N/A";
    const initial = String(productName[0]).toUpperCase();

    return (
      <Fragment key={p.id}>
        <tr
          ref={_innerRef}
          className={`group border-b border-slate-200 transition-colors cursor-pointer ${isSelected ? "bg-blue-50 border-l-2 border-l-blue-500" : isExpanded ? "bg-slate-50/70" : "hover:bg-slate-50/60"
            }`}
          onClick={() => toggleExpand(p.id)}
        >
          {/* Checkbox */}
          <td className="px-3 py-2.5 w-10 text-center" onClick={(e) => e.stopPropagation()}>
            <input
              type="checkbox"
              checked={isSelected}
              onChange={() => onSelect(p)}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500/20"
            />
          </td>

          {/* Expand toggle */}
          <td className="px-3 py-2.5 text-center w-10">
            {isExpandable ? (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  toggleExpand(p.id);
                }}
                className={`w-5 h-5 mx-auto rounded flex items-center justify-center transition-colors ${isExpanded
                  ? "bg-blue-600 text-white"
                  : "text-blue-300 hover:text-blue-500"
                  }`}
              >
                {isExpanded ? (
                  <ChevronDown size={12} />
                ) : (
                  <ChevronRight size={12} />
                )}
              </button>
            ) : (
              <div className="w-5 h-5 mx-auto flex items-center justify-center">
                <div className="w-1 h-1 rounded-full bg-slate-200" />
              </div>
            )}
          </td>

          {/* Product ID */}
          <td className="px-3 py-2.5 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
            {(() => {
              const uiId = (p as any).ui_id || p.id || "";
              if (!uiId) return <span className="text-[12px] font-medium text-slate-400">—</span>;
              const trimmedId = uiId.length > 16 ? `${uiId.slice(0, 12)}...` : uiId;
              return (
                <span className="flex items-center gap-1 text-[12px] font-medium text-slate-600">
                  <span className="font-mono tabular-nums" title={uiId}>
                    {trimmedId}
                  </span>
                  <CopySKUButton val={uiId} />
                </span>
              );
            })()}
          </td>

          {/* Product identity */}
          <td className="px-3 py-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-md bg-slate-100 flex items-center justify-center text-slate-600 text-[11px] font-semibold shrink-0 select-none overflow-hidden">
                {(() => {
                  const imgUrl = (p as any).image_url || (p as any).image || datas.image_url || datas.image || datas.images;
                  const singleUrl = resolveAssetUrl(Array.isArray(imgUrl) ? imgUrl[0] : imgUrl);
                  return typeof singleUrl === "string" && singleUrl ? (
                    <img src={singleUrl} alt={productName} className="w-full h-full object-cover" />
                  ) : (
                    initial
                  );
                })()}
              </div>
              <div className="flex flex-col gap-0.5 min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[13px] font-medium text-slate-800 truncate leading-none">
                    {productName}
                  </span>
                  <div className="flex items-center gap-1 flex-wrap">
                    {visibleBadges}
                    {!showAllBadges && remainingBadges > 0 && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowAllBadges(true);
                        }}
                        className="text-[10px] font-medium text-slate-400 hover:text-slate-600 transition-colors"
                      >
                        +{remainingBadges}
                      </button>
                    )}
                    {p.is_active === false ? (
                      <span
                        title={oosInfo.tooltipText ?? undefined}
                        className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-bold border leading-none ${
                          oosInfo.isAutoInactivated
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : "bg-slate-100 text-slate-600 border-slate-200"
                        }`}
                      >
                        {oosInfo.isAutoInactivated ? "Auto-Inactive (90d Out of Stock)" : "Inactive"}
                      </span>
                    ) : (
                      oosInfo.isTracked &&
                      computedStock <= 0 &&
                      oosInfo.shortBadgeLabel && (
                        <span
                          title={oosInfo.tooltipText ?? undefined}
                          className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold border leading-none ${getOutOfStockBadgeClass(oosInfo)}`}
                        >
                          {oosInfo.shortBadgeLabel}
                        </span>
                      )
                    )}
                  </div>
                </div>
                {trackingInfo.length > 0 && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleExpand(p.id);
                    }}
                    className={`mt-1 flex items-center gap-2 w-fit px-2 py-1.5 rounded-xl border transition-all ${isExpanded
                      ? "bg-slate-50 border-slate-200"
                      : "bg-white border-slate-200 hover:border-blue-300 shadow-sm"
                      }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Tracking:</span>
                      {trackingInfo.map((info, idx) => {
                        const Icon = info.icon;
                        return (
                          <span
                            key={idx}
                            className={`flex items-center gap-1 text-[10px] font-bold ${info.text} ${info.bg} border ${info.border} px-1.5 py-0.5 rounded-xl leading-none`}
                          >
                            <Icon size={10} />
                            {info.label}
                          </span>
                        );
                      })}
                    </div>
                    <div className={`ml-1 p-0.5 rounded-xl transition-colors ${isExpanded ? 'bg-blue-100 text-blue-600' : 'bg-slate-100 text-slate-400 group-hover:bg-blue-50 group-hover:text-blue-500'}`}>
                      {isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                    </div>
                  </button>
                )}
                <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                  {Boolean(p.brand || datas.brand || (p as any).brand) && (
                    <span className="text-[11px] font-medium text-[#38414F] bg-[#EEF1F5] px-2.5 py-0.5 rounded-full border border-[#CBD3DE]">
                      {p.brand || datas.brand || (p as any).brand}
                    </span>
                  )}
                  {(p.gst || datas.gst || (p as any).gst) && (
                    <span className="text-[10px] font-semibold text-[var(--lb-gst-tx)] bg-[var(--lb-gst-bg)] px-1.5 py-0.5 rounded-md border border-[var(--lb-gst-bd)] uppercase">
                      GST {p.gst || datas.gst || (p as any).gst}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </td>

          {/* SKU */}
          <td className="px-3 py-2.5 whitespace-nowrap">
            {(() => {
              const actualSku = p.sku || datas.sku || "";
              if (!actualSku && ((hasVariants && combinations.length > 0) || (!hasVariants && hasBatches && batches.length > 0))) {
                return (
                  <VariantColumnDropdown
                    columnKey="sku"
                    columnLabel="SKU"
                    items={hasVariants ? combinations : batches}
                    isVariant={hasVariants}
                    gstRate={0}
                    isExpanded={isExpanded}
                    onToggleExpand={() => toggleExpand(p.id)}
                  />
                );
              }
              if (!actualSku) return <span className="text-[12px] font-medium text-slate-400">—</span>;
              return (
                <div className="flex items-center gap-1.5">
                  <span className="text-[12px] font-medium text-slate-700 font-mono" title={actualSku}>
                    {actualSku}
                  </span>
                  <CopySKUButton val={actualSku} />
                </div>
              );
            })()}
          </td>

          {/* Dynamic columns */}
          {selectedKeys.map((key) => {
            let value = datas[key] !== undefined && datas[key] !== null ? datas[key] : (p as any)[key];

            // Map the nested backend schema properly
            if (key === "buy_price") value = computedBuyPrice;
            if (key === "sell_price") value = computedSellPrice;
            if (key === "stocks") value = computedStock;

            if (key === "category") {
              const catName = (p as any).category_infos?.name || datas.category || p.category;
              value = catName || (p.category_id && !p.category_id.includes("-") ? p.category_id : "Uncategorized");
            }
            if (key === "unit") value = (p as any).unit_infos?.name || datas.unit || p.unit || (p as any).unit_id;

            if (key === "buy_price" || key === "sell_price" || key === "price") {
              if (hasVariants && combinations.length > 0) {
                return (
                  <td key={key} className="px-3 py-2.5 whitespace-nowrap">
                    <VariantColumnDropdown
                      columnKey={key as any}
                      columnLabel={key === "buy_price" ? "Buy Price" : "Sell Price"}
                      items={combinations}
                      isVariant={true}
                      gstRate={p.gst || datas.gst || (p as any).gst || 0}
                      isExpanded={isExpanded}
                      onToggleExpand={() => toggleExpand(p.id)}
                    />
                  </td>
                );
              } else if (!hasVariants && hasBatches && batches.length > 0) {
                return (
                  <td key={key} className="px-3 py-2.5 whitespace-nowrap">
                    <VariantColumnDropdown
                      columnKey={key as any}
                      columnLabel={key === "buy_price" ? "Buy Price" : "Sell Price"}
                      items={batches}
                      isVariant={false}
                      gstRate={p.gst || datas.gst || (p as any).gst || 0}
                      isExpanded={isExpanded}
                      onToggleExpand={() => toggleExpand(p.id)}
                    />
                  </td>
                );
              }

              let displayPrice = formatCurrency(value);
              let actualNumericPrice = value;

              if (hasVariants && combinations.length > 0) {
                const prices = combinations.map((c: any) => {
                  const pInfo = c.pricing_infos || c;
                  return key === "buy_price" ? (pInfo.buy_price ?? c.buy_price) : (pInfo.sell_price ?? c.sell_price);
                }).filter((pr: any) => pr !== undefined && pr !== null && !isNaN(Number(pr)) && Number(pr) > 0);
                if (prices.length > 0) {
                  displayPrice = formatCurrency(prices[0]);
                  actualNumericPrice = prices[0];
                }
              } else if (!hasVariants && hasBatches && batches.length > 0) {
                const prices = batches.map((b: any) => {
                  const pInfo = b.pricing_infos || b;
                  return key === "buy_price" ? (pInfo.buy_price ?? b.buy_price) : (pInfo.sell_price ?? b.sell_price);
                }).filter((pr: any) => pr !== undefined && pr !== null && !isNaN(Number(pr)) && Number(pr) > 0);
                if (prices.length > 0) {
                  displayPrice = formatCurrency(prices[0]);
                  actualNumericPrice = prices[0];
                }
              }

              if (key === "buy_price" && (!actualNumericPrice || isNaN(Number(actualNumericPrice)) || Number(actualNumericPrice) <= 0)) {
                return (
                  <td key={key} className="px-3 py-2.5 whitespace-nowrap">
                    <span className="text-[13px] font-semibold text-slate-400">—</span>
                  </td>
                );
              }

              if (key === "sell_price") {
                const mrpValue = (datas as any).mrp || (p as any).mrp || (p as any).additional_infos?.mrp;
                const gstValue = (p as any).gst || datas.gst || "18";
                const discountValue = (datas as any).discount_percent || (p as any).discount_percent || (p as any).additional_infos?.discount_percent || 0;
                const offerExpiry = (datas as any).offer_valid_until || (p as any).offer_valid_until || (p as any).additional_infos?.offer_valid_until;

                return (
                  <td key={key} className="px-3 py-2.5 whitespace-nowrap">
                    <PriceCell
                      sellingPrice={actualNumericPrice}
                      mrp={mrpValue}
                      gstRate={gstValue}
                      discountPercent={discountValue}
                      offerValidUntil={offerExpiry}
                      size="sm"
                    />
                  </td>
                );
              }

              let isGstApplied = false;
              let gstAmount = 0;
              let totalPrice = actualNumericPrice;

              if (key === "buy_price" && (p.gst || datas.gst || (p as any).gst) && actualNumericPrice && !isNaN(Number(actualNumericPrice))) {
                const gstRate = parseFloat(String(p.gst || datas.gst || (p as any).gst).replace(/[^0-9.]/g, '')) || 0;
                if (gstRate > 0) {
                  const numPrice = Number(actualNumericPrice);
                  const rawTotal = numPrice * (1 + gstRate / 100);
                  totalPrice = Math.abs(rawTotal - Math.round(rawTotal)) < 0.01 ? Math.round(rawTotal) : Math.round(rawTotal * 100) / 100;
                  gstAmount = Math.round((totalPrice - numPrice) * 100) / 100;
                  isGstApplied = true;
                  displayPrice = formatCurrency(totalPrice);
                }
              }

              return (
                <td key={key} className="px-3 py-2.5 whitespace-nowrap">
                  <div className="flex flex-col">
                    <span
                      className={`tabular-nums flex items-baseline gap-1 ${key === "buy_price"
                        ? "text-[13px] font-bold text-slate-800"
                        : "text-[13px] font-semibold text-slate-700"
                        }`}
                    >
                      {displayPrice}
                    </span>
                    {isGstApplied && (
                      <span className="text-[10px] text-slate-500 font-medium mt-0.5">
                        {formatCurrency(actualNumericPrice)} + {formatCurrency(gstAmount)} GST
                      </span>
                    )}
                  </div>
                </td>
              );
            }

            if (key === "stocks" || key === "quantity") {
              return (
                <td key={key} className="px-3 py-2.5 whitespace-nowrap">
                  <span className="text-[13px] font-semibold text-blue-600 tabular-nums">
                    {value}
                  </span>
                </td>
              );
            }



            if (key === "storage_location") {
              const sl = (p as any).storage_location_infos || (datas as any).storage_location_infos;
              let displayText = "—";
              if (sl && typeof sl === 'object' && Object.keys(sl).length > 0) {
                displayText = sl.name || sl.storage_location || sl.location || "—";
              }
              return (
                <td key={key} className="px-3 py-2.5 whitespace-nowrap">
                  <span className="text-[12px] font-medium text-slate-700">
                    {displayText}
                  </span>
                </td>
              );
            }

            if (key === "status") {
              const status = analyzeProductStock(p).status;
              return (
                <td key={key} className="px-3 py-2.5 whitespace-nowrap">
                  <AntBadge variant={status.variant} type="pill" dot>
                    {status.label}
                  </AntBadge>
                </td>
              );
            }

            if (key === "serial_number") {
              const sList = rootSerials;
              if (sList.length === 0 && totalSerials > 0) {
                return (
                  <td key={key} className="px-3 py-2.5 whitespace-nowrap">
                    <span className="text-[11px] text-slate-400">
                      See variants
                    </span>
                  </td>
                );
              }
              return (
                <td key={key} className="px-3 py-2.5 whitespace-nowrap">
                  {sList.length > 0 ? (
                    <div className="flex items-center gap-1">
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded-xl text-[10px] font-mono font-medium bg-violet-50 text-violet-600 border border-violet-100 leading-none">
                        {sList[0]}
                      </span>
                      {sList.length > 1 && (
                        <span className="text-[10px] text-slate-400 font-medium">
                          +{sList.length - 1}
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="text-slate-200 text-sm">—</span>
                  )}
                </td>
              );
            }

            if (key === "barcode") {
              const rawBarcode = p.barcode || datas.barcode || "";
              if (!rawBarcode && ((hasVariants && combinations.length > 0) || (!hasVariants && hasBatches && batches.length > 0))) {
                return (
                  <td key={key} className="px-3 py-2.5 whitespace-nowrap">
                    <VariantColumnDropdown
                      columnKey="barcode"
                      columnLabel="Barcode"
                      items={hasVariants ? combinations : batches}
                      isVariant={hasVariants}
                      gstRate={0}
                      isExpanded={isExpanded}
                      onToggleExpand={() => toggleExpand(p.id)}
                    />
                  </td>
                );
              }
              if (!rawBarcode) {
                return (
                  <td key={key} className="px-3 py-2.5 whitespace-nowrap">
                    <span className="text-[12px] font-medium text-slate-400">—</span>
                  </td>
                );
              }
              const textValue = String(rawBarcode);
              const trimmedBarcode = textValue.length > 16 ? `${textValue.slice(0, 12)}...` : textValue;
              return (
                <td key={key} className="px-3 py-2.5 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                  <span className="flex items-center gap-1 text-[12px] font-medium text-slate-600">
                    <span className="font-mono tabular-nums" title={textValue}>
                      {trimmedBarcode}
                    </span>
                    <CopySKUButton val={textValue} />
                  </span>
                </td>
              );
            }

            if (key === "mrp") {
              if ((hasVariants && combinations.length > 0) || (!hasVariants && hasBatches && batches.length > 0)) {
                return (
                  <td key={key} className="px-3 py-2.5 whitespace-nowrap">
                    <VariantColumnDropdown
                      columnKey="mrp"
                      columnLabel="MRP"
                      items={hasVariants ? combinations : batches}
                      isVariant={hasVariants}
                      gstRate={0}
                      isExpanded={isExpanded}
                      onToggleExpand={() => toggleExpand(p.id)}
                    />
                  </td>
                );
              }
            }

            if (key === "hsn" || key === "hsn_code") {
              if ((hasVariants && combinations.length > 0) || (!hasVariants && hasBatches && batches.length > 0)) {
                return (
                  <td key={key} className="px-3 py-2.5 whitespace-nowrap">
                    <VariantColumnDropdown
                      columnKey="hsn"
                      columnLabel="HSN Code"
                      items={hasVariants ? combinations : batches}
                      isVariant={hasVariants}
                      gstRate={0}
                      isExpanded={isExpanded}
                      onToggleExpand={() => toggleExpand(p.id)}
                    />
                  </td>
                );
              }
            }

            if (key === "category" || key === "supplier") {
              if (
                key === "category" &&
                selectedKeys.includes("supplier")
              ) {
                return (
                  <td key="cat_sup" className="px-3 py-2.5">
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[12px] font-medium text-slate-700 leading-none">
                        {value || "Uncategorized"}
                      </span>
                      <span className="text-[11px] text-slate-400 leading-none">
                        {datas.supplier ||
                          (p as any).supplier ||
                          "No supplier"}
                      </span>
                    </div>
                  </td>
                );
              }
              if (
                key === "supplier" &&
                selectedKeys.includes("category")
              )
                return null;
              return (
                <td key={key} className="px-3 py-2.5 whitespace-nowrap">
                  <span className="text-[12px] font-medium text-slate-600">
                    {value || "—"}
                  </span>
                </td>
              );
            }

            const renderValue = () => {
              if (value === undefined || value === null) return "—";
              if (value === "") return "—";
              if (Array.isArray(value)) {
                if (value.length === 0) return "—";
                if (typeof value[0] === "object") {
                  return value.map((v: any) => {
                    if (v.name && v.values && Array.isArray(v.values)) {
                      return `${v.name} (${v.values.join('/')})`;
                    }
                    if (v.name) return v.name;
                    return JSON.stringify(v);
                  }).join(", ");
                }
                return value.join(", ");
              }
              if (typeof value === "object") return JSON.stringify(value);
              return String(value);
            };

            return (
              <td key={key} className="px-3 py-2.5 whitespace-nowrap">
                <span className="text-[12px] font-medium text-slate-600">
                  {renderValue()}
                </span>
              </td>
            );
          })}

          {/* Actions */}
          <td className="px-3 py-2.5 text-right whitespace-nowrap sticky right-0 bg-white group-hover:bg-slate-50 border-l border-slate-200 z-10 shadow-[-8px_0_12px_-4px_rgba(0,0,0,0.08)] transition-colors" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-end gap-2 relative">
              <button
                onClick={() => navigate(`/product/${p.id}`)}
                className="text-emerald-500 hover:text-emerald-600 transition-colors p-1"
                title="View Product"
              >
                <Eye size={15} />
              </button>
              <button
                onClick={() => navigate(`/product/${p.id}/edit`)}
                className="text-amber-400 hover:text-amber-500 transition-colors p-1"
                title="Edit Product"
              >
                <Pencil size={15} />
              </button>
              <div className="relative">
                <button
                  ref={menuTriggerRef}
                  onClick={(e) => { e.stopPropagation(); setIsMenuOpen(!isMenuOpen); }}
                  className="text-slate-800 hover:text-slate-900 transition-colors p-1"
                  title="More actions"
                >
                  <MoreVertical size={15} />
                </button>
                <ActionMenu
                  triggerRef={menuTriggerRef}
                  open={isMenuOpen}
                  onClose={() => setIsMenuOpen(false)}
                  width={164}
                >
                  <ActionMenuItem icon={<RefreshCw size={13} />} onClick={() => { setIsMenuOpen(false); navigate(`/stock-adjustment`, { state: { product: p } }); }}>
                    Adjust Stock
                  </ActionMenuItem>
                  <ActionMenuItem icon={<History size={13} />} onClick={() => { setIsMenuOpen(false); navigate(`/stock-movement`, { state: { product: p } }); }}>
                    Stock Movements
                  </ActionMenuItem>
                  <ActionMenuItem icon={<Plus size={13} />} onClick={() => {
                    setIsMenuOpen(false);
                    if (hasVariants && combinations.length > 0) {
                      setShowVariantModal(true);
                    } else if (hasBatches && batches.length > 0) {
                      setShowBatchModal(true);
                    } else if (hasSerials && rootSerials.length > 0) {
                      setShowSerialModal(true);
                    } else {
                      navigate(`/purchase/add`, { state: { product: p } });
                    }
                  }}>
                    Add Purchase
                  </ActionMenuItem>
                  <ActionMenuDivider />
                  <ActionMenuItem icon={<Trash2 size={13} />} danger onClick={() => { setIsMenuOpen(false); onDelete(p); }}>
                    Delete
                  </ActionMenuItem>
                </ActionMenu>
              </div>
            </div>
          </td>
        </tr>

        {/* Expanded tree area */}
        {isExpanded && (
          <tr key={`${p.id}-expand`} className="bg-slate-50/40">
            <td
              colSpan={selectedKeys.length + 5}
              className="px-0 py-0 border-b border-slate-50"
            >
              <div className="ml-8 mr-3 my-2 space-y-2 border-l-2 border-slate-200 pl-4">
                {!hasVariants && rootSerials.length > 0 && (
                  <div className="bg-white border border-slate-100 rounded-lg p-3">
                    <p className="text-[10px] font-semibold text-slate-400 mb-2 flex items-center gap-1.5 uppercase tracking-wide">
                      <Hash size={10} className="text-slate-400" />
                      Serial numbers
                    </p>
                    <SerialBadgeList
                      serials={rootSerials}
                    />
                  </div>
                )}

                <div className="animate-in fade-in duration-300">
                  {hasVariants && (
                    <VariantRows
                      combinations={combinations}
                      baseSellPrice={p.pricing_infos?.sell_price || datas.sell_price || (p as any).sell_price}
                      baseBuyPrice={p.pricing_infos?.buy_price || datas.buy_price || (p as any).buy_price}
                      parentGst={p.gst || datas.gst || (p as any).gst}
                      parentStorageLocation={(p as any).storage_location_infos?.storage_location ?? (p as any).storage_location_infos?.name ?? (p as any).storage_location ?? (p as any).location ?? datas.storage_location ?? null}
                      parentReorderPoint={p.reorder_point_infos?.reorder_point ?? (p as any).reorder_point ?? datas.reorder_point ?? null}
                      hideReorderPoint={true}
                      parentMrp={(datas as any).mrp || (p as any).mrp || (p as any).additional_infos?.mrp}
                      parentDiscountPercent={(datas as any).discount_percent || (p as any).discount_percent || (p as any).additional_infos?.discount_percent || 0}
                      parentHsn={datas.hsn_code || (p as any).hsn_code || (p as any).hsn || (datas as any).hsn}
                    />
                  )}
                  {!hasVariants && hasBatches && (
                    <BatchCards 
                      batches={batches} 
                      parentGst={p.gst || datas.gst || (p as any).gst}
                      parentBuyPrice={p.pricing_infos?.buy_price || datas.buy_price || (p as any).buy_price}
                      parentSellPrice={p.pricing_infos?.sell_price || datas.sell_price || (p as any).sell_price}
                    />
                  )}
                </div>
              </div>
            </td>
          </tr>
        )}

        <Modal
          show={showVariantModal}
          onClose={() => setShowVariantModal(false)}
          title={`Select Variant for ${p.name}`}
        >
          <div className="space-y-2 max-h-[60vh] overflow-y-auto">
            {combinations.map((comb: any, idx: number) => {
              const combDatas = comb.datas || {};
              const attributes = comb.attributes || combDatas.attributes || combDatas.datas?.attributes || {};
              let variantLabel = "";
              if (attributes && Object.keys(attributes).length > 0) {
                const entries = Object.entries(attributes);
                if (entries.length === 1) {
                  variantLabel = String(entries[0][1]);
                } else {
                  variantLabel = entries.map(([k, v]) => `${k}: ${v}`).join(' · ');
                }
              } else {
                const rawName = comb.variant_name || comb.name || combDatas.variant_name || combDatas.name;
                if (rawName && typeof rawName === 'string' && rawName.trim() !== '' && rawName !== comb.barcode && rawName !== comb.sku) {
                  variantLabel = rawName;
                } else {
                  variantLabel = `Variant ${idx + 1}`;
                }
              }
              const stockNum = Number(comb.stock_infos?.available_stocks ?? comb.stock_infos?.physical_stocks ?? comb.stocks ?? comb.stock ?? combDatas.stocks ?? combDatas.datas?.stocks ?? 0);
              return (
                <div
                  key={comb.id || idx}
                  className="p-3 border border-slate-200 rounded-lg hover:border-blue-500 cursor-pointer flex justify-between items-center bg-white transition-all shadow-sm hover:shadow-md"
                  onClick={() => {
                    setShowVariantModal(false);
                    const productWithVariant = {
                      ...p,
                      variant_id: comb.id || String(idx),
                      variant: variantLabel,
                      chosen_variant: comb
                    };
                    navigate(`/purchase/add`, { state: { product: productWithVariant } });
                  }}
                >
                  <div>
                    <p className="font-bold text-sm text-slate-800">{variantLabel}</p>
                    <p className="text-xs text-slate-500 font-semibold mt-1">Stock: {stockNum}</p>
                  </div>
                  <ChevronRight size={16} className="text-slate-400" />
                </div>
              );
            })}
          </div>
        </Modal>

        {/* Batch Selection Modal */}
        <Modal
          show={showBatchModal}
          onClose={() => setShowBatchModal(false)}
          title={`Select Batch for ${p.name}`}
        >
          <div className="space-y-2 max-h-[60vh] overflow-y-auto">
            {batches.map((batch: any, idx: number) => {
              const batchLabel = batch.name || batch.batch || `BAT-${String(idx + 1).padStart(3, '0')}`;
              const stockNum = Number(batch.stock_infos?.available_stocks ?? batch.stock_infos?.physical_stocks ?? batch.stocks ?? batch.quantity ?? batch.qty ?? 0);
              return (
                <div
                  key={batch.id || idx}
                  className="p-3 border border-slate-200 rounded-lg hover:border-amber-500 cursor-pointer flex justify-between items-center bg-white transition-all shadow-sm hover:shadow-md"
                  onClick={() => {
                    setShowBatchModal(false);
                    const productWithBatch = {
                      ...p,
                      chosen_batch: { ...batch, name: batchLabel }
                    };
                    navigate(`/purchase/add`, { state: { product: productWithBatch } });
                  }}
                >
                  <div>
                    <p className="font-bold text-sm text-slate-800">{batchLabel}</p>
                    <p className="text-xs text-slate-500 font-semibold mt-1">Stock: {stockNum}</p>
                  </div>
                  <ChevronRight size={16} className="text-slate-400" />
                </div>
              );
            })}
          </div>
        </Modal>

        {/* Serial Selection Modal */}
        <Modal
          show={showSerialModal}
          onClose={() => setShowSerialModal(false)}
          title={`Select Serial Number for ${p.name}`}
        >
          <div className="space-y-2 max-h-[60vh] overflow-y-auto">
            {rootSerials.map((serial: string, idx: number) => {
              return (
                <div
                  key={idx}
                  className="p-3 border border-slate-200 rounded-lg hover:border-emerald-500 cursor-pointer flex justify-between items-center bg-white transition-all shadow-sm hover:shadow-md"
                  onClick={() => {
                    setShowSerialModal(false);
                    const productWithSerial = {
                      ...p,
                      chosen_serial: { name: serial }
                    };
                    navigate(`/purchase/add`, { state: { product: productWithSerial } });
                  }}
                >
                  <div>
                    <p className="font-bold text-sm text-slate-800">{serial}</p>
                  </div>
                  <ChevronRight size={16} className="text-slate-400" />
                </div>
              );
            })}
          </div>
        </Modal>
      </Fragment>
    );
  }
);

/* â”€â”€â”€ Main ProductInfos â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
const ProductInfos = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const isCleanMode = new URLSearchParams(location.search).get("mode") === "clean";

  const handleOpenNewTab = () => {
    window.open(`${window.location.pathname}?mode=clean`, "_blank", "noopener,noreferrer");
  };

  const { setActions, setBottomActions } = useHeader();
  const { getData, postData, deleteData, error, clearError, getLastError } = useApi();
  const { showToast } = useToast();

  const [activeKpi, setActiveKpi] = useState("All Products");
  const [summaryStats, setSummaryStats] = useState<{ total: number; inactive: number; nonTracking: number }>({
    total: 0,
    inactive: 0,
    nonTracking: 0,
  });
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [filterCategory, setFilterCategory] = useState("All");
  const [filterBrand, setFilterBrand] = useState("All");
  const [filterStatus, setFilterStatus] = useState("All");
  const [filterTracking, setFilterTracking] = useState("All");
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);

  const handleRefresh = useCallback(() => {
    setIsRefreshing(true);
    window.dispatchEvent(new CustomEvent('clear-api-cache'));
    setRefreshKey(prev => prev + 1);
    setTimeout(() => setIsRefreshing(false), 800);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchTerm), 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    const currentShopId = getShopId();
    if (!currentShopId) return;
    getData(`${ENDPOINTS.INVENTORIES}/by/shop/${currentShopId}`, { shop_id: currentShopId, limit: "10000", offset: "1" }).then((res) => {
      if (res) {
        const data: InventoryRecord[] = Array.isArray(res?.data)
          ? res.data
          : (res?.data?.inventories ?? (Array.isArray(res?.datas) ? res.datas : (res?.datas?.inventories ?? [])));
        const total = data.length;
        const isUntracked = (p: any) => p.have_tracking === false || p.track_stock === false || p.is_stock_tracked === false || p.type === "service";
        const nonTracking = data.filter(isUntracked).length;
        const inactive = data.filter((p: any) => p.is_active === false && !isUntracked(p)).length;
        setSummaryStats({ total, inactive, nonTracking });
      }
    }).catch(() => {});
  }, [refreshKey, getData]);

  useEffect(() => {
    if (error) {
      showToast(error, "error");
      clearError();
    }
  }, [error, showToast, clearError]);

  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isBulkDeleteDialogOpen, setIsBulkDeleteDialogOpen] = useState(false);
  const [productToDelete, setProductToDelete] = useState<InventoryRecord | null>(null);
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());
  const [selectedProducts, setSelectedProducts] = useState<Set<string>>(new Set());

  const [availableKeys, setAvailableKeys] = useState<string[]>([]);
  const [selectedKeys, setSelectedKeys] = useState<string[]>(() => {
    const saved = localStorage.getItem("product_table_columns");
    return saved
      ? sortKeys(JSON.parse(saved).filter((key: string) => !hiddenProductColumns.has(key)))
      : ["category", "buy_price", "sell_price", "barcode"];
  });

  const sortedSelectedKeys = useMemo(() => sortKeys(selectedKeys), [selectedKeys]);

  useEffect(() => {
    setActions(
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={isRefreshing}
          onClick={handleRefresh}
          className="h-8 w-8 flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 bg-white hover:bg-slate-50 active:scale-95 transition-all shadow-sm shrink-0 disabled:opacity-70"
          title="Refresh"
        >
          <RefreshCw size={13} className={isRefreshing ? "animate-spin text-emerald-600" : ""} />
        </button>
        {!isCleanMode && (
          <button
            onClick={handleOpenNewTab}
            className="h-8 w-8 flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 bg-white hover:bg-slate-50 active:scale-95 transition-all shadow-sm shrink-0"
            title="Open in New Tab"
          >
            <ExternalLink size={13} />
          </button>
        )}

        <button
          onClick={() => setIsImportOpen(true)}
          className="h-8 px-3 rounded-lg border border-slate-200 text-slate-600 font-medium text-[12px] bg-white hover:bg-slate-50 transition-colors flex items-center gap-1.5"
        >
          <FileUp size={13} />
          Import
        </button>

        <button
          onClick={() => setIsExportOpen(true)}
          className="h-8 px-3 rounded-lg border border-slate-200 text-slate-600 font-medium text-[12px] bg-white hover:bg-slate-50 transition-colors flex items-center gap-1.5"
          title="Export Products"
        >
          <Download size={13} />
          Export
        </button>

        <GradientButton
          path="/product/add"
          className="h-8 flex items-center px-4 text-[12px] rounded-lg"
        >
          + Add product
        </GradientButton>
      </div>
    );
    return () => setActions(null);
  }, [setActions, navigate, isCleanMode, isRefreshing, handleRefresh]);

  const fetchPage = useCallback(async (limit: number, offset: number, filters: any) => {
    const currentShopId = getShopId();
    const params: Record<string, string> = {
      shop_id: currentShopId,
      limit: limit.toString(),
      offset: offset.toString(),
      include_meta: "true",
    };
    if (filters.search) params.q = filters.search;

    if (filters.activeKpi === "Inactive Products") {
      params.exclude_active = "true";
      params.exclude_non_tracking = "true";
    }
    if (filters.activeKpi === "Stock Not Tracking") {
      params.exclude_tracking = "true";
    }

    const res = await getData(`${ENDPOINTS.INVENTORIES}/by/shop/${currentShopId}`, params, {
      cacheKey: offset === 1 ? "products-list" : undefined,
    });

    let itemsRaw: InventoryRecord[] = [];
    let total = 0;
    if (res) {
      itemsRaw = Array.isArray(res?.data)
        ? res.data
        : (res?.data?.inventories ?? (Array.isArray(res?.datas) ? res.datas : (res?.datas?.inventories ?? [])));
      total = res?.data?.total_count ?? res?.data?.total ?? (res as any)?.total_count ?? (res as any)?.total ?? 0;
    }

    return {
      items: itemsRaw,
      hasMore: total > 0 ? itemsRaw.length === limit && (offset * limit) < total : itemsRaw.length === limit,
      total,
    };
  }, [getData]);

  const infiniteFilters = useMemo(() => ({
    search: debouncedSearch,
    activeKpi,
    refreshKey,
  }), [debouncedSearch, activeKpi, refreshKey]);

  const {
    items: products,
    loading,
    loadingMore,
    hasMore,
    totalCount,
    lastElementRef,
    loadMore,
  } = useInfiniteScroll<InventoryRecord, typeof infiniteFilters>({
    fetchPage,
    filters: infiniteFilters,
    limit: 100,
  });

  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth < 768 : false
  );
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(min-width: 768px)");
    const update = () => setIsMobile(!mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const keys = new Set<string>();
    (products || []).forEach((p: any) => {
      const datas = p.additional_infos || p.datas;
      if (datas) {
        Object.keys(datas).forEach((k) => {
          if (
            !["name", "id", "shop_id", "variantTypes", "is_active", "images"].includes(k) &&
            !hiddenProductColumns.has(k)
          )
            keys.add(k);
        });
      }
      ["category", "sell_price", "buy_price", "stocks", "status", "barcode", "serial_number"].forEach((k) =>
        keys.add(k)
      );
    });
    setAvailableKeys(sortKeys(Array.from(keys).filter((key) => !hiddenProductColumns.has(key))));
  }, [products]);

  const toggleSelectProduct = (id: string) => {
    setSelectedProducts(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleDelete = async () => {
    if (!productToDelete) return;
    try {
      const currentShopId = getShopId();
      if (!currentShopId) {
        showToast("Shop ID not found", "error");
        return;
      }
      const res = await deleteData(
        `${ENDPOINTS.INVENTORIES}/${currentShopId}/${productToDelete.id}`
      );
      if (res) {
        showToast("Product deleted successfully", "success");
        setRefreshKey((prev: number) => prev + 1);
        setSelectedProducts(prev => {
          const next = new Set(prev);
          next.delete(productToDelete.id);
          return next;
        });
      }
    } catch (e: any) {
      showToast(e?.message || "Failed to delete product", "error");
    } finally {
      setIsDeleteDialogOpen(false);
      setProductToDelete(null);
    }
  };

  const handleBulkDelete = () => {
    if (selectedProducts.size === 0) return;
    setIsBulkDeleteDialogOpen(true);
  };

  const handleBulkDeleteConfirm = async () => {
    if (selectedProducts.size === 0) return;
    setIsBulkDeleteDialogOpen(false);
    try {
      const currentShopId = getShopId();
      if (!currentShopId) {
        showToast("Shop ID not found", "error");
        return;
      }
      const res: any = await postData(
        `${ENDPOINTS.INVENTORIES}/${currentShopId}/bulk-delete`,
        { ids: Array.from(selectedProducts) }
      );
      if (!res) {
        const errMsg = getLastError();
        clearError();
        showToast(errMsg || "You are not authorized or failed to delete selected products.", "error");
        return;
      }
      const resData = res?.data || res;
      const deletedCount = resData?.deleted_count ?? 0;
      const failedCount = resData?.failed_count ?? 0;
      const total = resData?.total ?? selectedProducts.size;

      if (failedCount === 0) {
        showToast(`Successfully deleted all ${deletedCount} selected products.`, "success");
      } else if (deletedCount > 0) {
        showToast(`Deleted ${deletedCount} of ${total} products. ${failedCount} could not be deleted (still has active stock or orders).`, "warning");
      } else {
        showToast(`Could not delete selected products (${failedCount} failed). Products with active stock cannot be deleted.`, "error");
      }
      setSelectedProducts(new Set());
      setRefreshKey((prev: number) => prev + 1);
    } catch (e: any) {
      showToast(e?.message || "Failed to bulk delete products", "error");
    }
  };

  const toggleExpand = (id: string) => {
    const n = new Set(expandedRows);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setExpandedRows(n);
  };

  useEffect(() => {
    if (selectedProducts.size >= 1) {
      setBottomActions(
        <div className="flex items-center justify-between w-full animate-in fade-in slide-in-from-right-4 duration-300">
          <div className="flex items-center gap-3">
            <div className="w-7 h-7 rounded-md bg-blue-500 text-white flex items-center justify-center text-[10px] font-black shrink-0">
              <Package size={14} />
            </div>
            <div>
              <p className="text-[12px] font-bold text-slate-800 leading-tight">
                Selected {selectedProducts.size} {selectedProducts.size === 1 ? "Product" : "Products"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => navigate(`/stock-adjustment`)}
              className="h-8 px-3 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-[11px] transition-colors"
            >
              Adjust Stocks
            </button>
            <button
              onClick={() => navigate(`/stock-movement`)}
              className="h-8 px-3 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-[11px] transition-colors"
            >
              Stock Movements
            </button>
            <button
              onClick={() => navigate(`/purchase/add`)}
              className="h-8 px-3 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-[11px] transition-colors"
            >
              Add Purchase
            </button>
            <button
              onClick={handleBulkDelete}
              className="h-8 px-3 rounded-md border border-red-200 bg-red-50 hover:bg-red-100 text-red-600 font-bold text-[11px] transition-colors flex items-center gap-1.5"
            >
              <Trash2 size={13} />
              Delete All
            </button>
          </div>
        </div>
      );
    } else {
      setBottomActions(null);
    }
    return () => setBottomActions(null);
  }, [selectedProducts, setBottomActions, navigate]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    (products || []).forEach((p: any) => {
      const cat = p.category_infos?.name || p.additional_infos?.category || p.datas?.category || p.category;
      if (cat && typeof cat === 'string') set.add(cat.trim());
    });
    return Array.from(set).sort();
  }, [products]);

  const availableBrands = useMemo(() => {
    const set = new Set<string>();
    (products || []).forEach((p: any) => {
      const b = p.brand || p.additional_infos?.brand || p.datas?.brand;
      if (b && typeof b === 'string') set.add(b.trim());
    });
    return Array.from(set).sort();
  }, [products]);

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (fromDate) count++;
    if (toDate) count++;
    if (filterCategory !== "All") count++;
    if (filterBrand !== "All") count++;
    if (filterStatus !== "All") count++;
    if (filterTracking !== "All") count++;
    return count;
  }, [fromDate, toDate, filterCategory, filterBrand, filterStatus, filterTracking]);

  const resetFilters = () => {
    setFromDate("");
    setToDate("");
    setSearchTerm("");
    setFilterCategory("All");
    setFilterBrand("All");
    setFilterStatus("All");
    setFilterTracking("All");
  };

  const filteredProducts = useMemo(() => {
    let result = products;
    if (fromDate) {
      const from = new Date(fromDate).getTime();
      result = result.filter((p: any) => {
        const d = new Date(p.created_at || p.date).getTime();
        return !isNaN(d) && d >= from;
      });
    }
    if (toDate) {
      const to = new Date(toDate).getTime() + 86400000;
      result = result.filter((p: any) => {
        const d = new Date(p.created_at || p.date).getTime();
        return !isNaN(d) && d <= to;
      });
    }

    if (filterCategory !== "All") {
      result = result.filter((p: any) => {
        const cat = p.category_infos?.name || p.additional_infos?.category || p.datas?.category || p.category;
        return cat === filterCategory;
      });
    }

    if (filterBrand !== "All") {
      result = result.filter((p: any) => {
        const b = p.brand || p.additional_infos?.brand || p.datas?.brand;
        return b === filterBrand;
      });
    }

    if (filterStatus !== "All") {
      result = result.filter((p: any) => {
        if (filterStatus === "Active") return p.is_active !== false;
        if (filterStatus === "Inactive") return p.is_active === false;
        return true;
      });
    }

    if (filterTracking !== "All") {
      result = result.filter((p: any) => {
        const isUntracked = p.have_tracking === false || p.track_stock === false || p.is_stock_tracked === false || p.type === "service";
        if (filterTracking === "Tracking") return !isUntracked;
        if (filterTracking === "Non-Tracking") return isUntracked;
        return true;
      });
    }

    if (debouncedSearch) {
      const lowerSearch = debouncedSearch.toLowerCase();
      result = result.filter((p: any) => {
        const name = p.name?.toLowerCase() || "";
        const sku = p.sku?.toLowerCase() || p.ui_id?.toLowerCase() || "";
        const category = (p.category_infos?.name || p.additional_infos?.category || p.datas?.category || p.category || "")?.toLowerCase() || "";
        const brand = (p.brand || p.additional_infos?.brand || p.datas?.brand || "")?.toLowerCase() || "";
        const barcode = p.barcode?.toLowerCase() || "";

        return (
          name.includes(lowerSearch) ||
          sku.includes(lowerSearch) ||
          category.includes(lowerSearch) ||
          brand.includes(lowerSearch) ||
          barcode.includes(lowerSearch)
        );
      });
    }

    if (activeKpi === "Inactive Products") {
      result = result.filter((p: any) => p.is_active === false && (p.have_tracking !== false && p.track_stock !== false && p.is_stock_tracked !== false && p.type !== "service"));
    } else if (activeKpi === "Stock Not Tracking") {
      result = result.filter((p: any) => p.have_tracking === false || p.track_stock === false || p.is_stock_tracked === false || p.type === "service");
    }

    return result;
  }, [products, debouncedSearch, fromDate, toDate, filterCategory, filterBrand, filterStatus, filterTracking, activeKpi]);

  if (loading && products.length === 0 && !searchTerm && !debouncedSearch) {
    return (
      <div className="flex-1 p-6">
        <SkeletonLoader variant="list" rows={8} showStats={true} />
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 font-sans w-full overflow-hidden relative">

      {/* Metric bar */}
      {!isCleanMode && (
        <div className="flex gap-3 overflow-x-auto pb-1 scrollbar-none">
          <StatCard
            icon={Package}
            label="All Products"
            value={summaryStats.total.toString()}
            subValue="total records"
            iconBg="bg-blue-50"
            iconColor="text-blue-600"
            onClick={() => setActiveKpi("All Products")}
            className={activeKpi === "All Products" ? "ring-2 ring-blue-400 border-transparent shadow-sm" : ""}
          />
          <StatCard
            icon={Package}
            label="Inactive Products"
            value={summaryStats.inactive.toString()}
            subValue="disabled / 90d out-of-stock"
            iconBg="bg-slate-100"
            iconColor="text-slate-600"
            onClick={() => setActiveKpi(prev => prev === "Inactive Products" ? "All Products" : "Inactive Products")}
            className={activeKpi === "Inactive Products" ? "ring-2 ring-slate-400 border-transparent shadow-sm" : ""}
          />
          <StatCard
            icon={AlertCircle}
            label="Stock Not Tracking"
            value={summaryStats.nonTracking.toString()}
            subValue="untracked items"
            iconBg="bg-amber-50"
            iconColor="text-amber-500"
            onClick={() => setActiveKpi(prev => prev === "Stock Not Tracking" ? "All Products" : "Stock Not Tracking")}
            className={activeKpi === "Stock Not Tracking" ? "ring-2 ring-amber-400 border-transparent shadow-sm" : ""}
          />
        </div>
      )}



      {/* Toolbar */}
      <div className="mt-2 bg-white border border-slate-200/80 rounded-xl p-2.5 px-3 sm:px-3.5 flex flex-wrap items-center gap-2 shadow-xs">
        <SearchBar
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          onClear={() => setSearchTerm("")}
          placeholder="Search by name, SKU, category…"
          size="sm"
          className="w-full sm:w-72 md:w-80 shrink-0"
        />

        <Button
          type="button"
          variant="outline"
          onClick={() => setIsFilterOpen(true)}
          className={activeFiltersCount > 0 ? "border-blue-200 text-blue-600 bg-blue-50/60" : ""}
          title="Filters"
        >
          <Filter size={14} />
          Filters
          {activeFiltersCount > 0 && (
            <span className="ml-0.5 px-1.5 py-0.5 bg-blue-600 text-white rounded-full text-[10px] font-bold">
              {activeFiltersCount}
            </span>
          )}
        </Button>
        <ColumnPicker
          availableKeys={availableKeys}
          selectedKeys={selectedKeys}
          onApply={(keys) => setSelectedKeys(sortKeys(keys.filter((key) => !hiddenProductColumns.has(key))))}
          storageKey="product_table_columns"
          labelMap={columnLabels}
          className="h-8 px-3 rounded-md border border-slate-200 text-slate-650 bg-white hover:bg-slate-50 active:scale-95 transition-all text-xs font-semibold shadow-sm shrink-0 flex items-center justify-center gap-1.5"
        />
        <div className="flex-1" />

        {(!loading || products.length > 0) && (
          <PaginationCountPill
            loadedCount={products.length}
            totalCount={Math.max(products.length, totalCount || summaryStats.total || products.length)}
            filteredCount={filteredProducts.length}
            isFilteredNarrowed={filteredProducts.length !== products.length}
            itemLabel="products"
            icon={<Package size={13} className="text-slate-500 shrink-0" />}
          />
        )}
      </div>

      <RightSidebarFilter
        isOpen={isFilterOpen}
        onClose={() => setIsFilterOpen(false)}
        onApply={() => setIsFilterOpen(false)}
        onClear={resetFilters}
        title="Product Filters"
      >
        <div className="space-y-4">
          {/* Date Range */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Date Added</label>
            <div className="flex items-center gap-2">
              <div className="space-y-1 flex-1">
                <span className="text-[10px] text-slate-400 font-medium">From</span>
                <input
                  type="date"
                  value={fromDate}
                  onChange={e => setFromDate(e.target.value)}
                  className="w-full h-9 px-3 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-750 focus:outline-none focus:border-slate-300 focus:bg-white transition-colors"
                />
              </div>
              <div className="space-y-1 flex-1">
                <span className="text-[10px] text-slate-400 font-medium">To</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={e => setToDate(e.target.value)}
                  className="w-full h-9 px-3 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-750 focus:outline-none focus:border-slate-300 focus:bg-white transition-colors"
                />
              </div>
            </div>
          </div>

          {/* Product Status */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Product Status</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: "All", value: "All" },
                { label: "Active", value: "Active" },
                { label: "Inactive", value: "Inactive" }
              ].map(opt => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setFilterStatus(opt.value)}
                  className={`h-9 px-2 rounded-md text-xs font-semibold border transition-all ${filterStatus === opt.value ? "border-blue-600 bg-blue-50 text-blue-700 font-bold" : "border-slate-200 text-slate-600 bg-slate-50 hover:bg-slate-100"}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Stock Tracking */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Stock Tracking</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: "All", value: "All" },
                { label: "Tracked", value: "Tracking" },
                { label: "Untracked", value: "Non-Tracking" }
              ].map(opt => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setFilterTracking(opt.value)}
                  className={`h-9 px-2 rounded-md text-xs font-semibold border transition-all ${filterTracking === opt.value ? "border-blue-600 bg-blue-50 text-blue-700 font-bold" : "border-slate-200 text-slate-600 bg-slate-50 hover:bg-slate-100"}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Category */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Category</label>
            <ReusableSelect
              value={filterCategory}
              onValueChange={setFilterCategory}
              options={[
                { label: "All Categories", value: "All" },
                ...availableCategories.map(cat => ({ label: cat, value: cat }))
              ]}
              placeholder="All Categories"
              className="h-9 py-2 px-3 text-xs bg-slate-50 border-slate-200 rounded-lg font-semibold text-slate-750 hover:bg-white focus:bg-white shadow-none transition-colors"
            />
          </div>

          {/* Brand */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Brand</label>
            <ReusableSelect
              value={filterBrand}
              onValueChange={setFilterBrand}
              options={[
                { label: "All Brands", value: "All" },
                ...availableBrands.map(b => ({ label: b, value: b }))
              ]}
              placeholder="All Brands"
              className="h-9 py-2 px-3 text-xs bg-slate-50 border-slate-200 rounded-lg font-semibold text-slate-750 hover:bg-white focus:bg-white shadow-none transition-colors"
            />
          </div>
        </div>
      </RightSidebarFilter>

      {/* Main table card */}
      <div className="bg-white rounded-lg shadow-sm border border-slate-100 min-w-0 overflow-hidden flex flex-col flex-1 min-h-0 mt-2">

        {/* Mobile Card View */}
        <div className="md:hidden flex-1 overflow-y-auto p-2.5 space-y-2.5">
          {filteredProducts.length === 0 ? (
            <div className="py-16 text-center flex flex-col items-center gap-2">
              {searchTerm ? (
                <>
                  <Search size={18} className="text-slate-300" />
                  <p className="text-[12px] font-medium text-slate-400">
                    No results for <span className="text-slate-600">"{searchTerm}"</span>
                  </p>
                </>
              ) : (
                <>
                  <div className="w-10 h-10 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center">
                    <Package size={18} className="text-slate-300" />
                  </div>
                  <p className="text-[12px] font-medium text-slate-500">No products found</p>
                  <p className="text-[11px] text-slate-400 max-w-[180px] leading-relaxed text-center">
                    Add your first product to get started.
                  </p>
                </>
              )}
            </div>
          ) : (
            filteredProducts.map((p: any) => {
                const pDatas = p.additional_infos || p.datas || {};
                const imgRaw = p.image_url || p.image || pDatas.image_url || pDatas.image || p.images?.[0];
                const imgSrc = resolveAssetUrl(Array.isArray(imgRaw) ? imgRaw[0] : imgRaw);
                const category = p.category_infos?.name || pDatas.category || p.category;
                const sellPrice = p.pricing_infos?.sell_price ?? pDatas.sell_price ?? p.sell_price;
                const buyPrice = p.pricing_infos?.buy_price ?? pDatas.buy_price ?? p.buy_price;
                const stockQty = calculateProductStock(p);
                const oosInfo = getOutOfStockInactivationInfo(p, stockQty <= 0);
                const isUntracked = p.have_tracking === false || p.track_stock === false || p.is_stock_tracked === false || p.type === "service";
                const variantsCount = Array.isArray(p.variant_infos || p.variants) ? (p.variant_infos || p.variants).filter((v: any) => v && v.id !== null).length : 0;
                const isSelected = selectedProducts.has(p.id);

                return (
                  <div
                    key={`mob-prod-${p.id}`}
                    onClick={() => navigate(`/product/${p.id}`)}
                    className={`rounded-xl border p-3 transition-all active:scale-[0.99] cursor-pointer ${
                      isSelected ? "border-blue-400 bg-blue-50/30" : "border-slate-200 bg-white shadow-xs"
                    }`}
                  >
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelectProduct(p.id)}
                      onClick={(e) => e.stopPropagation()}
                      className="mt-1 rounded border-slate-300 text-blue-600 focus:ring-blue-500/20 w-4 h-4 shrink-0"
                    />
                    <div className="w-11 h-11 rounded-lg bg-slate-100 border border-slate-200/70 flex items-center justify-center overflow-hidden shrink-0">
                      {typeof imgSrc === "string" && imgSrc ? (
                        <img src={imgSrc} alt={p.name} className="w-full h-full object-cover" />
                      ) : (
                        <Package size={18} className="text-slate-400" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[13px] font-bold text-slate-900 leading-snug line-clamp-2">{p.name || "Unnamed Product"}</p>
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span
                            title={p.is_active === false ? (oosInfo.tooltipText ?? undefined) : undefined}
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              p.is_active === false
                                ? oosInfo.isAutoInactivated
                                  ? "bg-rose-50 text-rose-700 border-rose-200"
                                  : "bg-slate-100 text-slate-600 border-slate-200"
                                : "bg-emerald-50 text-emerald-700 border-emerald-200"
                            }`}
                          >
                            {p.is_active === false
                              ? oosInfo.isAutoInactivated
                                ? "Auto-Inactive (90d Out of Stock)"
                                : "Inactive"
                              : "Active"}
                          </span>
                          {p.is_active !== false && oosInfo.isTracked && stockQty <= 0 && oosInfo.shortBadgeLabel && (
                            <span
                              title={oosInfo.tooltipText ?? undefined}
                              className={`px-1.5 py-0.5 rounded text-[9px] font-semibold border leading-none ${getOutOfStockBadgeClass(oosInfo)}`}
                            >
                              {oosInfo.shortBadgeLabel}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px] text-slate-500">
                        {(p.ui_id || p.sku) && (
                          <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded text-[10px] text-slate-600">
                            {p.sku || p.ui_id}
                          </span>
                        )}
                        {category && (
                          <span className="bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded text-[10px] font-semibold">
                            {category}
                          </span>
                        )}
                        {variantsCount > 0 && (
                          <span className="bg-indigo-50 text-indigo-700 px-1.5 py-0.5 rounded text-[10px] font-semibold">
                            {variantsCount} variants
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="mt-2.5 pt-2 border-t border-slate-100 grid grid-cols-3 gap-2 text-[11px]">
                    <div>
                      <span className="text-[9px] font-bold uppercase text-slate-400 block">Sell Price</span>
                      <span className="font-bold text-slate-900 tabular-nums">
                        {sellPrice != null ? `₹${Number(sellPrice).toLocaleString("en-IN")}` : "—"}
                      </span>
                    </div>
                    <div>
                      <span className="text-[9px] font-bold uppercase text-slate-400 block">Buy Price</span>
                      <span className="font-semibold text-slate-600 tabular-nums">
                        {buyPrice != null ? `₹${Number(buyPrice).toLocaleString("en-IN")}` : "—"}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-[9px] font-bold uppercase text-slate-400 block">Stock</span>
                      <span className={`font-bold tabular-nums ${
                        isUntracked ? "text-slate-400" : stockQty <= 0 ? "text-rose-600" : "text-emerald-700"
                      }`}>
                        {isUntracked ? "Untracked" : stockQty}
                      </span>
                    </div>
                  </div>

                  <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => navigate(`/product/${p.id}`)}
                      className="h-8 px-2.5 rounded-lg bg-emerald-50 text-emerald-700 text-[11px] font-semibold flex items-center gap-1"
                    >
                      <Eye size={13} /> View
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/product/${p.id}/edit`)}
                      className="h-8 px-2.5 rounded-lg bg-amber-50 text-amber-700 text-[11px] font-semibold flex items-center gap-1"
                    >
                      <Pencil size={13} /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/stock-adjustment`, { state: { product: p } })}
                      className="h-8 px-2.5 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-semibold flex items-center gap-1"
                    >
                      <RefreshCw size={12} /> Stock
                    </button>
                    <button
                      type="button"
                      onClick={() => { setProductToDelete(p); setIsDeleteDialogOpen(true); }}
                      className="h-8 w-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center"
                      title="Delete"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
          <div ref={isMobile ? lastElementRef : null} className="h-4 w-full" />
        </div>

      {/* Table */}
      <div className="hidden md:block overflow-x-auto overflow-y-auto flex-1">
          <table className="w-full text-left border-collapse whitespace-nowrap text-sm">

            {/* Sticky header */}
            <thead className="sticky top-0 z-20 bg-white shadow-[0_1px_0_0_#e2e8f0]">
              <tr>
                <th className="px-4 py-3 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={filteredProducts.length > 0 && filteredProducts.every(p => selectedProducts.has(p.id))}
                    onChange={() => {
                      const allSelected = filteredProducts.length > 0 && filteredProducts.every(p => selectedProducts.has(p.id));
                      if (allSelected) {
                        setSelectedProducts(new Set());
                      } else {
                        setSelectedProducts(new Set(filteredProducts.map(p => p.id)));
                      }
                    }}
                    className="rounded border-slate-350 text-blue-600 focus:ring-blue-500/20 cursor-pointer"
                  />
                </th>
                <th className="px-4 py-3 w-10" />
                <th className="px-4 py-3 w-40 text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                  Product ID
                </th>
                <th className="px-4 py-3 min-w-[260px] text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                  Product
                </th>
                <th className="px-4 py-3 text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                  SKU
                </th>
                {sortedSelectedKeys.map((key) => {
                  if (
                    key === "category" &&
                    sortedSelectedKeys.includes("supplier")
                  ) {
                    return (
                      <th
                        key="cat_sup"
                        className="px-4 py-3 text-[10px] font-semibold text-slate-500 uppercase tracking-wider"
                      >
                        Category
                      </th>
                    );
                  }
                  if (
                    key === "supplier" &&
                    sortedSelectedKeys.includes("category")
                  )
                    return null;
                  return (
                    <th
                      key={key}
                      className="px-4 py-3 text-[10px] font-semibold text-slate-500 uppercase tracking-wider"
                    >
                      {getColumnLabel(key)}
                    </th>
                  );
                })}
                <th className="px-4 py-3 w-24 text-right text-[10px] font-semibold text-slate-500 uppercase tracking-wider sticky right-0 bg-white shadow-[-8px_0_12px_-4px_rgba(0,0,0,0.08)]">
                  Actions
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-200 bg-white">
              {filteredProducts.length === 0 ? (
                <tr>
                  <td
                    colSpan={selectedKeys.length + 5}
                    className="py-20 text-center"
                  >
                    <div className="flex flex-col items-center gap-2">
                      {searchTerm ? (
                        <>
                          <Search size={18} className="text-slate-300" />
                          <p className="text-[12px] font-medium text-slate-400">
                            No results for{" "}
                            <span className="text-slate-600">
                              "{searchTerm}"
                            </span>
                          </p>
                        </>
                      ) : (
                        <>
                          <div className="w-10 h-10 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center">
                            <Package size={18} className="text-slate-300" />
                          </div>
                          <p className="text-[12px] font-medium text-slate-500">
                            No products found
                          </p>
                          <p className="text-[11px] text-slate-400 max-w-[180px] leading-relaxed text-center">
                            Add your first product to get started.
                          </p>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredProducts.map((p) => (
                  <ProductRow
                    key={p.id}
                    p={p}
                    isSelected={selectedProducts.has(p.id)}
                    onSelect={(prod) => toggleSelectProduct(prod.id)}
                    isExpanded={expandedRows.has(p.id)}
                    toggleExpand={toggleExpand}
                    selectedKeys={sortedSelectedKeys}
                    onDelete={(prod) => {
                      setProductToDelete(prod);
                      setIsDeleteDialogOpen(true);
                    }}
                  />
                ))
              )}
            </tbody>
          </table>
          <div ref={!isMobile ? lastElementRef : null} className="h-4 w-full" />
          {loadingMore && (
            <div className="py-3 text-center text-xs text-slate-500 font-medium">
              Loading more products...
            </div>
          )}
        </div>

        {/* Footer */}
        {!loading && products.length > 0 && (
          <PaginationFooter
            loadedCount={products.length}
            totalCount={Math.max(products.length, totalCount || summaryStats.total || products.length)}
            filteredCount={filteredProducts.length}
            isFilteredNarrowed={filteredProducts.length !== products.length}
            itemLabel="products"
            hasMore={hasMore}
            loadingMore={loadingMore}
            onLoadMore={loadMore}
            extraLeft={
              expandedRows.size > 0 ? (
                <span className="text-[11px] text-slate-400 font-medium">
                  · {expandedRows.size} expanded
                </span>
              ) : null
            }
          />
        )}
      </div>

      <ConfirmDialog
        isOpen={isDeleteDialogOpen}
        onClose={() => setIsDeleteDialogOpen(false)}
        onConfirm={handleDelete}
        title="Remove product"
        description="This action cannot be undone. This will permanently remove the product and all associated data."
        confirmText="Remove product"
        type="danger"
      />

      <ConfirmDialog
        isOpen={isBulkDeleteDialogOpen}
        onClose={() => setIsBulkDeleteDialogOpen(false)}
        onConfirm={handleBulkDeleteConfirm}
        title="Delete Selected Products"
        description={`Are you sure you want to delete all ${selectedProducts.size} selected products? Products with active stock (> 0) will be skipped and protected. This action cannot be undone.`}
        confirmText={`Delete ${selectedProducts.size} Products`}
        type="danger"
      />

      {/* ── Excel Import Modal ── */}
      <ExcelImportModal
        open={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        onSuccess={() => {
          setIsImportOpen(false);
          setRefreshKey((prev: number) => prev + 1);
        }}
        entityType="product"
      />

      {/* ── Backend Product Export Modal ── */}
      <ProductExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        totalProductsCount={summaryStats.total || filteredProducts.length}
        visibleProductsCount={filteredProducts.length}
        visibleProductIds={filteredProducts.map((p) => String(p.id))}
        activeFilters={{
          search: debouncedSearch,
          category: filterCategory,
          brand: filterBrand,
          status: filterStatus,
          tracking: filterTracking,
          fromDate,
          toDate,
        }}
        availableCategories={availableCategories}
      />
    </div>
  );
};

export default ProductInfos;
