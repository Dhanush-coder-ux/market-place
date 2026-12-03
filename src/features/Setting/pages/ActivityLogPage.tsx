import { useEffect, useState, useMemo } from "react";
import { useApi } from "@/context/ApiContext";
import { ENDPOINTS, SHOP_ID } from "@/services/endpoints";
import { utilityApi } from "@/services/api/utility";
import { supplierCustomFieldsApi } from "@/services/api/supplierCustomFields";
import { customerCustomFieldsApi } from "@/services/api/customer";
import { inventoryCustomFieldsApi } from "@/services/api/inventory";
import { purchaseCustomFieldsApi } from "@/services/api/purchaseCustomFields";
import { format } from "date-fns";
import "./ActivityLog.css";

// SVG Icons
const ArrIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
    <line x1="5" y1="12" x2="19" y2="12" />
    <polyline points="12 5 19 12 12 19" />
  </svg>
);
const ChevD = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
    <polyline points="6 9 12 15 18 9" />
  </svg>
);
const IconDiff = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 3v18" />
    <path d="M5 8l7-5 7 5" />
    <path d="M5 16l7 5 7-5" />
  </svg>
);
const IconInfo = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <circle cx="12" cy="12" r="9" />
    <line x1="12" y1="11" x2="12" y2="16" />
    <line x1="12" y1="8" x2="12.01" y2="8" />
  </svg>
);
const IconCart = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="9" cy="21" r="1" />
    <circle cx="20" cy="21" r="1" />
    <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
  </svg>
);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function parseToLocalDate(dateVal: any): Date | null {
  if (!dateVal) return null;
  if (dateVal instanceof Date) return dateVal;
  let str = String(dateVal).trim();
  if (!str) return null;

  if (str.includes("T") || str.includes(" ")) {
    if (!str.endsWith("Z") && !/[+-]\d{2}(:\d{2})?$/.test(str)) {
      str = str.replace(" ", "T") + "Z";
    }
  }

  const d = new Date(str);
  return isNaN(d.getTime()) ? null : d;
}

function initials(n: string = "System") {
  return n.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
}
function avatarColor(n: string = "System") {
  const c = ["#5B63D3", "#1D9E75", "#D85A30", "#C0506B", "#B9821C"];
  let s = 0;
  for (const ch of n) s += ch.charCodeAt(0);
  return c[s % c.length];
}

