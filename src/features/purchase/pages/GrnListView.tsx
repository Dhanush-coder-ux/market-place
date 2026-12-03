import { useState, useEffect, useMemo, useCallback } from "react";
import {
  Eye, Search, SlidersHorizontal, Package,
  Calendar, Building2, FileText, LayoutGrid, List, ArrowRight, X,
  Copy, Check, Truck, RefreshCw
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useHeader } from "@/context/HeaderContext";

import { FloatingFormCard } from "@/components/common/FloatingFormCard";
import GrnHeader from "../components/GrnHeader";
import Input from "@/components/ui/Input";
import Loader from "@/components/common/Loader";
import { useApi } from "@/context/ApiContext";
import { ENDPOINTS, getShopId, SHOP_ID } from "@/services/endpoints";
import type { PurchaseRecord } from "@/types/api";
import { useInfiniteScroll } from "@/hooks/useInfiniteScroll";
import { PaginationFooter, PaginationCountPill } from "@/components/common/PaginationFooter";

type ViewMode = "grid" | "vertical";

/* ================= STATUS CONFIG ================= */
const STATUS_STYLES: Record<string, { dot: string; badge: string }> = {
  Completed: { dot: "bg-emerald-500", badge: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  Pending: { dot: "bg-amber-400", badge: "bg-amber-50 text-amber-700 border-amber-200" },
  Partial: { dot: "bg-blue-400", badge: "bg-blue-50 text-blue-700 border-blue-200" },
};
const defaultStyle = { dot: "bg-slate-400", badge: "bg-slate-50 text-slate-700 border-slate-200" };

const StatusBadge = ({ value }: { value: string }) => {
  const cfg = STATUS_STYLES[value] ?? defaultStyle;
  return (
    <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border select-none ${cfg.badge}`}>
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${cfg.dot}`} />
      {value || "Pending"}
    </div>
  );
};

const ProductPill = ({ name, qty }: { name: string; qty: number }) => (
  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 bg-zinc-50 border border-zinc-100 px-2.5 py-1 rounded-full whitespace-nowrap">
    {name}<span className="text-zinc-400 font-semibold tabular-nums">×{qty}</span>
  </span>
);

const CopyButton = ({ text }: { text: string }) => {
  const [copied, setCopied] = useState(false);
  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button
      onClick={handleCopy}
      className={`p-1 rounded-md transition-all ${copied ? "text-emerald-600 bg-emerald-50" : "text-zinc-400 hover:text-zinc-600 hover:bg-zinc-100"}`}
      title="Copy to clipboard"
    >
      {copied ? <Check size={12} /> : <Copy size={12} />}
    </button>
  );
};

// Map a PurchaseRecord to a display-friendly shape
const toGrnShape = (p: PurchaseRecord) => {
  const d = p.datas;
  const rawProds = ((p as any).products ?? d?.grn_products ?? d?.purchase_products ?? d?.products ?? []) as any[];
  const products = rawProds.map((r: any) => ({
    name: String(r.product_name ?? r.name ?? "Item"),
    ordered: Number(r.stocks ?? r.quantity ?? r.qty ?? 1),
    received: Number(r.received_stocks ?? r.received_qty ?? 0),
    quantity: Number(r.stocks ?? r.quantity ?? r.qty ?? 1) - Number(r.received_stocks ?? r.received_qty ?? 0),
    variants: Array.isArray(r.variants) ? r.variants.map((v: any) => ({
      id: v.id,
      name: v.name,
      buy_price: v.buy_price,
      sell_price: v.sell_price,
      stocks: v.stocks,
      batches: Array.isArray(v.batches) ? v.batches.map((b: any) => ({
        name: b.name,
        stocks: b.stocks ?? b.quantity ?? 1,
        expiry_date: b.expiry_date,
        manufacturing_date: b.manufacturing_date,
        serial_numbers: b.serial_numbers?.serial_numbers || b.serial_number?.serial_numbers || null,
      })) : []
    })) : undefined,
    batches: Array.isArray(r.batches) ? r.batches.map((b: any) => ({
      name: b.name,
      stocks: b.stocks ?? b.quantity ?? 1,
      expiry_date: b.expiry_date,
      manufacturing_date: b.manufacturing_date,
      serial_numbers: b.serial_numbers?.serial_numbers || b.serial_number?.serial_numbers || null,
    })) : undefined,
  }));
  let totalValue = Number(d?.total_value ?? d?.grand_total ?? d?.total_cost ?? 0);
  if (totalValue === 0 && products.length > 0) {
    totalValue = rawProds.reduce((sum: number, pr: any) => sum + (Number(pr.quantity ?? pr.qty ?? pr.stocks ?? 1) * Number(pr.buy_price ?? 0)), 0);
  }

  return {
    id: p.id,
    poReference: String(d?.po_reference ?? d?.reference ?? p.id.slice(0, 8)),
    supplier: String(d?.supplier ?? d?.supplier_name ?? "—"),
    date: String(d?.receipt_date ?? d?.purchase_date ?? p.date ?? "—"),
    status: String(d?.status ?? "Pending"),
    itemsCount: products.reduce((s: number, i: any) => s + i.quantity, 0),
    totalValue,
    products,
  };
};

