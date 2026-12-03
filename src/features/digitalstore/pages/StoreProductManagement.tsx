import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ReusableSelect, SearchBar } from "@/components/ui";
import { useMemo, useState, useEffect } from "react";
import {
  Edit2, Plus, Search, RotateCcw, Globe, ShieldCheck, Ban, RefreshCw,
  AlertCircle, Eye, EyeOff,
  CheckCircle2, XCircle, LayoutGrid, List,
  Tag, Loader2,
  MoreVertical, GripVertical, Trash2,
  ChevronLeft, ChevronRight,
} from "lucide-react";
import { inventoryApi } from "../../../services/api/inventory";
import { getShopId, SHOP_ID } from "../../../services/endpoints";
import { PaginationCountPill } from "@/components/common/PaginationFooter";
import { useToast } from "../../../context/ToastContext";
import { RightSidebarFilter } from "@/components/common/RightSidebarFilter";
import { useNavigate } from "react-router-dom";
import { DigitalStoreActionBar } from "../components/DigitalStoreActionBar";

// ─── Types ────────────────────────────────────────────────────────────────────
export interface AdditionalSection {
  id: string;
  title: string;
  content: string;
}

interface Product {
  id: string;
  name: string;
  description: string;
  price: number;
  buyPrice?: number;
  onlineSellPrice?: number;
  mrp?: number;
  discountPercent?: number;
  discountType?: "price" | "percent";
  discountAmount?: number;
  stock: number;
  category: string;
  status: "Active" | "Out of Stock" | "Draft";
  image: string;
  rating: number;
  sold: number;
  visibleOnApp: boolean;
  hasBatch: boolean;
  hasVariant: boolean;
  hasSerialNo: boolean;
  batchCount: number;
  variantCount: number;
  unit: string;
  sku: string;
  uiId: string;
  gst: string;
  isActive: boolean;
  haveTracking?: boolean;
  additionalDetails?: AdditionalSection[];
  returnPolicy?: {
    type?: string;
    title?: string;
    subtitle?: string;
    details?: string;
    allow_returns?: boolean;
    is_exchange_only?: boolean;
  };
  raw: any;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
export const round2 = (val: number | string | undefined | null): number => {
  if (val === undefined || val === null || val === "") return 0;
  const num = Number(val);
  if (isNaN(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
};

export function productHasImage(product?: { image?: string; images?: string[]; image_url?: string[] | string; raw?: any }): boolean {
  if (!product) return false;
  const isValid = (img?: any): boolean => {
    if (!img || typeof img !== "string") return false;
    const clean = img.trim();
    return clean !== "" && !clean.includes("placehold.co") && !clean.includes("placeholder");
  };
  if (isValid(product.image)) return true;
  if (Array.isArray(product.images) && product.images.some(isValid)) return true;
  if (Array.isArray(product.image_url) && product.image_url.some(isValid)) return true;
  if (typeof product.image_url === "string" && isValid(product.image_url)) return true;
  const raw = product.raw;
  if (raw) {
    if (Array.isArray(raw.image_url) && raw.image_url.some(isValid)) return true;
    if (typeof raw.image_url === "string" && isValid(raw.image_url)) return true;
    if (Array.isArray(raw.images) && raw.images.some(isValid)) return true;
  }
  return false;
}

const POLICY_OPTIONS = [
  {
    value: "store_default",
    label: "Use Store Default Policy (Inherit)",
    icon: <Globe size={14} className="text-blue-500" />
  },
  {
    value: "no_returns",
    label: "1 · No returns",
    icon: <Ban size={14} className="text-rose-500" />
  },
  {
    value: "exchange_only",
    label: "2 · Exchange only",
    icon: <RefreshCw size={14} className="text-amber-500" />
  },
  {
    value: "7_days_return",
    label: "3 · Return within 7 days",
    icon: <ShieldCheck size={14} className="text-emerald-500" />
  },
  {
    value: "damaged_only",
    label: "4 · Damaged or wrong items only",
    icon: <AlertCircle size={14} className="text-blue-500" />
  }
];

function stockStyle(stock: number, haveTracking: boolean = true): { textColor: string; label: string; indicator: string } {
  if (haveTracking === false) return { textColor: "text-slate-600", label: "Not Tracked", indicator: "bg-emerald-400" };
  if (stock === 0) return { textColor: "text-red-600", label: "Out of stock", indicator: "bg-red-400" };
  if (stock <= 10) return { textColor: "text-amber-600", label: `${stock} left`, indicator: "bg-amber-400" };
  return { textColor: "text-emerald-600", label: `${stock}`, indicator: "bg-emerald-400" };
}

// ─── Visibility Toggle ────────────────────────────────────────────────────────
function AppVisibilityToggle({ visible, onChange, loading, hasImage = true }: { visible: boolean; onChange: () => void; loading?: boolean; hasImage?: boolean }) {
  const isEnablingDisabled = !visible && !hasImage;
  const tooltipText = isEnablingDisabled
    ? "Product must have at least 1 image to be enabled on the digital store"
    : (visible ? "Visible on app — click to hide" : "Hidden from app — click to show");

  return (
    <button
      onClick={(e) => { e.stopPropagation(); if (!loading && !isEnablingDisabled) onChange(); }}
      disabled={loading || isEnablingDisabled}
      title={tooltipText}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[12px] font-medium transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${visible
        ? "bg-blue-50 text-blue-600 border-blue-200 hover:bg-blue-100"
        : "bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100"
        }`}
    >
      {loading ? (
        <Loader2 size={11} className="animate-spin" />
      ) : visible ? (
        <Eye size={11} strokeWidth={2} />
      ) : (
        <EyeOff size={11} strokeWidth={2} />
      )}
      {visible ? "Visible" : "Hidden"}
    </button>
  );
}

// ─── Product Card (Grid view) ─────────────────────────────────────────────────
function ProductCard({
  product,
  selected,
  onSelect,
  onToggleVisibility,
  onEdit,
  actionLoading,
}: {
  product: Product;
  selected: boolean;
  onSelect: () => void;
  onToggleVisibility: () => void;
  onEdit: () => void;
  actionLoading?: boolean;
}) {
  const stock = stockStyle(product.stock, product.haveTracking);

  return (
    <div
      className={`bg-white rounded-xl border overflow-hidden flex flex-col transition-all duration-150 ${selected ? "border-blue-300 ring-2 ring-blue-100" : "border-slate-200 hover:border-slate-300"
        }`}
      style={{ opacity: product.visibleOnApp ? 1 : 0.65 }}
    >
      {/* Image */}
      <div className="relative">
        <img
          src={product.image}
          alt={product.name}
          className="w-full h-36 object-cover"
          style={{ filter: product.visibleOnApp ? "none" : "grayscale(40%)" }}
          onError={(e) => { e.currentTarget.src = "https://placehold.co/200x144/f1f5f9/94a3b8?text=No+Image"; }}
        />

        {/* Checkbox */}
        <div
          onClick={onSelect}
          className={`absolute top-2.5 left-2.5 w-5 h-5 rounded border-2 flex items-center justify-center cursor-pointer transition-all ${selected ? "bg-blue-600 border-blue-600" : "bg-white/90 border-slate-300"
            }`}
        >
          {selected && <CheckCircle2 size={12} className="text-white" strokeWidth={3} />}
        </div>

        {/* Hidden badge */}
        {!product.visibleOnApp && (
          <div className="absolute top-2.5 right-2.5 flex items-center gap-1 bg-slate-800/75 text-white text-[10px] font-medium px-2 py-0.5 rounded">
            <EyeOff size={9} /> Hidden
          </div>
        )}

        {/* Stock alert */}
        {product.stock === 0 && (
          <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1 bg-red-500 text-white text-[10px] font-medium px-2 py-0.5 rounded">
            <XCircle size={9} /> Out of stock
          </div>
        )}
        {product.stock > 0 && product.stock <= 10 && (
          <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1 bg-amber-500 text-white text-[10px] font-medium px-2 py-0.5 rounded">
            <AlertCircle size={9} /> Low stock
          </div>
        )}
      </div>

      {/* Body */}
      <div className="p-3.5 flex flex-col flex-1 gap-2.5">
        <div>
          <span className="text-[10.5px] font-medium text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded">
            {product.category}
          </span>
          <p className="text-[13px] font-semibold text-slate-800 leading-snug line-clamp-2 mt-1.5">
            {product.name}
          </p>
          {product.description && (
            <p className="text-[11px] text-slate-500 line-clamp-2 italic mt-1 bg-slate-50 p-1.5 rounded border border-slate-100">
              {product.description}
            </p>
          )}
          {product.sku && (
            <p className="text-[10px] font-mono text-slate-400 mt-1">{product.sku}</p>
          )}
        </div>

        {/* Tracking badges */}
        {(product.hasBatch || product.hasVariant || product.hasSerialNo || (!product.isActive && product.haveTracking !== false)) && (
          <div className="flex flex-wrap gap-1">
            {product.hasBatch && (
              <span className="text-[9.5px] font-medium px-1.5 py-0.5 rounded border bg-slate-50 text-slate-500 border-slate-200">
                Batch ·{product.batchCount}
              </span>
            )}
            {product.hasVariant && (
              <span className="text-[9.5px] font-medium px-1.5 py-0.5 rounded border bg-slate-50 text-slate-500 border-slate-200">
                Variants ·{product.variantCount}
              </span>
            )}
            {product.hasSerialNo && (
              <span className="text-[9.5px] font-medium px-1.5 py-0.5 rounded border bg-slate-50 text-slate-500 border-slate-200">
                Serial
              </span>
            )}
            {!product.isActive && product.haveTracking !== false && (
              <span className="text-[9.5px] font-medium px-1.5 py-0.5 rounded border bg-slate-50 text-slate-400 border-slate-200">
                Inactive
              </span>
            )}
          </div>
        )}

        {/* Price + Stock */}
        <div className="flex items-center justify-between mt-auto pt-1">
          <div className="flex flex-col">
            <div className="flex items-center gap-1.5">
              <span className="text-[14px] font-bold text-emerald-600">
                {(() => {
                  const total = product.onlineSellPrice ?? product.price ?? 0;
                  return `₹${Number(total).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
                })()}
              </span>
              <span className="text-[9px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1 py-0.2 rounded">
                Online SP
              </span>
            </div>
            {product.price > 0 && (
              <span className="text-[10px] text-slate-400">
                {(() => {
                  return `Store SP: ₹${Number(product.price).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
                })()}
              </span>
            )}
          </div>
          <span className={`text-[11px] font-medium ${stock.textColor} flex items-center gap-1`}>
            <span className={`w-1.5 h-1.5 rounded-full ${stock.indicator} inline-block`} />
            {stock.label}
          </span>
        </div>

        <div className="border-t border-slate-100" />

        {/* Actions */}
        <div className="flex items-center justify-between gap-2">
          <AppVisibilityToggle visible={product.visibleOnApp} onChange={onToggleVisibility} loading={actionLoading} hasImage={productHasImage(product)} />
          <CardMoreMenu onEdit={onEdit} onToggleVisibility={onToggleVisibility} visible={product.visibleOnApp} actionLoading={actionLoading} hasImage={productHasImage(product)} />
        </div>
      </div>
    </div>
  );
}

// ─── Product Row (List view) ──────────────────────────────────────────────────
function ProductRow({
  product,
  selected,
  onSelect,
  onToggleVisibility,
  onEdit,
  actionLoading,
}: {
  product: Product;
  selected: boolean;
  onSelect: () => void;
  onToggleVisibility: () => void;
  onEdit: () => void;
  actionLoading?: boolean;
}) {
  const stock = stockStyle(product.stock, product.haveTracking);

  return (
    <tr
      className={`group transition-all cursor-default ${selected ? "bg-blue-50 border-l-2 border-l-blue-500" : "hover:bg-slate-50/60"} ${!product.visibleOnApp ? "opacity-65" : ""}`}
    >
      {/* Checkbox */}
      <td className="px-4 py-4 border-b border-slate-200 w-10 text-center">
        <input
          type="checkbox"
          checked={selected}
          onChange={onSelect}
          className="rounded border-slate-350 text-blue-600 focus:ring-blue-500/20 cursor-pointer"
        />
      </td>

      {/* Product */}
      <td className="px-4 py-4 border-b border-slate-200">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg border border-slate-100 overflow-hidden shrink-0 bg-slate-50">
            <img
              src={product.image}
              alt={product.name}
              className="w-full h-full object-cover"
              style={{ filter: product.visibleOnApp ? "none" : "grayscale(40%)" }}
              onError={(e) => { e.currentTarget.src = "https://placehold.co/40x40/f1f5f9/94a3b8?text=?"; }}
            />
          </div>
          <div className="min-w-0">
            <p className="text-[13px] font-bold text-slate-800 truncate max-w-[180px]">{product.name}</p>
            {product.description && (
              <p className="text-[11px] text-slate-400 truncate max-w-[200px] italic">{product.description}</p>
            )}
            <div className="flex items-center gap-1.5 mt-0.5">
              {!product.isActive && product.haveTracking !== false && (
                <span className="text-[10px] font-medium text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded">
                  Inactive
                </span>
              )}
              {product.hasBatch && (
                <span className="text-[10px] text-slate-400">Batch ·{product.batchCount}</span>
              )}
              {product.hasVariant && (
                <span className="text-[10px] text-slate-400">Variants ·{product.variantCount}</span>
              )}
            </div>
          </div>
        </div>
      </td>

      {/* SKU */}
      <td className="px-4 py-4 border-b border-slate-200 hidden md:table-cell">
        <span className="text-[11px] font-mono text-slate-400 font-semibold">
          {product.sku || product.uiId || `${product.id.slice(-6)}`}
        </span>
      </td>

      {/* Category */}
      <td className="px-4 py-4 border-b border-slate-200">
        <span className="text-[11px] font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
          {product.category}
        </span>
      </td>

      {/* Store SP */}
      <td className="px-4 py-4 border-b border-slate-200 text-right">
        <span className="text-[13px] font-bold text-slate-700 font-mono">
          {product.price > 0
            ? (() => {
                return `₹${Number(product.price).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
              })()
            : <span className="text-slate-300">—</span>
          }
        </span>
      </td>

      {/* Online SP */}
      <td className="px-4 py-4 border-b border-slate-200 text-right">
        <span className="text-[13px] font-bold font-mono text-emerald-600 bg-emerald-50 border border-emerald-200/60 px-2 py-0.5 rounded-md inline-block">
          {(() => {
            const total = product.onlineSellPrice ?? product.price ?? 0;
            return `₹${Number(total).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
          })()}
        </span>
      </td>

      {/* Stock */}
      <td className="px-4 py-4 border-b border-slate-200">
        <span className={`text-[12px] font-medium ${stock.textColor} flex items-center gap-1.5`}>
          <span className={`w-1.5 h-1.5 rounded-full ${stock.indicator} inline-block shrink-0`} />
          {stock.label}
        </span>
      </td>

      {/* Visibility */}
      <td className="px-4 py-4 border-b border-slate-200">
        <AppVisibilityToggle visible={product.visibleOnApp} onChange={onToggleVisibility} loading={actionLoading} hasImage={productHasImage(product)} />
      </td>

      {/* Actions */}
      <td className="px-4 py-4 border-b border-slate-200 text-right sticky right-0 bg-white group-hover:bg-slate-50 border-l border-slate-200 z-10 shadow-[-8px_0_12px_-4px_rgba(0,0,0,0.08)] transition-colors whitespace-nowrap">
        <RowMoreMenu onEdit={onEdit} onToggleVisibility={onToggleVisibility} visible={product.visibleOnApp} actionLoading={actionLoading} hasImage={productHasImage(product)} />
      </td>
    </tr>
  );
}

// ─── Row More Menu ─────────────────────────────────────────────────────────────
function RowMoreMenu({
  onEdit,
  onToggleVisibility,
  visible,
  actionLoading,
  hasImage = true,
}: {
  onEdit: () => void;
  onToggleVisibility: () => void;
  visible: boolean;
  actionLoading?: boolean;
  hasImage?: boolean;
}) {
  const isEnablingDisabled = !visible && !hasImage;
  return (
    <div className="flex justify-end">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="w-7 h-7 rounded-lg border border-slate-200 flex items-center justify-center text-slate-400 hover:text-slate-600 hover:border-slate-300 hover:bg-slate-50 transition-all cursor-pointer outline-none"
            title="More actions"
          >
            <MoreVertical size={13} strokeWidth={2} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48 bg-white border border-slate-200 rounded-xl shadow-xl p-1 z-[9999]">

          <DropdownMenuItem
            onClick={onToggleVisibility}
            disabled={actionLoading || isEnablingDisabled}
            title={isEnablingDisabled ? "Product must have at least 1 image to be enabled on the digital store" : undefined}
            className="flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {visible ? (
              <>
                <EyeOff size={13} className="text-slate-400 shrink-0" />
                <span>Hide from App</span>
              </>
            ) : (
              <>
                <Eye size={13} className="text-emerald-500 shrink-0" />
                <span>Show on App</span>
              </>
            )}
          </DropdownMenuItem>
          <DropdownMenuSeparator className="my-1 bg-slate-100" />
          <DropdownMenuItem
            onClick={onEdit}
            className="flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer rounded-lg transition-colors"
          >
            <Edit2 size={13} className="text-slate-400 shrink-0" />
            <span>Edit Product</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

// ─── Card More Menu ────────────────────────────────────────────────────────────
function CardMoreMenu({
  onEdit,
  onToggleVisibility,
  visible,
  actionLoading,
  hasImage = true,
}: {
  onEdit: () => void;
  onToggleVisibility: () => void;
  visible: boolean;
  actionLoading?: boolean;
  hasImage?: boolean;
}) {
  const isEnablingDisabled = !visible && !hasImage;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="w-7 h-7 rounded-lg border border-slate-200 bg-white flex items-center justify-center text-slate-400 hover:text-slate-600 hover:border-slate-300 transition-all cursor-pointer outline-none"
          title="More actions"
        >
          <MoreVertical size={13} strokeWidth={2} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48 bg-white border border-slate-200 rounded-xl shadow-xl p-1 z-[9999]">

        <DropdownMenuItem
          onClick={onToggleVisibility}
          disabled={actionLoading || isEnablingDisabled}
          title={isEnablingDisabled ? "Product must have at least 1 image to be enabled on the digital store" : undefined}
          className="flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {visible ? (
            <>
              <EyeOff size={13} className="text-slate-400 shrink-0" />
              <span>Hide from App</span>
            </>
          ) : (
            <>
              <Eye size={13} className="text-emerald-500 shrink-0" />
              <span>Show on App</span>
            </>
          )}
        </DropdownMenuItem>
        <DropdownMenuSeparator className="my-1 bg-slate-100" />
        <DropdownMenuItem
          onClick={onEdit}
          className="flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer rounded-lg transition-colors"
        >
          <Edit2 size={13} className="text-slate-400 shrink-0" />
          <span>Edit Product</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
const ProductDashboard = () => {
  const navigate = useNavigate();

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState<"All" | "Visible" | "Hidden">("All");
  const [viewMode, setViewMode] = useState<"grid" | "list">("list");

  // Pagination State
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(100);
  const [hasMore, setHasMore] = useState(true);
  const [totalCount, setTotalCount] = useState(0);

  // Custom Field / Edit Modal State
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [savingProduct, setSavingProduct] = useState(false);

  // Additional Details State
  const [additionalSections, setAdditionalSections] = useState<{ id: string; title: string; content: string }[]>([]);
  const [productPolicyType, setProductPolicyType] = useState<string>("store_default");
  const [productPolicyDetails, setProductPolicyDetails] = useState<string>("");

  const handleSelectPolicyPreset = (typeKey: string) => {
    setProductPolicyType(typeKey);
    if (typeKey === "no_returns") {
      setProductPolicyDetails("Once sold, items cannot be returned or exchanged. Please check your order carefully before confirming.");
    } else if (typeKey === "exchange_only") {
      setProductPolicyDetails("Items can be exchanged within 3 days if unused and in original packaging. Refunds are not available.");
    } else if (typeKey === "7_days_return") {
      setProductPolicyDetails("Items can be returned within 7 days of delivery if unused and in original packaging. Refund will be issued after inspection.");
    } else if (typeKey === "damaged_only") {
      setProductPolicyDetails("Returns are accepted only if the item is damaged or incorrect. Please report within 24 hours of delivery with a photo.");
    } else if (typeKey === "store_default") {
      setProductPolicyDetails("");
    }
  };

  const addSection = () => {
    if (additionalSections.length >= 3) return;
    setAdditionalSections([...additionalSections, { id: Date.now().toString(), title: "", content: "" }]);
  };

  const updateSection = (id: string, field: 'title' | 'content', value: string) => {
    setAdditionalSections(prev => prev.map(s => s.id === id ? { ...s, [field]: value } : s));
  };

  const removeSection = (id: string) => {
    setAdditionalSections(prev => prev.filter(s => s.id !== id));
  };

  const [togglingId, setTogglingId] = useState<string | null>(null);

  const { showToast } = useToast();

  // Load Products
  const loadProducts = async (currentPage = 1, currentLimit = limit) => {
    try {
      setLoading(true);
      const res = await inventoryApi.getInventoriesByShop(getShopId() || SHOP_ID, {
        limit: currentLimit.toString(),
        offset: currentPage.toString(),
        include_meta: "true",
      });
      const rawList = Array.isArray(res?.data)
        ? res.data
        : (res?.data?.inventories ?? (Array.isArray(res?.datas) ? res.datas : (res?.datas?.inventories ?? [])));
      const total = res?.data?.total_count ?? res?.data?.total ?? 0;
      setTotalCount(total);

      const mapped: Product[] = (rawList || []).map((p: any) => {
        const image = Array.isArray(p.image_url) && p.image_url.length > 0
          ? p.image_url[0]
          : (p.images?.[0] || "https://placehold.co/200x160/f1f5f9/94a3b8?text=No+Image");

        const hasBatch = p.type_infos?.has_batch ?? false;
        const hasVariant = p.type_infos?.has_variant ?? false;
        const hasSerialNo = p.type_infos?.has_serialno ?? false;

        let totalStock = 0;
        let price = 0;
        let buyPrice = 0;
        let onlineSellPrice = 0;
        let mrp: number | undefined = undefined;
        let discountPercent: number | undefined = undefined;
        let discountType: "price" | "percent" | undefined = undefined;
        let discountAmount: number | undefined = undefined;

        if (hasBatch && Array.isArray(p.batch_infos) && p.batch_infos.length > 0) {
          totalStock = p.batch_infos.reduce((sum: number, b: any) => {
            return sum + (b.stock_infos?.available_stocks ?? b.stock_infos?.physical_stocks ?? 0);
          }, 0);
          const batchWithPrice = p.batch_infos.find((b: any) => b.pricing_infos?.sell_price);
          price = round2(batchWithPrice?.pricing_infos?.sell_price ?? 0);
          buyPrice = round2(batchWithPrice?.pricing_infos?.buy_price ?? 0);
          onlineSellPrice = round2(batchWithPrice?.pricing_infos?.online_sell_price ?? price);
          mrp = batchWithPrice?.pricing_infos?.mrp ?? p.pricing_infos?.mrp ?? p.mrp;
          discountPercent = batchWithPrice?.pricing_infos?.discount_percent ?? p.pricing_infos?.discount_percent ?? p.discount_percent;
          discountType = batchWithPrice?.pricing_infos?.discount_type ?? batchWithPrice?.pricing_infos?.additional_infos?.discount_type ?? p.pricing_infos?.discount_type ?? p.pricing_infos?.additional_infos?.discount_type ?? p.discount_type;
          discountAmount = batchWithPrice?.pricing_infos?.discount_amount ?? batchWithPrice?.pricing_infos?.additional_infos?.discount_amount ?? p.pricing_infos?.discount_amount ?? p.pricing_infos?.additional_infos?.discount_amount ?? p.discount_amount;
        } else if (hasVariant && p.variants && typeof p.variants === "object") {
          const variantList = Object.values(p.variants) as any[];
          totalStock = variantList.reduce((sum: number, v: any) => {
            return sum + (v.stock_infos?.available_stocks ?? v.stock_infos?.physical_stocks ?? 0);
          }, 0);
          const variantWithPrice = variantList.find((v: any) => v.pricing_infos?.sell_price);
          price = round2(variantWithPrice?.pricing_infos?.sell_price ?? 0);
          buyPrice = round2(variantWithPrice?.pricing_infos?.buy_price ?? 0);
          onlineSellPrice = round2(variantWithPrice?.pricing_infos?.online_sell_price ?? price);
          mrp = variantWithPrice?.pricing_infos?.mrp ?? p.pricing_infos?.mrp ?? p.mrp;
          discountPercent = variantWithPrice?.pricing_infos?.discount_percent ?? p.pricing_infos?.discount_percent ?? p.discount_percent;
          discountType = variantWithPrice?.pricing_infos?.discount_type ?? variantWithPrice?.pricing_infos?.additional_infos?.discount_type ?? p.pricing_infos?.discount_type ?? p.pricing_infos?.additional_infos?.discount_type ?? p.discount_type;
          discountAmount = variantWithPrice?.pricing_infos?.discount_amount ?? variantWithPrice?.pricing_infos?.additional_infos?.discount_amount ?? p.pricing_infos?.discount_amount ?? p.pricing_infos?.additional_infos?.discount_amount ?? p.discount_amount;
        } else {
          totalStock = p.stock_infos?.available_stocks ?? p.stock_infos?.physical_stocks ?? 0;
          price = round2(p.pricing_infos?.sell_price ?? p.sell_price ?? 0);
          buyPrice = round2(p.pricing_infos?.buy_price ?? p.buy_price ?? 0);
          onlineSellPrice = round2(p.pricing_infos?.online_sell_price ?? p.online_sell_price ?? price);
          mrp = p.pricing_infos?.mrp ?? p.mrp ?? p.pricing_infos?.additional_infos?.mrp ?? p.additional_infos?.mrp ?? p.custom_fields?.mrp;
          discountPercent = p.pricing_infos?.discount_percent ?? p.discount_percent ?? p.pricing_infos?.additional_infos?.discount_percent ?? p.additional_infos?.discount_percent ?? p.custom_fields?.discount_percent;
          discountType = p.pricing_infos?.discount_type ?? p.pricing_infos?.additional_infos?.discount_type ?? p.discount_type ?? p.additional_infos?.discount_type ?? p.custom_fields?.discount_type;
          discountAmount = p.pricing_infos?.discount_amount ?? p.pricing_infos?.additional_infos?.discount_amount ?? p.discount_amount ?? p.additional_infos?.discount_amount ?? p.custom_fields?.discount_amount;
        }

        const numMrp = mrp !== undefined && mrp !== null && !isNaN(Number(mrp)) && Number(mrp) > 0 ? round2(mrp) : undefined;
        const numDisc = discountPercent !== undefined && discountPercent !== null && !isNaN(Number(discountPercent)) && Number(discountPercent) > 0 ? round2(discountPercent) : undefined;

        const batchCount = Array.isArray(p.batch_infos) ? p.batch_infos.length : 0;
        const variantCount = p.variants && typeof p.variants === "object" ? Object.keys(p.variants).length : 0;

        let prodReturnPolicy = p.return_policy || p.additional_infos?.return_policy;
        if (!prodReturnPolicy && p.custom_fields) {
          const rfVal = p.custom_fields.return_policy;
          if (rfVal) {
            try {
              prodReturnPolicy = typeof rfVal === 'string' ? JSON.parse(rfVal) : rfVal;
            } catch (e) {
              prodReturnPolicy = { type: rfVal, title: rfVal };
            }
          }
        }

        // Product-specific additional details (isolated from global custom fields)
        const rawDetails = p.additional_infos?.additional_details ?? p.additional_details;
        let additionalDetails: AdditionalSection[] = [];
        if (Array.isArray(rawDetails)) {
          additionalDetails = rawDetails
            .filter((sec: any) => sec && typeof sec === "object")
            .map((sec: any, idx: number) => ({
              id: String(sec.id || Date.now() + idx),
              title: String(sec.title || sec.name || sec.key || ""),
              content: String(sec.content || sec.value || ""),
            }));
        } else if (rawDetails && typeof rawDetails === "object") {
          additionalDetails = Object.entries(rawDetails).map(([key, val], idx) => ({
            id: String(Date.now() + idx),
            title: key,
            content: String(val ?? ""),
          }));
        }

        return {
          id: p.id,
          name: p.name || "Unnamed Product",
          returnPolicy: prodReturnPolicy,
          description: p.description || "",
          price,
          buyPrice,
          onlineSellPrice,
          mrp: numMrp,
          discountPercent: numDisc,
          discountType: (discountType === "price" || discountType === "percent") ? discountType : undefined,
          discountAmount: discountAmount !== undefined && discountAmount !== null && !isNaN(Number(discountAmount)) && Number(discountAmount) > 0 ? round2(discountAmount) : undefined,
          stock: Math.floor(totalStock),
          category: p.category_infos?.name || p.category_id || "Uncategorized",
          status: !p.is_active ? "Draft" : (p.have_tracking !== false && totalStock === 0) ? "Out of Stock" : "Active",
          image,
          rating: p.rating || 4.5,
          sold: p.sold || 0,
          visibleOnApp: p.visible_online ?? false,
          hasBatch,
          hasVariant,
          hasSerialNo,
          batchCount,
          variantCount,
          unit: p.unit_infos?.name || "",
          sku: p.sku || p.barcode || "",
          uiId: p.ui_id || "",
          gst: p.gst || "0%",
          isActive: p.is_active ?? true,
          haveTracking: p.have_tracking ?? true,
          additionalDetails,
          raw: p,
        };
      });

      if (total > 0) {
        setHasMore(rawList.length === currentLimit && (currentPage * currentLimit) < total);
      } else if (rawList.length < currentLimit) {
        setHasMore(false);
      } else {
        setHasMore(true);
      }

      setProducts(mapped);
    } catch (err: any) {
      console.error(err);
      showToast("Failed to load products from database", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { 
    loadProducts(1, limit); 
  }, []);

  const handlePrevPage = () => {
    if (page <= 1 || loading) return;
    const prevPage = page - 1;
    setPage(prevPage);
    loadProducts(prevPage, limit);
  };

  const handleNextPage = () => {
    if (!hasMore || loading) return;
    const nextPage = page + 1;
    setPage(nextPage);
    loadProducts(nextPage, limit);
  };

  const handleLimitChange = (newLimit: number) => {
    setLimit(newLimit);
    setPage(1);
    loadProducts(1, newLimit);
  };

  const categoriesList = useMemo(() => {
    const cats = new Set<string>();
    cats.add("All");
    products.forEach((p) => { if (p.category) cats.add(p.category); });
    return Array.from(cats);
  }, [products]);

  const handleOpenEdit = (product: Product) => {
    setEditingProduct(product);
    const existingPolicy = product.returnPolicy || {};
    setProductPolicyType(existingPolicy.type || "store_default");
    setProductPolicyDetails(existingPolicy.details || existingPolicy.subtitle || "");
    const details = product.additionalDetails || [];
    setAdditionalSections(details.slice(0, 3));
  };

  const handleSaveProduct = async () => {
    if (!editingProduct) return;
    try {
      setSavingProduct(true);

      const cleanedDetails = additionalSections
        .filter(sec => sec.title.trim() && sec.content.trim())
        .map(sec => ({
          id: sec.id,
          title: sec.title.trim(),
          content: sec.content.trim()
        }));

      const onlinePrice = editingProduct.onlineSellPrice !== undefined 
        ? round2(editingProduct.onlineSellPrice) 
        : round2(editingProduct.price);
      
      let returnPolicyToSave = null;
      if (productPolicyType !== "store_default") {
        let title = "Return within 7 days";
        let allowRet = true;
        let isExch = false;
        let subtitle = "For: general retail, electronics, accessories";
        let details = "Items can be returned within 7 days of delivery if unused and in original packaging. Refund will be issued after inspection.";

        if (productPolicyType === "no_returns") {
          title = "No returns";
          subtitle = "For: bakeries, food, flowers, perishables";
          details = "Once sold, items cannot be returned or exchanged. Please check your order carefully before confirming.";
          allowRet = false;
          isExch = false;
        } else if (productPolicyType === "exchange_only") {
          title = "Exchange only";
          subtitle = "For: boutiques, footwear, textiles";
          details = "Items can be exchanged within 3 days if unused and in original packaging. Refunds are not available.";
          allowRet = true;
          isExch = true;
        } else if (productPolicyType === "7_days_return") {
          title = "Return within 7 days";
          subtitle = "For: general retail, electronics, accessories";
          details = "Items can be returned within 7 days of delivery if unused and in original packaging. Refund will be issued after inspection.";
          allowRet = true;
          isExch = false;
        } else if (productPolicyType === "damaged_only") {
          title = "Damaged or wrong items only";
          subtitle = "For: groceries, kirana, pharmacy";
          details = "Returns are accepted only if the item is damaged or incorrect. Please report within 24 hours of delivery with a photo.";
          allowRet = true;
          isExch = false;
        }

        returnPolicyToSave = {
          type: productPolicyType,
          title,
          subtitle,
          details: productPolicyDetails || details,
          allow_returns: allowRet,
          is_exchange_only: isExch
        };
      }

      if (editingProduct.visibleOnApp && !productHasImage(editingProduct)) {
        showToast("Product must have at least 1 image to be enabled on the digital store", "error");
        setSavingProduct(false);
        return;
      }

      await inventoryApi.updateInventory({
        id: editingProduct.id,
        shop_id: SHOP_ID,
        visible_online: editingProduct.visibleOnApp,
        description: editingProduct.description,
        online_sell_price: onlinePrice,
        return_policy: returnPolicyToSave,
        additional_details: cleanedDetails,
        additional_infos: {
          ...(editingProduct.raw?.additional_infos || {}),
          additional_details: cleanedDetails,
        }
      } as any);
      showToast("Product updated successfully", "success");
      setEditingProduct(null);
      loadProducts(page, limit);
    } catch (err) {
      console.error(err);
      showToast("Error updating product details", "error");
    } finally {
      setSavingProduct(false);
    }
  };

  const stats = useMemo(() => ({
    total: products.length,
    visible: products.filter((p) => p.visibleOnApp).length,
    hidden: products.filter((p) => !p.visibleOnApp).length,
    lowStock: products.filter((p) => p.stock > 0 && p.stock <= 10).length,
    outOfStock: products.filter((p) => p.stock === 0).length,
    inventoryValue: products.reduce((a, p) => a + p.price * p.stock, 0),
  }), [products]);

  const filtered = useMemo(() => products.filter((p) => {
    const matchSearch = p.name.toLowerCase().includes(search.toLowerCase()) || p.id.toString().includes(search);
    const matchCategory = categoryFilter === "All" || p.category === categoryFilter;
    const matchStatus = statusFilter === "All"
      || (statusFilter === "Visible" && p.visibleOnApp)
      || (statusFilter === "Hidden" && !p.visibleOnApp);
    return matchSearch && matchCategory && matchStatus;
  }), [products, search, categoryFilter, statusFilter]);

  const toggleVisibility = async (id: string) => {
    const current = products.find((p) => p.id === id);
    if (!current) return;

    const hasImage = current.image && current.image.trim() !== "" && !current.image.includes("placehold.co") && !current.image.includes("placeholder");
    if (!current.visibleOnApp && !hasImage) {
      showToast("Product must have at least 1 image to be enabled on the digital store", "error");
      return;
    }

    try {
      setTogglingId(id);
      await inventoryApi.updateInventory({
        id: current.id,
        shop_id: SHOP_ID,
        visible_online: !current.visibleOnApp,
      });
      setProducts((prev) => prev.map((p) => p.id === id ? { ...p, visibleOnApp: !p.visibleOnApp } : p));
      showToast("Product visibility updated", "success");
    } catch (err: any) {
      console.error(err);
      const errorMsg = err?.response?.data?.detail || err?.message || "Failed to toggle product visibility";
      showToast(typeof errorMsg === "string" ? errorMsg : "Failed to toggle product visibility", "error");
    } finally {
      setTogglingId(null);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
  };

  const toggleSelectAll = () => {
    setSelectedIds(selectedIds.length === filtered.length ? [] : filtered.map((p) => p.id));
  };

  const bulkToggleVisibility = async (visible: boolean) => {
    try {
      const selectedProducts = products.filter((p) => selectedIds.includes(p.id));
      let targets = selectedProducts;

      if (visible) {
        const withImages = selectedProducts.filter((p) => productHasImage(p));
        const skippedCount = selectedProducts.length - withImages.length;
        if (skippedCount > 0) {
          showToast(
            `Skipped ${skippedCount} product(s) without images. Products must have at least 1 image to be visible online.`,
            "error"
          );
        }
        targets = withImages;
      }

      if (targets.length === 0) {
        return;
      }

      setLoading(true);
      for (const prod of targets) {
        await inventoryApi.updateInventory({ id: prod.id, shop_id: SHOP_ID, visible_online: visible });
      }
      showToast(`Updated visibility for ${targets.length} product${targets.length > 1 ? "s" : ""}`, "success");
      setSelectedIds([]);
      loadProducts(page, limit);
    } catch (err: any) {
      console.error(err);
      const errorMsg = err?.response?.data?.detail || err?.message || "Error updating visibility";
      showToast(typeof errorMsg === "string" ? errorMsg : "Error updating visibility", "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 gap-2.5 font-sans w-full h-full overflow-hidden relative" style={{ fontFamily: "Inter, sans-serif" }}>

      {/* ── Toolbar ── */}
      <div className="bg-white rounded-xl border border-slate-200/80 px-4 py-3 flex flex-wrap items-center gap-3 shrink-0">
        <SearchBar
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onClear={() => setSearch("")}
          placeholder="Search products or ID…"
          size="sm"
          className="flex-1 min-w-[180px]"
        />

        {/* Category filter */}
        <div className="min-w-[170px]">
          <ReusableSelect
            options={categoriesList.map((cat) => ({
              label: cat,
              value: cat,
              icon: <Tag size={13} className="text-slate-400" />
            }))}
            value={categoryFilter}
            onValueChange={(val) => setCategoryFilter(val)}
            placeholder="All Categories"
            className="h-9 py-1 px-3 text-xs bg-slate-50 border-slate-200"
          />
        </div>

        {/* Visibility filter */}
        <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg p-1">
          {(["All", "Visible", "Hidden"] as const).map((v) => (
            <button
              key={v}
              onClick={() => setStatusFilter(v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-[12px] font-medium cursor-pointer transition-colors ${statusFilter === v
                ? "bg-white text-blue-600 shadow-sm border border-blue-100"
                : "text-slate-500 hover:text-slate-700"
                }`}
            >
              {v === "Visible" && <Eye size={11} />}
              {v === "Hidden" && <EyeOff size={11} />}
              {v}
            </button>
          ))}
        </div>

        <div className="flex-1" />

        {/* Product count */}
        <PaginationCountPill
          loadedCount={products.length}
          totalCount={Math.max(products.length, totalCount || products.length)}
          filteredCount={filtered.length}
          isFilteredNarrowed={filtered.length !== products.length}
          itemLabel="products"
        />

        {/* View toggle */}
        <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg p-1">
          {([
            { m: "list" as const, icon: <List size={14} /> },
            { m: "grid" as const, icon: <LayoutGrid size={14} /> },
          ]).map(({ m, icon }) => (
            <button
              key={m}
              onClick={() => setViewMode(m)}
              className={`w-7 h-7 rounded-md flex items-center justify-center cursor-pointer transition-colors ${viewMode === m
                ? "bg-white text-blue-600 shadow-sm border border-blue-100"
                : "text-slate-400 hover:text-slate-600"
                }`}
            >
              {icon}
            </button>
          ))}
        </div>
      </div>

      {/* ── Bulk Action Bar ── */}
      {selectedIds.length > 0 && (
        <div className="flex items-center gap-3 px-4 py-2.5 bg-blue-50 border border-blue-200 rounded-xl shrink-0">
          <span className="text-sm font-semibold text-blue-700">{selectedIds.length} selected</span>
          <div className="flex-1" />
          <button
            onClick={() => bulkToggleVisibility(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-sm font-medium text-emerald-600 border border-emerald-200 hover:bg-emerald-50 transition-colors cursor-pointer"
          >
            <Eye size={12} /> Show on App
          </button>
          <button
            onClick={() => bulkToggleVisibility(false)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-sm font-medium text-slate-600 border border-slate-200 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <EyeOff size={12} /> Hide from App
          </button>
          <button
            onClick={() => setSelectedIds([])}
            className="text-sm font-medium text-slate-400 hover:text-slate-600 cursor-pointer transition-colors"
          >
            Clear
          </button>
        </div>
      )}

      {/* ── Loading state ── */}
      {loading && products.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 flex flex-col items-center justify-center py-20 gap-3">
          <Loader2 size={28} className="animate-spin text-blue-500" />
          <span className="text-sm text-slate-500">Loading products…</span>
        </div>
      ) : (
        <>
          {/* Select all bar */}
          {filtered.length > 0 && (
            <div className="flex items-center gap-3 px-1 shrink-0">
              <button
                onClick={toggleSelectAll}
                className="flex items-center gap-2 text-[12px] font-medium text-slate-500 hover:text-blue-600 cursor-pointer transition-colors"
              >
                <div
                  className="w-4 h-4 rounded border-[1.5px] flex items-center justify-center"
                  style={{
                    background: selectedIds.length === filtered.length ? "#2563eb" : "white",
                    borderColor: selectedIds.length === filtered.length ? "#2563eb" : "#cbd5e1",
                  }}
                >
                  {selectedIds.length === filtered.length && <CheckCircle2 size={10} className="text-white" />}
                </div>
                {selectedIds.length === filtered.length ? "Deselect all" : "Select all"}
              </button>
              <span className="text-slate-200">·</span>
              <span className="text-[12px] text-slate-400">
                {stats.visible} visible · {stats.hidden} hidden from app
              </span>
            </div>
          )}

          {/* ── Products Grid or List ── */}
          {filtered.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 py-16 flex flex-col items-center justify-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center">
                <Search size={20} className="text-slate-400" />
              </div>
              <p className="text-sm font-semibold text-slate-700">No products found</p>
              <p className="text-[12px] text-slate-400">Try adjusting your filters or search term</p>
            </div>
          ) : viewMode === "grid" ? (
            <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pr-1">
              <div className="grid grid-cols-1 min-[420px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
                {filtered.map((p) => (
                  <ProductCard
                    key={p.id}
                    product={p}
                    selected={selectedIds.includes(p.id)}
                    onSelect={() => toggleSelect(p.id)}
                    onToggleVisibility={() => toggleVisibility(p.id)}
                    onEdit={() => handleOpenEdit(p)}
                    actionLoading={togglingId === p.id}
                  />
                ))}
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-xl shadow-xs border border-slate-200/80 min-w-0 overflow-hidden flex flex-col flex-1 min-h-0">
              <div className="overflow-auto flex-1 custom-scrollbar">
                <table className="w-full text-left min-w-[700px] border-collapse relative">
                  <thead className="sticky top-0 z-20 bg-slate-50/95 backdrop-blur-xs border-b border-slate-200 shadow-xs">
                    <tr>
                      <th className="py-3 px-4 text-[10px] font-semibold text-slate-500 uppercase tracking-wider w-10 text-center">
                        <input
                          type="checkbox"
                          checked={filtered.length > 0 && selectedIds.length === filtered.length}
                          onChange={toggleSelectAll}
                          className="rounded border-slate-350 text-blue-600 focus:ring-blue-500/20 cursor-pointer"
                        />
                      </th>
                      <th className="py-3 px-4 text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Product</th>
                      <th className="py-3 px-4 text-[10px] font-semibold text-slate-500 uppercase tracking-wider hidden md:table-cell">SKU</th>
                      <th className="py-3 px-4 text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Category</th>
                      <th className="py-3 px-4 text-[10px] font-semibold text-slate-500 uppercase tracking-wider text-right">Store SP</th>
                      <th className="py-3 px-4 text-[10px] font-semibold text-slate-500 uppercase tracking-wider text-right">Online SP</th>
                      <th className="py-3 px-4 text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Stock</th>
                      <th className="py-3 px-4 text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Visibility</th>
                      <th className="py-3 px-4 text-[10px] font-semibold text-slate-500 uppercase tracking-wider text-right w-16 sticky right-0 bg-slate-50/95 backdrop-blur-xs shadow-[-8px_0_12px_-4px_rgba(0,0,0,0.08)]">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((p) => (
                      <ProductRow
                        key={p.id}
                        product={p}
                        selected={selectedIds.includes(p.id)}
                        onSelect={() => toggleSelect(p.id)}
                        onToggleVisibility={() => toggleVisibility(p.id)}
                        onEdit={() => handleOpenEdit(p)}
                        actionLoading={togglingId === p.id}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ── Pagination Controls ── */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mt-2 px-4 py-2.5 bg-white rounded-xl border border-slate-200/80 shadow-xs shrink-0">
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 font-semibold">
              <span className="text-slate-500 font-medium">Rows per page:</span>
              <div className="w-20">
                <ReusableSelect
                  options={[
                    { label: "20", value: "20" },
                    { label: "50", value: "50" },
                    { label: "100", value: "100" },
                    { label: "200", value: "200" }
                  ]}
                  value={String(limit)}
                  onValueChange={(val) => handleLimitChange(Number(val))}
                  placeholder="100"
                  className="h-7 py-0 px-2 text-xs bg-white"
                />
              </div>
              {(() => {
                const startIdx = products.length === 0 ? 0 : ((page - 1) * limit) + 1;
                const endIdx = ((page - 1) * limit) + products.length;
                const effTotal = Math.max(endIdx, totalCount || endIdx);
                const pct = effTotal > 0 ? Math.min(100, Math.round((endIdx / effTotal) * 100)) : 0;
                return (
                  <div className="flex flex-wrap items-center gap-2.5 border-l border-slate-200 pl-3">
                    <span>
                      Showing {startIdx}–{endIdx} of {effTotal} products
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-50 border border-slate-200 text-[11px] font-bold text-slate-700 tabular-nums">
                      {endIdx} / {effTotal}
                    </span>
                    {effTotal > 0 && (
                      <div className="hidden sm:block w-24 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#1B5E3A] rounded-full transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handlePrevPage}
                disabled={page <= 1 || loading}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <ChevronLeft size={14} /> Previous
              </button>
              <span className="text-xs font-bold text-slate-700 px-2.5 py-1 bg-slate-100 rounded-md min-w-[32px] text-center">
                {page}
              </span>
              <button
                onClick={handleNextPage}
                disabled={!hasMore || loading}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                Next <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </>
      )}

      {/* ── Product & Custom Fields Sidebar ── */}
      {editingProduct && (
        <RightSidebarFilter
          isOpen={!!editingProduct}
          onClose={() => setEditingProduct(null)}
          onApply={handleSaveProduct}
          applyLabel={savingProduct ? "Saving..." : "Save Changes"}
          onClear={() => setEditingProduct(null)}
          title={`Configure ${editingProduct.name}`}
        >
          <div className="space-y-6 pb-4">

            {/* ── PRICING ── */}
            <div className="space-y-4">
              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">PRICING</p>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-[11px] font-semibold text-slate-500 mb-1.5 block">Shop price (from catalog)</label>
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center h-9 rounded-lg border border-slate-200 bg-[#fbfaf8] overflow-hidden">
                      <div className="h-full px-2.5 flex items-center justify-center border-r border-slate-200 bg-[#f4f2ee] text-slate-500 text-xs font-semibold">
                        ₹
                      </div>
                      <input
                        type="number"
                        readOnly
                        value={editingProduct.price ? round2(editingProduct.price).toFixed(2) : "0.00"}
                        className="w-full bg-transparent px-3 text-sm font-medium text-blue-600 outline-none"
                      />
                    </div>
                    {(() => {
                      const gstRate = parseFloat(editingProduct.gst.replace(/[^0-9.]/g, '')) || 0;
                      if (gstRate > 0) {
                        const price = round2(editingProduct.price);
                        const taxable = round2(price / (1 + gstRate / 100));
                        const gstAmt = round2(price - taxable);
                        return (
                          <span className="text-[10px] text-slate-500 font-medium">
                            ₹{taxable.toFixed(2)} + ₹{gstAmt.toFixed(2)} GST (Incl.)
                          </span>
                        );
                      }
                      return null;
                    })()}
                  </div>
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-500 mb-1.5 block">Store price (online)</label>
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center h-9 rounded-lg border border-slate-200 bg-white overflow-hidden focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500 transition-all">
                      <div className="h-full px-2.5 flex items-center justify-center border-r border-slate-200 bg-[#f4f2ee] text-slate-500 text-xs font-semibold">
                        ₹
                      </div>
                      <input
                        type="number"
                        step="0.01"
                        value={editingProduct.onlineSellPrice !== undefined ? round2(editingProduct.onlineSellPrice) : (editingProduct.price ? round2(editingProduct.price) : 0)}
                        onChange={(e) => {
                          const val = e.target.value !== "" ? parseFloat(e.target.value) : 0;
                          setEditingProduct({ ...editingProduct, onlineSellPrice: isNaN(val) ? 0 : round2(val) });
                        }}
                        className="w-full bg-transparent px-3 text-sm font-semibold text-slate-800 outline-none"
                        placeholder="e.g. 299"
                      />
                    </div>
                    {(() => {
                      const gstRate = parseFloat(editingProduct.gst.replace(/[^0-9.]/g, '')) || 0;
                      if (gstRate > 0) {
                        const price = round2(editingProduct.onlineSellPrice ?? editingProduct.price ?? 0);
                        const taxable = round2(price / (1 + gstRate / 100));
                        const gstAmt = round2(price - taxable);
                        return (
                          <span className="text-[10px] text-slate-500 font-medium">
                            ₹{taxable.toFixed(2)} + ₹{gstAmt.toFixed(2)} GST (Incl.)
                          </span>
                        );
                      }
                      return null;
                    })()}
                  </div>
                </div>
              </div>

              {/* ── Discount & Effective Online Price Preview ── */}
              {(() => {
                const onlineBase = round2(editingProduct.onlineSellPrice ?? editingProduct.price ?? 0);
                const catalogPrice = round2(editingProduct.price ?? 0);
                const discPct = round2(editingProduct.discountPercent ?? 0);
                const discAmt = round2(editingProduct.discountAmount ?? 0);
                const isAmountDisc = editingProduct.discountType === "price" && discAmt > 0;
                const mrp = round2(editingProduct.mrp ?? 0);

                const hasDiscount = isAmountDisc || discPct > 0 || (mrp > onlineBase && mrp > 0);
                const calculatedDiscountAmt = isAmountDisc
                  ? Math.min(onlineBase, discAmt)
                  : (discPct > 0 ? round2((onlineBase * discPct) / 100) : 0);
                const effectiveOnlinePrice = Math.max(0, round2(onlineBase - calculatedDiscountAmt));
                const savingsFromMrp = mrp > effectiveOnlinePrice ? round2(mrp - effectiveOnlinePrice) : (onlineBase > effectiveOnlinePrice ? round2(onlineBase - effectiveOnlinePrice) : 0);

                if (!hasDiscount && onlineBase === catalogPrice) return null;

                return (
                  <div className="p-3 bg-emerald-50/60 rounded-lg border border-emerald-200/80 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-600 font-medium">Customer Online Price:</span>
                      <span className="text-base font-bold text-emerald-700">₹{effectiveOnlinePrice.toFixed(2)}</span>
                    </div>
                    {isAmountDisc ? (
                      <div className="flex items-center justify-between text-[11px] text-emerald-600">
                        <span>Product Discount (₹{calculatedDiscountAmt.toFixed(2)} OFF):</span>
                        <span>-₹{calculatedDiscountAmt.toFixed(2)}</span>
                      </div>
                    ) : (discPct > 0 && (
                      <div className="flex items-center justify-between text-[11px] text-emerald-600">
                        <span>Product Discount ({discPct}%):</span>
                        <span>-₹{calculatedDiscountAmt.toFixed(2)}</span>
                      </div>
                    ))}
                    {mrp > onlineBase && (
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span>Catalog MRP:</span>
                        <span className="line-through">₹{mrp.toFixed(2)}</span>
                      </div>
                    )}
                    {savingsFromMrp > 0 && (
                      <div className="text-[10px] font-medium text-emerald-800 pt-1 border-t border-emerald-200/60">
                        Shoppers save ₹{savingsFromMrp.toFixed(2)} when buying online.
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            <div className="border-t border-slate-100" />

            {/* Product mini info */}
            <div className="flex gap-3 p-3 bg-slate-50 rounded-lg border border-slate-200">
              <img
                src={editingProduct.image}
                alt={editingProduct.name}
                className="w-14 h-14 rounded-lg object-cover border border-slate-200"
              />
              <div className="flex-1 min-w-0">
                <span className="text-[10px] font-medium text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded">
                  {editingProduct.category}
                </span>
                <h4 className="font-semibold text-slate-800 text-sm truncate mt-1">{editingProduct.name}</h4>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  ₹{round2(editingProduct.price).toFixed(2)} · {editingProduct.stock} in stock
                </p>
              </div>
            </div>

            {/* Product Description */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Description</label>
              <textarea
                value={editingProduct.description || ""}
                onChange={(e) => setEditingProduct({ ...editingProduct, description: e.target.value })}
                placeholder="Enter product description..."
                className="w-full h-24 resize-none border border-slate-200 rounded-lg p-3 text-[12px] outline-none focus:border-blue-500 bg-white"
              />
            </div>

            {/* Product Return & Refund Policy */}
            <div className="space-y-3 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                    <RotateCcw size={12} className="text-slate-400" />
                    RETURN &amp; REFUND POLICY
                  </p>
                  <p className="text-[11.5px] text-slate-500 mt-0.5">
                    Choose whether this item follows your store policy or has special return rules.
                  </p>
                </div>
              </div>

              <div>
                <ReusableSelect
                  label="Policy Override"
                  options={POLICY_OPTIONS}
                  value={productPolicyType}
                  onValueChange={handleSelectPolicyPreset}
                  placeholder="Select Policy Override"
                  className="h-9 py-1 px-3 text-xs bg-white"
                />
              </div>

              {productPolicyType !== "store_default" && (
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Policy Description
                  </label>
                  <textarea
                    value={productPolicyDetails}
                    onChange={(e) => setProductPolicyDetails(e.target.value)}
                    placeholder={
                      productPolicyType === "no_returns" 
                        ? "e.g. Once sold, items cannot be returned or exchanged." 
                        : "e.g. Items can be returned within 7 days of delivery..."
                    }
                    className="w-full h-16 p-3 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 outline-none focus:border-blue-500 resize-none"
                  />
                </div>
              )}
            </div>

            {/* Additional Details */}
            <div className="space-y-3">
              <div>
                <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  ADDITIONAL DETAILS <span className="text-slate-400 font-normal normal-case ml-1">(optional, up to 3)</span>
                </p>
                <p className="text-[12px] text-slate-500 mt-1">
                  Add custom sections like ingredients, storage instructions, allergen info, or anything your customers should know.
                </p>
              </div>

              {additionalSections.map((section, index) => (
                <div key={section.id} className="border border-[#e5e2db] rounded-xl overflow-hidden bg-[#fdfaf5]">
                  <div className="px-3 py-2.5 flex items-center justify-between border-b border-[#e5e2db]">
                    <div className="flex items-center gap-3 flex-1">
                      <GripVertical size={14} className="text-slate-300 cursor-grab shrink-0" />
                      <div className="w-5 h-5 bg-slate-900 text-white rounded-full flex items-center justify-center text-[10px] font-bold shrink-0">
                        {index + 1}
                      </div>
                      <input
                        type="text"
                        value={section.title}
                        onChange={(e) => updateSection(section.id, 'title', e.target.value)}
                        placeholder="Section heading (e.g. Storage instructions)"
                        className="bg-transparent border-none outline-none text-sm font-semibold text-slate-600 placeholder:text-slate-400 w-full"
                      />
                    </div>
                    <button
                      onClick={() => removeSection(section.id)}
                      className="text-slate-400 hover:text-red-500 shrink-0 ml-2"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <div className="p-3 bg-[#fdfaf5]">
                    <textarea
                      value={section.content}
                      onChange={(e) => updateSection(section.id, 'content', e.target.value)}
                      placeholder="What should customers know? Keep it short and clear."
                      className="w-full h-20 resize-none border border-slate-300 rounded-lg p-2.5 text-sm outline-none focus:border-blue-500 bg-white"
                    />
                  </div>
                </div>
              ))}

              {additionalSections.length < 3 && (
                <button
                  onClick={addSection}
                  className="w-full py-3 border border-dashed border-slate-300 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-50 flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Plus size={16} /> Add another section
                </button>
              )}
            </div>
          </div>
        </RightSidebarFilter>
      )}

      <DigitalStoreActionBar
        status={
          selectedIds.length > 0 ? (
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-full">
                {selectedIds.length} Product{selectedIds.length !== 1 ? "s" : ""} Selected
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-600">
                Catalog: <strong className="text-slate-800">{filtered.length}</strong> items
              </span>
              <span className="text-xs text-slate-400 hidden sm:inline">•</span>
              <span className="text-xs text-emerald-600 font-medium hidden sm:inline">
                {products.filter(p => p.visibleOnApp).length} online
              </span>
            </div>
          )
        }
      >
        {selectedIds.length > 0 ? (
          <>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="text-xs font-medium text-slate-400 hover:text-slate-600 px-2.5 py-1.5 transition-colors cursor-pointer"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => bulkToggleVisibility(false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <EyeOff size={13} /> Hide from App
            </button>
            <button
              type="button"
              onClick={() => bulkToggleVisibility(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer"
            >
              <Eye size={13} /> Show on App
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => loadProducts(page)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <RefreshCw size={13} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => navigate("/product/add")}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-semibold shadow-xs transition-colors cursor-pointer"
            >
              <Plus size={14} />
              <span>Add Product</span>
            </button>
          </>
        )}
      </DigitalStoreActionBar>
    </div>
  );
};

export default ProductDashboard;