function getUserRole(e: LogEntry): string {
  const user = (e.user_name || "").trim();
  if (!user || user.toLowerCase() === "system") {
    return "Automated";
  }
  const rawRole = (e.user_role || (e as any).userRole || e.meta?.role || "").trim();
  if (rawRole && rawRole.toLowerCase() !== "user") {
    return rawRole.charAt(0).toUpperCase() + rawRole.slice(1);
  }
  return "Owner";
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuidLike = (s: unknown): boolean => typeof s === "string" && UUID_RE.test(s.trim());

/**
 * The API sometimes serializes `changes[].before` / `.after` as Python
 * repr strings rather than JSON, e.g.:
 *   "None"
 *   "{'transport_charge': 0.0, 'other_charge': 0.0}"
 *   "[{'method': <PurchasePaymentMethods.CASH: 'CASH'>, 'amount': 4000.0}]"
 * This parses those into real JS values wherever possible, falling back
 * to the original string when it can't be safely parsed.
 */
function pyLiteralParse(raw: unknown): unknown {
  if (typeof raw !== "string") return raw;
  const trimmed = raw.trim();

  if (trimmed === "" || trimmed === "None" || trimmed === "null") return null;
  if (trimmed === "True" || trimmed === "true") return true;
  if (trimmed === "False" || trimmed === "false") return false;

  // Not an object/array literal — treat as a plain scalar string/number.
  if (!(trimmed.startsWith("{") || trimmed.startsWith("["))) {
    if (trimmed !== "" && !isNaN(Number(trimmed))) return Number(trimmed);
    return raw;
  }

  let s = trimmed;
  // Collapse Python enum reprs like <PurchasePaymentMethods.CASH: 'CASH'> -> "CASH"
  s = s.replace(/<[^:<>]+:\s*'([^']*)'>/g, '"$1"');
  s = s.replace(/<[^:<>]+:\s*"([^"]*)">/g, '"$1"');
  // Python literals -> JSON literals
  s = s.replace(/\bNone\b/g, "null").replace(/\bTrue\b/g, "true").replace(/\bFalse\b/g, "false");

  // Try as-is first (covers cases already valid JSON despite outer quoting).
  try {
    return JSON.parse(s);
  } catch (_) {
    /* fall through */
  }

  // Fallback: naive single -> double quote swap. Not bulletproof for
  // strings containing nested quotes, but handles the common case.
  try {
    return JSON.parse(s.replace(/'/g, '"'));
  } catch (_) {
    return raw;
  }
}


function isValEqual(v1: any, v2: any): boolean {
  const isEmptyVal = (v: any) =>
    v === null ||
    v === undefined ||
    v === "" ||
    v === "None" ||
    v === "null" ||
    v === "none" ||
    v === "— not set —" ||
    (typeof v === "object" && v !== null && Object.keys(v).length === 0);

  if (isEmptyVal(v1) && isEmptyVal(v2)) return true;
  if (v1 === v2) return true;
  if (v1 == null || v2 == null) return false;

  if (typeof v1 === "boolean" || typeof v2 === "boolean") {
    return Boolean(v1) === Boolean(v2);
  }

  const n1 = Number(v1);
  const n2 = Number(v2);
  if (!isNaN(n1) && !isNaN(n2) && typeof v1 !== "object" && typeof v2 !== "object" && String(v1).trim() !== "" && String(v2).trim() !== "") {
    return Math.abs(n1 - n2) < 0.0001;
  }

  if (typeof v1 === "string" && typeof v2 === "string") {
    return v1.trim().toLowerCase() === v2.trim().toLowerCase();
  }

  if (typeof v1 === "object" && typeof v2 === "object") {
    if (Array.isArray(v1) && Array.isArray(v2)) {
      if (v1.length !== v2.length) return false;
      return v1.every((item, idx) => isValEqual(item, v2[idx]));
    }
    const k1 = Object.keys(v1).filter(k => !isEmptyVal(v1[k]));
    const k2 = Object.keys(v2).filter(k => !isEmptyVal(v2[k]));
    if (k1.length !== k2.length) return false;
    for (const k of k1) {
      if (!isValEqual(v1[k], v2[k])) return false;
    }
    return true;
  }

  return String(v1).trim().toLowerCase() === String(v2).trim().toLowerCase();
}

function getActuallyChangedFields(changes?: { field: string; before: unknown; after: unknown }[]) {
  if (!changes || !Array.isArray(changes)) return [];

  const results: { field: string; before: unknown; after: unknown }[] = [];
  const otherFields = new Set(changes.map(c => (c?.field || "").toLowerCase().replace(/_/g, " ")));

  for (const c of changes) {
    if (!c || !c.field) continue;
    const fieldLower = c.field.toLowerCase().trim();
    if (["id", "shop_id", "user_id", "cur_user_id", "updated_at", "created_at"].includes(fieldLower)) {
      continue;
    }

    const b = pyLiteralParse(c.before);
    const a = pyLiteralParse(c.after);

    // If field is contact_infos, unpack email and mobile_number
    if (fieldLower === "contact_infos" || fieldLower === "contact infos") {
      const bObj = (typeof b === "object" && b !== null) ? (b as Record<string, any>) : {};
      const aObj = (typeof a === "object" && a !== null) ? (a as Record<string, any>) : {};
      if (!isValEqual(bObj.email, aObj.email)) {
        results.push({
          field: "email",
          before: bObj.email !== undefined && bObj.email !== null ? bObj.email : null,
          after: aObj.email !== undefined && aObj.email !== null ? aObj.email : null,
        });
      }
      if (!isValEqual(bObj.mobile_number, aObj.mobile_number)) {
        results.push({
          field: "mobile number",
          before: bObj.mobile_number !== undefined && bObj.mobile_number !== null ? bObj.mobile_number : null,
          after: aObj.mobile_number !== undefined && aObj.mobile_number !== null ? aObj.mobile_number : null,
        });
      }
      continue;
    }

    // If field is credit_infos, unpack credit limit, terms, notes
    if (fieldLower === "credit_infos" || fieldLower === "credit infos") {
      const bObj = (typeof b === "object" && b !== null) ? (b as Record<string, any>) : {};
      const aObj = (typeof a === "object" && a !== null) ? (a as Record<string, any>) : {};
      if (!isValEqual(bObj.limit, aObj.limit)) {
        results.push({
          field: "credit limit",
          before: bObj.limit !== undefined && bObj.limit !== null ? bObj.limit : null,
          after: aObj.limit !== undefined && aObj.limit !== null ? aObj.limit : null,
        });
      }
      if (!isValEqual(bObj.terms, aObj.terms)) {
        results.push({
          field: "credit terms",
          before: bObj.terms !== undefined && bObj.terms !== null ? bObj.terms : null,
          after: aObj.terms !== undefined && aObj.terms !== null ? aObj.terms : null,
        });
      }
      if (!isValEqual(bObj.notes, aObj.notes)) {
        results.push({
          field: "credit notes",
          before: bObj.notes !== undefined && bObj.notes !== null ? bObj.notes : null,
          after: aObj.notes !== undefined && aObj.notes !== null ? aObj.notes : null,
        });
      }
      continue;
    }

    // If field is custom_fields or additional_infos, unpack nested object entries into separate fields
    if (fieldLower === "custom_fields" || fieldLower === "custom fields" || fieldLower === "additional_infos" || fieldLower === "additional infos") {
      const bObj = (typeof b === "object" && b !== null) ? (b as Record<string, any>) : {};
      const aObj = (typeof a === "object" && a !== null) ? (a as Record<string, any>) : {};
      const skipSubKeys = new Set(["mrp", "discount_percent", "offer_valid_until", "buy_price", "sell_price", "online_sell_price", "reorder_point", "online_reorder_point", "storage_location", "return_policy", "variant_types"]);
      const allSubKeys = Array.from(new Set([...Object.keys(bObj), ...Object.keys(aObj)]));
      for (const subK of allSubKeys) {
        const subKClean = subK.toLowerCase().replace(/_/g, " ");
        if (skipSubKeys.has(subK.toLowerCase()) || otherFields.has(subKClean)) {
          continue;
        }
        if (!isValEqual(bObj[subK], aObj[subK])) {
          results.push({
            field: subK,
            before: bObj[subK] !== undefined ? bObj[subK] : null,
            after: aObj[subK] !== undefined ? aObj[subK] : null
          });
        }
      }
      continue;
    }

    if (isValEqual(b, a)) {
      continue;
    }

    results.push(c);
  }

  return results;
}

function formatFieldName(rawField: string, customFieldMap: Record<string, string> = {}): string {
  if (!rawField) return "";
  const rawClean = rawField.trim().toLowerCase();
  if (customFieldMap[rawClean]) return customFieldMap[rawClean];
  let f = rawField.replace(/_/g, " ").trim();
  const lower = f.toLowerCase();
  if (customFieldMap[lower]) return customFieldMap[lower];
  if (lower === "unit id" || lower === "unit_id") return "unit";
  if (lower === "category id" || lower === "category_id") return "category";
  if (lower === "credit limit" || lower === "credit_limit") return "Credit Limit";
  if (lower === "mobile number" || lower === "mobile_number") return "Mobile Number";
  if (lower === "email") return "Email";
  if (lower.endsWith(" id")) {
    f = f.slice(0, -3).trim();
  }
  return f;
}

function resolveDisplayValue(
  field: string,
  val: unknown,
  unitMap: Record<string, string>,
  categoryMap: Record<string, string>,
  customFieldMap: Record<string, string> = {}
): unknown {
  if (val === null || val === undefined || val === "" || val === "None" || val === "null") return val;
  const str = String(val).trim();
  const fLower = formatFieldName(field, customFieldMap).toLowerCase();

  if (fLower === "credit limit" || fLower.includes("credit limit")) {
    const rawDigits = str.replace(/[^0-9.]/g, "");
    const num = Number(rawDigits);
    if (!isNaN(num) && rawDigits !== "") {
      return `₹${num.toLocaleString('en-IN')}`;
    }
  }

  if (fLower.includes("unit") && unitMap[str]) {
    return unitMap[str];
  }
  if (fLower.includes("category") && categoryMap[str]) {
    return categoryMap[str];
  }
  if (unitMap[str]) return unitMap[str];
  if (categoryMap[str]) return categoryMap[str];
  if (customFieldMap[str.toLowerCase()]) return customFieldMap[str.toLowerCase()];

  // If value is a 36-char raw UUID
  const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);
  if (isUUID) {
    if (fLower.includes("unit")) return "Unit";
    if (fLower.includes("category")) return "Category";
    if (customFieldMap[str.toLowerCase()]) return customFieldMap[str.toLowerCase()];
    return str.substring(0, 8) + "…";
  }

  return val;
}