/* ================= GRID CARD ================= */
const GridCard = ({ row, selected, onClick }: { row: ReturnType<typeof toGrnShape>; selected?: boolean; onClick: () => void }) => (
  <div onClick={onClick} className={`rounded-lg border shadow-sm overflow-hidden flex flex-col cursor-pointer transition-all ${selected ? "bg-blue-50 border-blue-400 ring-2 ring-blue-500/20" : "bg-white border-zinc-200 hover:-translate-y-0.5 hover:shadow-md"}`}>
    <div className="px-4 py-3.5 border-b border-zinc-100 bg-zinc-50/50 flex items-center justify-between gap-3">
      <div className="flex items-center gap-2 min-w-0">
        <div className="w-7 h-7 rounded-md bg-blue-50 flex items-center justify-center shrink-0">
          <FileText size={13} className="text-blue-600" />
        </div>
        <span className="text-sm font-semibold text-zinc-800 truncate">{row.poReference}</span>
        <CopyButton text={row.poReference} />
      </div>
      <StatusBadge value={row.status} />
    </div>
    <div className="px-4 py-3.5 grid grid-cols-2 gap-3 border-b border-zinc-100">
      <div className="flex items-start gap-2">
        <Building2 size={13} className="text-zinc-400 mt-0.5 shrink-0" />
        <div className="min-w-0">
          <p className="text-[10px] font-semibold   text-zinc-400 mb-0.5">Supplier</p>
          <p className="text-sm font-medium text-zinc-700 truncate">{row.supplier}</p>
        </div>
      </div>
      <div className="flex items-start gap-2">
        <Calendar size={13} className="text-zinc-400 mt-0.5 shrink-0" />
        <div>
          <p className="text-[10px] font-semibold   text-zinc-400 mb-0.5">Date</p>
          <p className="text-sm font-medium text-zinc-700">{row.date}</p>
        </div>
      </div>
    </div>
    <div className="px-4 py-3.5 flex-1 bg-zinc-50/30">
      <div className="flex items-center justify-between mb-2.5">
        <div className="flex items-center gap-1.5">
          <Package size={13} className="text-zinc-400" />
          <span className="text-[10px] font-semibold   text-zinc-400">Products</span>
        </div>
        <span className="text-[10px] font-semibold text-zinc-500 bg-zinc-100 px-2 py-0.5 rounded-full">
          {row.products.length} types
        </span>
      </div>
      <div className="max-h-[90px] overflow-y-auto pr-1 space-y-2">
        {row.products.map((p, i) => (
          <div key={i} className="flex items-center justify-between text-sm">
            <div className="flex flex-col min-w-0">
              <span className="text-zinc-600 truncate pr-2">{p.name}</span>
              <span className="text-[9px] text-zinc-400 font-medium italic">Ordered: {p.ordered} | Recv: {p.received}</span>
            </div>
            <span className={`shrink-0 text-xs font-semibold tabular-nums px-2 py-0.5 rounded-md shadow-sm border ${p.quantity > 0 ? 'text-blue-600 bg-blue-50 border-blue-100' : 'text-zinc-400 bg-white border-zinc-100'}`}>
              {p.quantity} left
            </span>
          </div>
        ))}
        {row.products.length === 0 && <p className="text-xs text-zinc-400">No items</p>}
      </div>
    </div>
    <div className="px-4 py-3.5 border-t border-zinc-100 flex items-center justify-between bg-white">
      <div className="flex gap-5">
        <div>
          <p className="text-[10px] font-semibold   text-zinc-400 mb-0.5">Total Value</p>
          <p className="text-base font-semibold text-zinc-900 tabular-nums">₹{row.totalValue.toLocaleString()}</p>
        </div>
        <div>
          <p className="text-[10px] font-semibold   text-zinc-400 mb-0.5">Remaining Qty</p>
          <p className="text-base font-semibold text-blue-600 tabular-nums">{row.itemsCount}</p>
        </div>
      </div>
      <div className="flex items-center gap-1">
        <button onClick={(e) => { e.stopPropagation(); onClick(); }} className={`w-8 h-8 flex items-center justify-center rounded-lg transition-all ${selected ? "text-blue-600 bg-white shadow-sm" : "text-zinc-400 hover:text-blue-600 hover:bg-blue-50"}`}>
          <ArrowRight size={15} className={selected ? "rotate-90" : ""} />
        </button>
      </div>
    </div>
  </div>
);