function cleanHumanDescription(rawDesc?: string, actualChanges?: { field: string }[], customFieldMap: Record<string, string> = {}): string {
  if (!rawDesc) return "";
  if (actualChanges && actualChanges.length > 0) {
    const fields = Array.from(new Set(actualChanges.map(c => formatFieldName(c.field, customFieldMap))));
    return `Updated ${fields.join(", ")}`;
  }
  let desc = rawDesc
    .replace(/\bunit_id\b/gi, "unit")
    .replace(/\bunit id\b/gi, "unit")
    .replace(/\bcategory_id\b/gi, "category")
    .replace(/\bcategory id\b/gi, "category")
    .replace(/\b(\w+)_id\b/gi, "$1")
    .replace(/\b(\w+) id\b/gi, "$1");
  for (const [key, label] of Object.entries(customFieldMap)) {
    if (key.length >= 10 && label) {
      desc = desc.split(key).join(label);
    }
  }
  return desc;
}

interface LogEntry {
  id: string;
  ui_id?: string | number;
  user_name?: string;
  user_email?: string;
  user_role?: string;
  service?: string;
  action: string;
  entity_type?: string;
  entity_id?: string;
  entity_name?: string;
  created_at?: string;
  description?: string;
  changes?: { field: string; before: unknown; after: unknown }[];
  lines?: { name: string; qty: string; value: string }[];
  amount?: string;
  meta?: {
    ip?: string;
    device?: string;
    reason?: string;
    customer?: string;
    payment?: string;
    ui_id?: string | number;
    role?: string;
  };
  category?: string;
}

/** Resolves the record's human-facing identifier.
 *  Priority: ui_id -> entity_name -> entity_id/id (flagged as technical). */
function getDisplayName(e: LogEntry): { value: string; technical: boolean } {
  if (e.ui_id && !isUuidLike(String(e.ui_id))) {
    return { value: String(e.ui_id), technical: false };
  }
  if (e.entity_name && String(e.entity_name).trim() && !isUuidLike(e.entity_name)) {
    return { value: e.entity_name.trim(), technical: false };
  }
  const raw = e.entity_id || e.id;
  return { value: raw, technical: true };
}

const StructuredValueViewer = ({ data, level = 0, customFieldMap = {} }: { data: any; level?: number; customFieldMap?: Record<string, string> }) => {
  if (data === null || data === undefined || data === "null" || data === "None") return <span className="text-slate-400 italic font-medium">—</span>;
  if (typeof data === "boolean" || data === "true" || data === "false" || data === "True" || data === "False") {
    const isTrue = data === true || data === "true" || data === "True";
    return <span className={`px-1.5 py-0.5 rounded ${isTrue ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'} text-[10px] font-bold uppercase`}>{isTrue ? "Yes" : "No"}</span>;
  }
  if (typeof data === "number") return <span className="text-slate-800 font-bold">{data.toLocaleString()}</span>;
  if (typeof data === "string") {
    const strLower = data.toLowerCase().trim();
    if (strLower === "true" || strLower === "yes") return <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[10px] font-bold uppercase">Yes</span>;
    if (strLower === "false" || strLower === "no") return <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-bold uppercase">No</span>;
    return <span className="text-slate-700 font-medium break-words w-full inline-block">{data}</span>;
  }

  if (Array.isArray(data)) {
    if (data.length === 0) return <span className="text-slate-400 italic">Empty</span>;
    return (
      <div className="flex flex-col gap-2 w-full mt-1">
        {data.map((val, idx) => (
          <div key={idx} className="bg-white border border-slate-200 rounded-md p-2.5 shadow-sm w-full overflow-hidden">
            <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider mb-2 pb-1 border-b border-slate-100">
              Item {idx + 1}
            </div>
            <StructuredValueViewer data={val} level={level + 1} customFieldMap={customFieldMap} />
          </div>
        ))}
      </div>
    );
  }

  if (typeof data === "object") {
    const keys = Object.keys(data);
    if (keys.length === 0) return <span className="text-slate-400 italic">Empty</span>;
    return (
      <div className="grid grid-cols-1 2xl:grid-cols-2 gap-x-4 gap-y-2.5 w-full">
        {keys.map((key) => {
          const displayLabel = customFieldMap[key.toLowerCase()] || customFieldMap[key.trim().toLowerCase()] || key.replace(/_/g, ' ');
          return (
            <div key={key} className="flex flex-col w-full overflow-hidden">
              <span className="font-semibold text-slate-400 text-[9px] uppercase tracking-wide truncate mb-0.5" title={displayLabel}>
                {displayLabel}
              </span>
              <div className="text-[12px] text-slate-800 break-words w-full leading-snug">
                <StructuredValueViewer data={(data as any)[key]} level={level + 1} customFieldMap={customFieldMap} />
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return <span className="break-words">{String(data)}</span>;
};

const ChangeValueRenderer = ({ val, isDeleted, customFieldMap = {} }: { val: unknown, isDeleted?: boolean, customFieldMap?: Record<string, string> }) => {
  if (typeof val === 'object' && val !== null) {
    return (
      <div className={`custom-scrollbar p-2.5 rounded-xl border max-h-[260px] overflow-y-auto overflow-x-hidden w-full ${isDeleted ? 'bg-rose-50/50 border-rose-100 opacity-90' : 'bg-slate-50/70 border-slate-200'}`}>
        <StructuredValueViewer data={val} customFieldMap={customFieldMap} />
      </div>
    );
  }

  // Primitives - apply formatting
  if (val === null || val === undefined || val === "null" || val === "None" || val === "") {
    return <span className="opacity-60 italic font-medium">—</span>;
  }
  if (typeof val === "boolean" || val === "true" || val === "false" || val === "True" || val === "False") {
    const isTrue = val === true || val === "true" || val === "True";
    return <span className={`px-1.5 py-0.5 rounded ${isTrue ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'} text-[10px] font-bold uppercase`}>{isTrue ? "Yes" : "No"}</span>;
  }
  if (typeof val === "number") {
    return <span className="font-bold">{val.toLocaleString()}</span>;
  }

  return <>{String(val)}</>;
};

export const ActivityLogPage = () => {
  const { getData } = useApi();
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterAction, setFilterAction] = useState<string>("all");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [openSet, setOpenSet] = useState<Set<string>>(new Set());
  const [unitMap, setUnitMap] = useState<Record<string, string>>({});
  const [categoryMap, setCategoryMap] = useState<Record<string, string>>({});
  const [customFieldMap, setCustomFieldMap] = useState<Record<string, string>>({});

  useEffect(() => {
    let mounted = true;
    const fetchLookups = async () => {
      try {
        const [catRes, unitRes, supCfRes, custCfRes, invCfRes, purCfRes] = await Promise.allSettled([
          utilityApi.getShopCategories(SHOP_ID, { limit: "100", offset: "1" }),
          utilityApi.getShopUnits(SHOP_ID, { limit: "100", offset: "1" }),
          supplierCustomFieldsApi.getAllFields(SHOP_ID),
          customerCustomFieldsApi.getAllFields(SHOP_ID),
          inventoryCustomFieldsApi.getAllFields(SHOP_ID),
          purchaseCustomFieldsApi.getAllFields(SHOP_ID),
        ]);
        if (!mounted) return;
        const uMap: Record<string, string> = {};
        if (unitRes.status === "fulfilled" && unitRes.value?.data) {
          const raw = unitRes.value.data;
          const rawUnits = Array.isArray(raw) ? raw : (raw as any)?.datas ?? (raw as any)?.items ?? [];
          for (const u of rawUnits) {
            const id = String(u.id ?? u.datas?.id ?? "");
            const name = String(u.name ?? u.datas?.name ?? u.value ?? "").trim();
            const short = u.short_name ?? u.datas?.short_name;
            if (id) {
              uMap[id] = name && short && name.toLowerCase() !== short.toLowerCase() ? `${name} (${short})` : (name || short || id);
            }
          }
        }
        setUnitMap(uMap);

        const cMap: Record<string, string> = {};
        if (catRes.status === "fulfilled" && catRes.value?.data) {
          const raw = catRes.value.data;
          const rawCats = Array.isArray(raw) ? raw : (raw as any)?.datas ?? (raw as any)?.items ?? [];
          for (const c of rawCats) {
            const id = String(c.id ?? c.datas?.id ?? "");
            const name = String(c.name ?? c.datas?.name ?? c.value ?? "").trim();
            if (id) {
              cMap[id] = name || id;
            }
          }
        }
        setCategoryMap(cMap);

        const cfMap: Record<string, string> = {};
        const registerFields = (res: PromiseSettledResult<any>) => {
          if (res.status === "fulfilled" && res.value) {
            const arr = Array.isArray(res.value) ? res.value : (res.value?.data || []);
            if (Array.isArray(arr)) {
              for (const f of arr) {
                const label = f.label_name || f.field_name || f.name;
                if (!label) continue;
                if (f.id) cfMap[String(f.id).toLowerCase()] = label;
                if (f.field_name) cfMap[String(f.field_name).toLowerCase()] = label;
              }
            }
          }
        };
        registerFields(supCfRes);
        registerFields(custCfRes);
        registerFields(invCfRes);
        registerFields(purCfRes);
        setCustomFieldMap(cfMap);
      } catch (err) {
        console.error("Failed to load unit/category/custom field lookups", err);
      }
    };
    fetchLookups();
    return () => { mounted = false; };
  }, []);

  const fetchLogs = async () => {
    setLoading(true);
    try {
      const res = await getData(`${ENDPOINTS.UTILITIES}/activity-logs/${SHOP_ID}`, { limit: "200", exclude_system: "true" });
      if (res?.data && Array.isArray(res.data)) {
        const normalizedData = res.data.map((log: LogEntry, i: number) => {
          let action = (log.action || "create").toLowerCase();
          if (action === "created" || action === "create_manual") action = "create";
          if (action === "updated") action = "update";
          if (action === "deleted" || action === "bulk_deleted") action = "delete";
          if (action === "returned") action = "return";

          let parsedChanges = log.changes;
          if (typeof parsedChanges === "string") {
            try { parsedChanges = JSON.parse(parsedChanges); }
            catch (_) { parsedChanges = []; }
          }
          if (Array.isArray(parsedChanges)) {
            parsedChanges = parsedChanges.map((c: any) => ({
              ...c,
              before: c.before !== undefined ? c.before : c.old_value,
              after: c.after !== undefined ? c.after : c.new_value,
            }));
          }

          // Derive a filter-friendly category. Actions are only ever
          // create/update/delete/return — "sales" is a view-level bucket
          // for order/sales creations, not something the API sends.
          const et = (log.entity_type || "").toUpperCase();
          const svc = (log.service || "").toLowerCase();
          const looksLikeSales = et.includes("SALES") || et === "ORDER" || svc === "order" || svc === "sales-order";
          let category = action;
          if (action === "create" && looksLikeSales) category = "sales";

          return {
            ...log,
            id: log.id || `fallback-${i}`,
            action,
            changes: parsedChanges || [],
            category,
          };
        });
        setLogs(normalizedData);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleOpen = (id: string) => {
    const newSet = new Set(openSet);
    if (newSet.has(id)) newSet.delete(id);
    else newSet.add(id);
    setOpenSet(newSet);
  };

  const filteredLogs = useMemo(() => {
    let items = logs.filter((log) => {
      if (filterAction !== "all" && (log.category || log.action) !== filterAction) return false;
      if (searchTerm) {
        const q = searchTerm.toLowerCase();
        const disp = getDisplayName(log);
        const hay = (
          (log.user_name || "System") + " " +
          (log.description || "") + " " +
          (log.entity_type || "") + " " +
          disp.value + " " +
          (log.changes || []).map((c) => c.field + " " + String(c.before ?? "") + " " + String(c.after ?? "")).join(" ")
        ).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    items = items.slice().sort((a, b) => {
      const dA = a.created_at ? new Date(a.created_at).getTime() : 0;
      const dB = b.created_at ? new Date(b.created_at).getTime() : 0;
      return sortOrder === "desc" ? dB - dA : dA - dB;
    });

    return items;
  }, [logs, filterAction, searchTerm, sortOrder]);

  const stats = useMemo(() => {
    let salesCount = 0;
    let updatesCount = 0;
    let createCount = 0;
    const users = new Set<string>();

    logs.forEach(l => {
      const cat = l.category || l.action;
      if (cat === "sales") salesCount++;
      if (cat === "update") updatesCount++;
      if (cat === "create") createCount++;
      if (l.user_name && l.user_name !== "System") users.add(l.user_name);
    });

    return {
      total: logs.length,
      sales: salesCount,
      updates: updatesCount,
      creates: createCount,
      members: users.size || 1,
    };
  }, [logs]);


  return (
    <div className="activity-log-wrapper bg-[#FBFBFD] h-full overflow-y-auto w-full">
      <div className="shell">


        <div className="head">
          <div>
            <h1>Activity Log</h1>
            <div className="sub">Every change to your data — who did it, what changed, and when.</div>
          </div>
          <div className="search">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="text"
              placeholder="Search by user, product or field…"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        </div>

        <div className="stats">
          <div className="stat"><div className="v">{stats.total}</div><div className="k">Total events</div></div>
          <div className="stat"><div className="v sales">{stats.sales}</div><div className="k">Sales</div></div>
          <div className="stat"><div className="v update">{stats.updates}</div><div className="k">Updated</div></div>
          <div className="stat"><div className="v brand">{stats.members}</div><div className="k">Team members</div></div>
        </div>

        <div className="toolbar" id="filters">
          <div className={`chip ${filterAction === "all" ? "active" : ""}`} onClick={() => setFilterAction("all")}>All actions</div>
          <div className={`chip ${filterAction === "create" ? "active" : ""}`} onClick={() => setFilterAction("create")}><span className="cdot" style={{ background: "var(--create-dot)" }}></span>Create</div>
          <div className={`chip ${filterAction === "update" ? "active" : ""}`} onClick={() => setFilterAction("update")}><span className="cdot" style={{ background: "var(--update-dot)" }}></span>Update</div>
          <div className={`chip ${filterAction === "sales" ? "active" : ""}`} onClick={() => setFilterAction("sales")}><span className="cdot" style={{ background: "var(--sales-dot)" }}></span>Sales</div>
          <div className={`chip ${filterAction === "return" ? "active" : ""}`} onClick={() => setFilterAction("return")}><span className="cdot" style={{ background: "var(--return-dot)" }}></span>Return</div>
          <div className={`chip ${filterAction === "delete" ? "active" : ""}`} onClick={() => setFilterAction("delete")}><span className="cdot" style={{ background: "var(--delete-dot)" }}></span>Delete</div>
          <div className="spacer"></div>
          <div className="count">{filteredLogs.length} event{filteredLogs.length !== 1 ? "s" : ""}</div>
        </div>

        <div className="tablecard">
          <div className="thead">
            <div className={`sortable ${sortOrder}`} onClick={() => setSortOrder(s => s === "desc" ? "asc" : "desc")}>
              Date &amp; time <ChevD />
            </div>
            <div>User</div>
            <div>Action</div>
            <div>Details</div>
            <div className="r">Time</div>
            <div></div>
          </div>
          <div id="list">
            {loading ? (
              <div className="empty">Loading activity logs...</div>
            ) : filteredLogs.length === 0 ? (
              <div className="empty">No matching activity. Try a different search or filter.</div>
            ) : (
              filteredLogs.map((e, i) => {
                const open = openSet.has(e.id);
                const user = e.user_name || "System";
                const role = getUserRole(e);
                const logDate = parseToLocalDate(e.created_at);
                const dateStr = logDate ? format(logDate, "dd MMM yyyy") : "—";
                const timeStr = logDate ? format(logDate, "hh:mm a") : "—";
                const disp = getDisplayName(e);
                const entity = (e.entity_type || e.action.toUpperCase()).toString().toUpperCase();

                const hasLineItems = Array.isArray(e.lines) && e.lines.length > 0;
                const actualChanges = getActuallyChangedFields(e.changes);
                const hasRealChanges = actualChanges.length > 0;

                const txnMeta = (e.action === "sales" || e.action === "return") && hasLineItems;
                const amtClass = e.action === "return" ? "return" : "sales";

                return (
                  <div key={e.id} className={`rowwrap ${open ? 'open' : ''}`} style={{ animationDelay: `${i * 28}ms` }}>
                    <div className="row" onClick={() => toggleOpen(e.id)}>
                      <div className="c-date">
                        <div className="d">{dateStr}</div>
                        <div className="t font-mono" title={e.entity_id || e.id}>
                          #{e.entity_id ? e.entity_id.substring(0, 8) : e.id.substring(0, 8)}
                        </div>
                      </div>

                      <div className="c-user">
                        <div className="avatar" style={{ background: avatarColor(user) }}>{initials(user)}</div>
                        <div className="u">
                          <div className="un">{user}</div>
                          <div className="ur">{role}</div>
                        </div>
                      </div>

                      <div className="c-action">
                        <span className={`badge ${e.action}`}>
                          <span className="bdot"></span>{e.action.toUpperCase()}
                        </span>
                      </div>

                      <div className="c-details">
                        {e.action === "delete" ? (
                          <>
                            <div className="det-top">
                              <span className="entity-tag">{entity}</span>
                              {disp.technical ? (
                                <span className="det-rec text-slate-400 italic font-mono text-[11px]" title={disp.value}>
                                  {disp.value.substring(0, 8)}…
                                </span>
                              ) : (
                                <span className="det-rec">{disp.value}</span>
                              )}
                            </div>
                            <div className="det-plain">Record removed{e.description ? ` — ${e.description}` : ""}</div>
                          </>
                        ) : txnMeta ? (
                          <>
                            <div className="det-top">
                              <span className="entity-tag">{entity}</span>
                              <span className="det-rec">{disp.value}</span>
                              <span className={`txn-amt ${amtClass}`}>{e.amount || "—"}</span>
                            </div>
                            <div className="det-chips">
                              <span className="pchip">
                                <span className="f">Items</span>
                                <span className="v" style={{ background: "var(--panel)", color: "var(--body)", fontWeight: 500 }}>
                                  {e.lines![0].name} · {e.lines![0].qty}
                                </span>
                              </span>
                              {e.lines!.length - 1 > 0 && (
                                <span className="pchip more">+{e.lines!.length - 1} more</span>
                              )}
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="det-top">
                              <span className="entity-tag">{entity}</span>
                              {disp.technical ? (
                                <span className="det-rec text-slate-400 italic font-mono text-[11px]" title={disp.value}>
                                  {disp.value.substring(0, 8)}…
                                </span>
                              ) : (
                                <span className="det-rec">{disp.value}</span>
                              )}
                            </div>
                            <div className="det-plain">
                              {(() => {
                                if (e.action === "update") {
                                  if (actualChanges.length > 0) {
                                    const fieldNames = Array.from(new Set(actualChanges.map(c => formatFieldName(c.field, customFieldMap))));
                                    return `Updated ${fieldNames.join(", ")}`;
                                  }
                                  return cleanHumanDescription(e.description, actualChanges, customFieldMap) || (disp.value ? `Updated ${disp.value}` : "Updated");
                                }
                                return cleanHumanDescription(e.description, actualChanges, customFieldMap) || (e.action === "create" ? `Created ${disp.value}` : e.action.toUpperCase());
                              })()}
                            </div>
                          </>
                        )}
                      </div>

                      <div className="c-time">{timeStr}</div>

                      <div className="c-exp">
                        <button className="expbtn" aria-label="Toggle details">
                          <ChevD />
                        </button>
                      </div>
                    </div>

                    <div className="drawer">
                      <div className="inner">
                        <div className="drawer-pad">
                          <div className="drawer-grid">

                            {/* Left Panel */}
                            {txnMeta ? (
                              <div className="dpanel">
                                <div className="dpanel-h"><IconCart /> Line items</div>
                                <div className="ltable">
                                  <div className="lhdr">
                                    <span>Item</span><span>Qty</span><span>Amount</span>
                                  </div>
                                  {e.lines?.map((l, idx) => (
                                    <div key={idx} className="lrow">
                                      <span className="lname">{l.name}</span>
                                      <span className="lqty">{l.qty}</span>
                                      <span className="lval">{l.value}</span>
                                    </div>
                                  ))}
                                  <div className="lrow ltotal">
                                    <span className="lname">Total</span>
                                    <span className="lqty"></span>
                                    <span className={`lval ${amtClass}`}>{e.amount}</span>
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <div className="dpanel">
                                <div className="dpanel-h"><IconDiff /> What changed</div>
                                <div className="dtable">
                                  <div className="dhdr">
                                    <span>Field</span><span>Was</span><span></span><span>Changed to</span>
                                  </div>
                                  {e.action === "delete" ? (
                                    <div className="drow">
                                      <span className="dfield">Record</span>
                                      <span className="dwas">{disp.value}</span>
                                      <span className="darr"><ArrIcon /></span>
                                      <span className="dnow" style={{ background: "var(--was-bg)", color: "var(--was-tx)" }}>Deleted</span>
                                    </div>
                                  ) : hasRealChanges ? (
                                    actualChanges.map((c, idx) => {
                                      const parsedBefore = pyLiteralParse(c.before);
                                      const parsedAfter = pyLiteralParse(c.after);
                                      const displayBefore = resolveDisplayValue(c.field, parsedBefore, unitMap, categoryMap, customFieldMap);
                                      const displayAfter = resolveDisplayValue(c.field, parsedAfter, unitMap, categoryMap, customFieldMap);
                                      const isObjBefore = typeof displayBefore === 'object' && displayBefore !== null;
                                      const isObjAfter = typeof displayAfter === 'object' && displayAfter !== null;

                                      return (
                                        <div key={idx} className="drow">
                                          <span className="dfield">{formatFieldName(c.field, customFieldMap)}</span>
                                          {displayBefore === undefined || displayBefore === null || displayBefore === "" || displayBefore === "None" ? (
                                            <span className="dnew">— not set —</span>
                                          ) : (
                                            <span className={`dwas ${isObjBefore ? 'd-obj' : ''}`}>
                                              <ChangeValueRenderer val={displayBefore} isDeleted customFieldMap={customFieldMap} />
                                            </span>
                                          )}
                                          <span className="darr"><ArrIcon /></span>
                                          <span className={`dnow ${isObjAfter ? 'd-obj' : ''}`}>
                                            {displayAfter === undefined || displayAfter === null || displayAfter === "" || displayAfter === "None" ? (
                                              <span className="text-slate-400 italic">— not set —</span>
                                            ) : (
                                              <ChangeValueRenderer val={displayAfter} customFieldMap={customFieldMap} />
                                            )}
                                          </span>
                                        </div>
                                      );
                                    })
                                  ) : (
                                    <div className="empty" style={{ padding: "20px" }}>
                                      {cleanHumanDescription(e.description, actualChanges, customFieldMap) || "No field-level changes recorded."}
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}

                            {/* Right Panel: Metadata */}
                            <div className="dpanel">
                              <div className="dpanel-h"><IconInfo /> Event details</div>
                              <div className="metabox">
                                <div className="mrow">
                                  <span className="mk">Reference</span>
                                  <span className="mv" style={{ fontFamily: disp.technical ? "var(--font-mono, monospace)" : "var(--font-body)" }}>
                                    {disp.value}
                                  </span>
                                </div>
                                {!disp.technical && (e.entity_id || e.id) && (
                                  <div className="mrow">
                                    <span className="mk">Record ID</span>
                                    <span className="mv text-slate-400" style={{ fontFamily: "monospace", fontSize: 11 }}>
                                      {e.entity_id || e.id}
                                    </span>
                                  </div>
                                )}
                                <div className="mrow">
                                  <span className="mk">Performed by</span>
                                  <span className="mv" style={{ fontFamily: "var(--font-body)" }}>{user} · {role}</span>
                                </div>
                                {txnMeta && e.meta?.customer && (
                                  <div className="mrow">
                                    <span className="mk">Customer</span>
                                    <span className="mv" style={{ fontFamily: "var(--font-body)" }}>{e.meta.customer}</span>
                                  </div>
                                )}
                                {txnMeta && e.meta?.payment && (
                                  <div className="mrow">
                                    <span className="mk">Payment</span>
                                    <span className="mv" style={{ fontFamily: "var(--font-body)" }}>{e.meta.payment}</span>
                                  </div>
                                )}
                                <div className="mrow">
                                  <span className="mk">Timestamp</span>
                                  <span className="mv">{dateStr} · {timeStr}</span>
                                </div>
                                {e.description && (
                                  <div className="mrow">
                                    <span className="mk">Description</span>
                                    <span className="mv reason">{cleanHumanDescription(e.description, actualChanges, customFieldMap)}</span>
                                  </div>
                                )}
                              </div>
                            </div>

                          </div>
                        </div>
                      </div>
                    </div>

                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ActivityLogPage;