/* ================= VERTICAL TABLE ================= */
const VerticalTable = ({ data, selectedId, onClick }: { data: ReturnType<typeof toGrnShape>[]; selectedId: string | null; onClick: (row: any) => void }) => (
  <div className="bg-white rounded-lg border border-zinc-200 shadow-sm overflow-hidden">
    <div className="overflow-x-auto pf-scroll">
      <table className="w-full text-left border-collapse whitespace-nowrap">
        <thead>
          <tr className="bg-slate-50/50 border-b border-zinc-200">
            {["PO Ref", "Supplier", "Date", "Products", "Status", "Total Qty", "Total Value", ""].map((h) => (
              <th key={h} className={`px-6 py-5 text-[11px] font-black text-zinc-500 tracking-tight ${h === "Total Qty" || h === "Total Value" ? "text-right" : ""}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100">
          {data.map((row) => {
            const isSelected = selectedId === row.id;
            return (
            <tr key={row.id} onClick={() => onClick(row)} className={`cursor-pointer transition-colors ${isSelected ? "bg-blue-50 border-l-2 border-l-blue-500" : "hover:bg-zinc-50/60"}`}>
              <td className="px-6 py-5">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-md bg-blue-50 flex items-center justify-center shrink-0"><FileText size={14} className="text-blue-600" /></div>
                  <span className="text-[13px] font-black text-slate-800">{row.poReference}</span>
                  <CopyButton text={row.poReference} />
                </div>
              </td>
              <td className="px-6 py-5 text-[13px] font-semibold text-slate-700">{row.supplier}</td>
              <td className="px-6 py-5 text-[13px] text-slate-600 font-medium">{row.date}</td>
              <td className="px-6 py-5 max-w-[280px]">
                <div className="flex flex-wrap gap-1.5">
                  {row.products.slice(0, 2).map((p, i) => <ProductPill key={i} name={p.name} qty={p.quantity} />)}
                  {row.products.length > 2 && <span className="text-[10px] font-black text-slate-500 bg-slate-100 px-2.5 py-1 rounded-full border border-slate-200">+{row.products.length - 2} more</span>}
                </div>
              </td>
              <td className="px-6 py-5"><StatusBadge value={row.status} /></td>
              <td className="px-6 py-5 text-right text-[13px] font-black text-slate-800 tabular-nums">{row.itemsCount}</td>
              <td className="px-6 py-5 text-right text-[15px] font-black text-blue-600 tabular-nums">₹{row.totalValue.toLocaleString()}</td>
              <td className="px-6 py-5 text-right">
                <ArrowRight size={15} className={`transition-all duration-200 ${isSelected ? "text-blue-500 rotate-90" : "text-zinc-300 hover:text-blue-500"}`} />
              </td>
            </tr>
          )})}
        </tbody>
      </table>
    </div>
  </div>
);

/* ================= MAIN COMPONENT ================= */
const GRNCardView = () => {
  const navigate = useNavigate();
  const { getData, error, clearError } = useApi();
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>(() => (typeof window !== "undefined" && window.innerWidth < 768 ? "grid" : "vertical"));
  const [selectedGRN, setSelectedGRN] = useState<ReturnType<typeof toGrnShape> | null>(null);
  const [viewingGRN, setViewingGRN] = useState<ReturnType<typeof toGrnShape> | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const { setActions, setBottomActions } = useHeader();

  const handleRefresh = useCallback(() => {
    setIsRefreshing(true);
    window.dispatchEvent(new CustomEvent('clear-api-cache'));
    setRefreshKey(prev => prev + 1);
    setTimeout(() => setIsRefreshing(false), 800);
  }, []);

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
      </div>
    );
    return () => setActions(null);
  }, [setActions, isRefreshing, handleRefresh]);

  const handleReceive = (id: string) => {
    navigate(`/po-grn/update?poId=${id}`);
  };

  const fetchPage = useCallback(async (limit: number, offset: number) => {
    const targetShopId = getShopId() || SHOP_ID;
    const res = await getData(ENDPOINTS.PURCHASES, {
      view: "PO_VIEW",
      shop_id: targetShopId,
      limit: limit.toString(),
      offset: offset.toString(),
      include_meta: "true",
    });
    let items: PurchaseRecord[] = [];
    let total = 0;
    if (res) {
      const raw = res.data;
      items = Array.isArray(raw) ? raw : (raw?.purchases ?? raw?.datas ?? (raw ? [raw] : []));
      total = raw?.total_count ?? raw?.total ?? 0;
    }
    return {
      items: items.filter(Boolean),
      hasMore: total > 0 ? items.length === limit && (offset * limit) < total : items.length === limit,
      total,
    };
  }, [getData]);

  const infiniteFilters = useMemo(() => ({ refreshKey }), [refreshKey]);

  const {
    items: purchases,
    loading,
    loadingMore,
    hasMore,
    loadMore,
    totalCount,
    lastElementRef,
  } = useInfiniteScroll<PurchaseRecord, typeof infiniteFilters>({
    fetchPage,
    filters: infiniteFilters,
    limit: 100,
  });

  useEffect(() => {
    if (selectedGRN) {
      setBottomActions(
        <div className="flex flex-wrap items-center justify-between gap-2 w-full animate-in fade-in slide-in-from-right-4 duration-300">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className="w-7 h-7 rounded-md bg-blue-500 text-white flex items-center justify-center text-[10px] font-black shrink-0">
              <FileText size={14} />
            </div>
            <div>
              <p className="text-[12px] font-bold text-slate-800 leading-tight">{selectedGRN.poReference}</p>
              <p className="text-[10px] font-semibold text-slate-400 font-mono">{selectedGRN.supplier}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              onClick={() => setSelectedGRN(null)}
              className="h-8 px-3 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-500 font-semibold text-[11px] transition-colors"
            >
              Deselect
            </button>
            {(selectedGRN.status === "Pending" || selectedGRN.status === "Partial") && (
              <button
                onClick={() => handleReceive(selectedGRN.id)}
                className="h-8 px-3 rounded-md border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold text-[11px] transition-colors flex items-center gap-1.5"
              >
                <Truck size={13} />
                Receive Items
              </button>
            )}
            <button
              onClick={() => setViewingGRN(selectedGRN)}
              className="h-8 px-4 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-semibold text-[11px] transition-colors flex items-center gap-1.5"
            >
              <Eye size={13} />
              View Details
            </button>
          </div>
        </div>
      );
    } else {
      setBottomActions(null);
    }
  }, [selectedGRN, setBottomActions, handleReceive]);

  const records = purchases.map(toGrnShape);

  const grnStats = useMemo(() => {
    const totalOrders = purchases.length;
    const pendingDeliveries = records.filter(r => r.status === "Pending").length;
    const partiallyReceived = records.filter(r => r.status === "Partial").length;
    const receivedValue = records.reduce((sum, r) => sum + r.totalValue, 0);
    return { totalOrders, pendingDeliveries, partiallyReceived, receivedValue };
  }, [purchases, records]);

  const filtered = records.filter((r) =>
    r.poReference.toLowerCase().includes(search.toLowerCase()) ||
    r.supplier.toLowerCase().includes(search.toLowerCase()) ||
    r.products.some((p) => p.name.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <>
      <div className="space-y-5 pb-12">
        <GrnHeader stats={grnStats} />

        {error && (
          <div className="flex items-center justify-between gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">
            <span>{error}</span>
            <button onClick={clearError}><X size={14} /></button>
          </div>
        )}

        <div className="bg-white px-4 py-3.5 rounded-lg border border-zinc-200 shadow-sm flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative flex-1 max-w-sm">
            <Input leftIcon={<Search size={14} className="text-zinc-400" />} placeholder="Search PO, supplier, product…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <button className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-zinc-600 bg-white border border-zinc-200 rounded-lg hover:bg-zinc-50 transition-all shadow-sm whitespace-nowrap">
            <SlidersHorizontal size={14} className="text-zinc-400" /> Filters
          </button>
          {search && <span className="self-center text-xs font-medium text-zinc-400 px-3 py-1 bg-zinc-100 rounded-full whitespace-nowrap">{filtered.length} {filtered.length === 1 ? "result" : "results"}</span>}
          <div className="flex-1" />
          {(!loading || purchases.length > 0) && (
            <PaginationCountPill
              loadedCount={purchases.length}
              totalCount={Math.max(purchases.length, totalCount || purchases.length)}
              filteredCount={filtered.length}
              isFilteredNarrowed={filtered.length !== purchases.length}
              itemLabel="POs"
              icon={<FileText size={13} className="text-slate-500 shrink-0" />}
            />
          )}
          <div className="inline-flex items-center bg-zinc-100 rounded-lg p-0.5 gap-0.5">
            {([["grid", LayoutGrid], ["vertical", List]] as const).map(([mode, Icon]) => (
              <button key={mode} onClick={() => setViewMode(mode as ViewMode)} className={`flex items-center justify-center w-8 h-8 rounded-md transition-all ${viewMode === mode ? "bg-white shadow-sm text-blue-600 border border-zinc-200" : "text-zinc-400 hover:text-zinc-600"}`}>
                <Icon size={13} />
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="py-12"><Loader /></div>
        ) : filtered.length === 0 ? (
          <div className="py-20 text-center bg-white border border-dashed border-zinc-200 rounded-lg">
            <Search size={28} className="mx-auto mb-3 text-zinc-300" />
            <p className="text-sm font-medium text-zinc-600">No GRN records found</p>
          </div>
        ) : viewMode === "grid" ? (
          <div className="bg-white border border-zinc-200 rounded-lg overflow-hidden shadow-sm">
            <div className="p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {filtered.map((row) => (
                <GridCard
                  key={row.id}
                  row={row}
                  selected={selectedGRN?.id === row.id}
                  onClick={() => setSelectedGRN(prev => prev?.id === row.id ? null : row)}
                />
              ))}
            </div>
            <div ref={lastElementRef} className="h-4 w-full" />
            <PaginationFooter
              loadedCount={purchases.length}
              totalCount={Math.max(purchases.length, totalCount || purchases.length)}
              filteredCount={filtered.length}
              isFilteredNarrowed={filtered.length !== purchases.length}
              itemLabel="POs"
              hasMore={hasMore}
              loadingMore={loadingMore}
              onLoadMore={loadMore}
            />
          </div>
        ) : (
          <div className="bg-white border border-zinc-200 rounded-lg overflow-hidden shadow-sm">
            <VerticalTable
              data={filtered}
              selectedId={selectedGRN?.id || null}
              onClick={(row) => setSelectedGRN(prev => prev?.id === row.id ? null : row)}
            />
            <div ref={lastElementRef} className="h-4 w-full" />
            <PaginationFooter
              loadedCount={purchases.length}
              totalCount={Math.max(purchases.length, totalCount || purchases.length)}
              filteredCount={filtered.length}
              isFilteredNarrowed={filtered.length !== purchases.length}
              itemLabel="POs"
              hasMore={hasMore}
              loadingMore={loadingMore}
              onLoadMore={loadMore}
            />
          </div>
        )}
      </div>

      <FloatingFormCard isOpen={!!viewingGRN} onClose={() => setViewingGRN(null)} title={viewingGRN ? `GRN Details: ${viewingGRN.poReference}` : "Details"} maxWidth="max-w-2xl">
        {viewingGRN && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 bg-zinc-50 p-4 rounded-lg border border-zinc-100">
              {[["Supplier", viewingGRN.supplier], ["Date", viewingGRN.date], ["Status", viewingGRN.status], ["Total Value", `₹${viewingGRN.totalValue.toLocaleString()}`]].map(([label, value]) => (
                <div key={label}><p className="text-[10px] font-bold   text-zinc-400 mb-1">{label}</p><p className="text-sm font-semibold text-zinc-800">{value}</p></div>
              ))}
            </div>
            <div>
              <div className="flex items-center gap-2 mb-3 border-b border-zinc-100 pb-2">
                <Package size={16} className="text-zinc-400" />
                <h3 className="heading-label text-zinc-800">Pending / Remaining Items</h3>
                <span className="text-xs font-semibold text-zinc-500 bg-zinc-100 px-2 py-0.5 rounded-full ml-auto">{viewingGRN.itemsCount} Remaining Units</span>
              </div>
              <div className="space-y-2 max-h-[40vh] overflow-y-auto pr-2">
                {viewingGRN.products.length === 0
                  ? <p className="text-sm text-zinc-400 text-center py-4">No items recorded</p>
                  : viewingGRN.products.map((product: any, idx: number) => (
                    <div key={idx} className="flex flex-col p-3 rounded-lg border border-zinc-200 bg-white shadow-sm hover:border-blue-200 transition-colors">
                      <div className="flex items-start justify-between mb-3 border-b border-zinc-50 pb-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-zinc-800">{product.name}</span>
                            {product.barcode && <span className="text-[10px] font-mono text-zinc-500 bg-zinc-100 border border-zinc-200 px-1.5 py-0.5 rounded">{product.barcode}</span>}
                          </div>
                          {product.category && <p className="text-[11px] font-medium text-zinc-500 mt-0.5">{product.category}</p>}
                        </div>
                        <div className="text-right flex flex-col items-end">
                          <span className="text-sm font-bold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-md border border-blue-100 shadow-sm mb-1.5">
                            × {product.quantity}
                          </span>
                          {(product.buy_price !== undefined || product.sell_price !== undefined) && (
                            <div className="text-[10px] font-medium text-zinc-500 flex flex-col items-end gap-0.5">
                              {product.buy_price !== undefined && <span>Buy: ₹{product.buy_price}</span>}
                              {product.sell_price !== undefined && <span className="text-emerald-600">Sell: ₹{product.sell_price}</span>}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Render Variants */}
                      {product.variants && product.variants.length > 0 && (
                        <div className="mt-2 space-y-3 pl-3 border-l-2 border-zinc-100">
                          {product.variants.map((variant: any, vIdx: number) => (
                            <div key={vIdx} className="space-y-2">
                              <div className="flex items-start justify-between">
                                <div className="flex items-center gap-2">
                                  <div className="w-1.5 h-1.5 rounded-full bg-blue-400" />
                                  <span className="text-xs font-bold text-zinc-600">{variant.name}</span>
                                </div>
                                <div className="text-right flex flex-col items-end">
                                  {(variant.buy_price !== undefined || variant.sell_price !== undefined) && (
                                    <div className="text-[9px] font-medium text-zinc-500 flex flex-col items-end gap-0.5">
                                      {variant.buy_price !== undefined && <span>Buy: ₹{variant.buy_price}</span>}
                                      {variant.sell_price !== undefined && <span className="text-emerald-600">Sell: ₹{variant.sell_price}</span>}
                                    </div>
                                  )}
                                </div>
                              </div>

                              {/* Variant Batches */}
                              {variant.batches && variant.batches.length > 0 && (
                                <div className="grid grid-cols-1 gap-2 pl-4">
                                  {variant.batches.map((batch: any, bIdx: number) => (
                                    <div key={bIdx} className="p-2 bg-zinc-50 rounded border border-zinc-100">
                                      <div className="flex justify-between items-center mb-1">
                                        <span className="text-xs font-semibold text-zinc-700">{batch.name}</span>
                                        <span className="text-[10px] font-bold text-zinc-500">Qty: {batch.stocks}</span>
                                      </div>
                                      {(batch.expiry_date || batch.manufacturing_date) && (
                                        <div className="flex items-center gap-3 text-[9px] text-zinc-400 mt-0.5">
                                          {batch.manufacturing_date && <span>MFG: {new Date(batch.manufacturing_date).toLocaleDateString()}</span>}
                                          {batch.expiry_date && <span>EXP: {new Date(batch.expiry_date).toLocaleDateString()}</span>}
                                        </div>
                                      )}
                                      {batch.serial_numbers && batch.serial_numbers.length > 0 && (
                                        <div className="flex flex-wrap gap-1 mt-1.5">
                                          {batch.serial_numbers.map((sn: any, snIdx: number) => (
                                            <span key={snIdx} className="text-[9px] font-mono bg-white border border-zinc-200 px-1.5 py-0.5 rounded text-zinc-500">
                                              {typeof sn === 'object' ? ((sn as any).name || (sn as any).id) : sn}
                                            </span>
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Render Product Level Batches (if no variants) */}
                      {(!product.variants || product.variants.length === 0) && product.batches && product.batches.length > 0 && (
                        <div className="mt-2 grid grid-cols-1 gap-2 pl-3 border-l-2 border-zinc-100">
                          {product.batches.map((batch: any, bIdx: number) => (
                            <div key={bIdx} className="p-2 bg-zinc-50 rounded border border-zinc-100">
                              <div className="flex justify-between items-center mb-1">
                                <span className="text-xs font-semibold text-zinc-700">{batch.name}</span>
                                <span className="text-[10px] font-bold text-zinc-500">Qty: {batch.stocks}</span>
                              </div>
                              {(batch.expiry_date || batch.manufacturing_date) && (
                                <div className="flex items-center gap-3 text-[9px] text-zinc-400 mt-0.5">
                                  {batch.manufacturing_date && <span>MFG: {new Date(batch.manufacturing_date).toLocaleDateString()}</span>}
                                  {batch.expiry_date && <span>EXP: {new Date(batch.expiry_date).toLocaleDateString()}</span>}
                                </div>
                              )}
                              {batch.serial_numbers && batch.serial_numbers.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1.5">
                                  {batch.serial_numbers.map((sn: any, snIdx: number) => (
                                    <span key={snIdx} className="text-[9px] font-mono bg-white border border-zinc-200 px-1.5 py-0.5 rounded text-zinc-500">
                                      {typeof sn === 'object' ? ((sn as any).name || (sn as any).id) : sn}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
              </div>
            </div>
            <div className="flex justify-end gap-3 pt-4 border-t border-zinc-100">
              {(viewingGRN.status === "Pending" || viewingGRN.status === "Partial") && (
                <button
                  onClick={() => handleReceive(viewingGRN.id)}
                  className="flex items-center gap-2 px-4 py-2 text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm transition-all"
                >
                  <Truck size={16} />
                  Continue Receipt
                </button>
              )}
              <button onClick={() => setViewingGRN(null)} className="px-4 py-2 text-sm font-semibold text-zinc-600 bg-white border border-zinc-200 hover:bg-zinc-50 rounded-lg transition-colors">Close</button>
            </div>
          </div>
        )}
      </FloatingFormCard>
    </>
  );
};

export default GRNCardView;
