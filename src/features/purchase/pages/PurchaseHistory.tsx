import { useState, useEffect, useMemo, useCallback } from "react";
import {
  Calendar,
  Building2,
  Package,
  ChevronRight,
  ReceiptText,
  LayoutGrid,
  List,
  ExternalLink,
  Filter,
  Eye,
  Pencil,
  MoreVertical,
  Printer,
  XCircle,
  Trash2,
  RotateCw,
  RotateCcw,
  Banknote
} from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { useHeader } from "@/context/HeaderContext";
import { useBusinessApi } from "@/context/BusinessApiContext";
import { useApi } from "@/context/ApiContext";
import { useToast } from "@/context/ToastContext";
import { RightSidebarFilter } from "@/components/common/RightSidebarFilter";
import { ReusableSelect } from "@/components/ui/ReusableSelect";
import { GroupedItemsDrawer } from "@/components/common/HistoryTables";
import { StatCard } from "@/components/common/StatsCard";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { AntBadge, PaymentStatusBadge } from "@/components/ui/AntBadge";
import type { PurchaseRecord } from "@/types/api";
import { ENDPOINTS, getShopId, SHOP_ID } from "@/services/endpoints";
import { useInfiniteScroll } from "@/hooks/useInfiniteScroll";
import SkeletonLoader from "@/components/common/SkeletonLoader";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { GradientButton, SearchBar, Button } from "@/components/ui";
import { PaginationFooter } from "@/components/common/PaginationFooter";
import { SupplierRecordPaymentModal } from "@/features/supplier/components/SupplierRecordPaymentModal";
import { PurchaseReturnDialog } from "./PurchaseDetail";


/* ================= TYPES ================= */
export interface ProductItem {
  name: string;
  id?: string;
  quantity: number;
  stocks?: number;
  stocks_before?: number;
  buy_price?: number;
  sell_price?: number;
  barcode?: string;
  category?: string;
  gst?: number;
  storage_location?: string;
  has_batch?: boolean;
  has_serialno?: boolean;
  has_variant?: boolean;
  is_variant?: boolean;
  variants?: {
    id: string;
    name: string;
    buy_price?: number;
    sell_price?: number;
    stocks?: number;
    stocks_before?: number;
    batches: {
      name: string;
      stocks: number;
      expiry_date?: string;
      manufacturing_date?: string;
      serial_numbers?: string[];
    }[];
    serials?: {
      id: string;
      serial_numbers: string[];
    }[];
  }[];
  batches?: {
    name: string;
    stocks: number;
    expiry_date?: string;
    manufacturing_date?: string;
    serial_numbers?: string[];
  }[];
  serials?: {
    id: string;
    serial_numbers: string[];
  }[];
  variant?: any;
  batch?: any;
  serial_info?: any;
  stocks_added?: number;
  received_stocks?: number;
}

export type PurchaseType = "Purchase" | "PO Purchase" | "Production" | "Purchase Return";

export interface DirectPurchaseData {
  id: string;
  poNumber: string;
  systemId?: string;
  totoalItems: number;
  date: string;
  time: string;
  vendor: string;
  products: ProductItem[];

  total_cost: number;
  purchaseType: PurchaseType;
  paymentMethod?: string;
  supplierId?: string;
  charges?: {
    other: number;
    transport: number;
  };
  storage_location?: string;
  paid_amount?: number;
  outstanding?: number;
  grand_total?: number;
  additional_charges_total?: number;
  status?: string;
  payment_status?: string;
  version?: string;
  returns?: any[];
  refund_amount?: number;
  notes?: string;
  calculation_infos?: any;
  gst_infos?: any;
  gst_type?: string;
}

type ViewMode = "grid" | "horizontal" | "vertical";

export function parseGst(val: any): number {
  if (val === undefined || val === null) return 0;
  if (typeof val === "number") return val;
  const str = String(val).replace("%", "").trim();
  const num = parseFloat(str);
  return isNaN(num) ? 0 : num;
}

export function toDisplayData(p: PurchaseRecord): DirectPurchaseData {
  const d2 = (p.datas ? (typeof p.datas === "string" ? JSON.parse(p.datas) : p.datas) : p) as any;
  const products = ((p as any).items ?? (p as any).products ?? d2?.products ?? d2?.purchase_products ?? d2?.grn_products ?? d2?.finished_products) as any[] | undefined;
  const dateRaw = String(d2?.purchaseDetails?.date ?? d2?.purchase_date ?? d2?.production_date ?? d2?.receipt_date ?? d2?.adjusted_date ?? (p as any).date ?? (p as any).purchase_date ?? "");
  const createdRaw = String((p as any).created_at ?? d2?.created_at ?? (p as any).createdAt ?? d2?.createdAt ?? (p as any).history?.[0]?.date ?? (p as any).history?.[(p as any).history?.length - 1]?.date ?? (p as any).updated_at ?? d2?.updated_at ?? "");

  let dateObj = new Date();
  let timeObj: Date | null = null;

  if (dateRaw && dateRaw !== "undefined" && dateRaw !== "null" && dateRaw !== "—") {
    const rawNoSpace = dateRaw.trim().replace(" ", "T");
    const parsedDate = new Date(rawNoSpace.includes("T") ? rawNoSpace : rawNoSpace + "T00:00:00");
    if (!isNaN(parsedDate.getTime())) {
      dateObj = parsedDate;
      if (parsedDate.getHours() !== 0 || parsedDate.getMinutes() !== 0 || parsedDate.getSeconds() !== 0) {
        timeObj = parsedDate;
      }
    }
  }

  if (!timeObj && createdRaw && createdRaw !== "undefined" && createdRaw !== "null" && createdRaw !== "—") {
    let cleanCreated = createdRaw.trim().replace(" ", "T");
    if (!cleanCreated.endsWith("Z") && !cleanCreated.includes("+") && !/[0-9]-[0-9]{2}:[0-9]{2}$/.test(cleanCreated)) {
      cleanCreated = cleanCreated + "Z";
    }
    const parsedCreated = new Date(cleanCreated);
    if (!isNaN(parsedCreated.getTime())) {
      timeObj = parsedCreated;
      if (!dateRaw || dateRaw === "undefined" || dateRaw === "null" || dateRaw === "—") {
        dateObj = parsedCreated;
      }
    } else {
      const fallbackCreated = new Date(createdRaw);
      if (!isNaN(fallbackCreated.getTime())) {
        timeObj = fallbackCreated;
      }
    }
  }

  if (!timeObj) {
    timeObj = dateObj;
  }

  const typeMap: Record<string, PurchaseType> = {
    DIRECT: "Purchase",
    PO_CREATE: "PO Purchase",
    PO_UPDATE: "PO Purchase",
    PRODUCTION: "Production",
    PURCHASE_RETURN: "Purchase Return",
  };

  // Try to find the vendor name from various possible fields
  const vendorObj = (p as any).supplier;
  let vendorName = d2?.supplier_name ?? d2?.purchaseDetails?.supplier_name ?? vendorObj?.supplier_name ?? vendorObj?.name ?? d2?.supplier ?? "—";
  if (typeof vendorName === 'object') {
    vendorName = (vendorName as any).supplier_name || (vendorName as any).name || "—";
  }

  const otherCharge = Number(
    (p as any).charges_infos?.other_charge ??
    (p as any).other_charges ??
    p.additional_charges?.other_charge ??
    d2?.other_charges ??
    d2?.charges?.other ??
    0
  );

  const transportCharge = Number(
    (p as any).charges_infos?.transport_charge ??
    (p as any).transport_charge ??
    p.additional_charges?.delivery_charge ??
    d2?.transport_charge ??
    d2?.charges?.transport ??
    0
  );

  const gstTypeStr = String(
    (p as any).gst_infos?.type ||
    (p as any).gst_type ||
    (p as any).calculation_infos?.gst_type ||
    (p as any).calculations?.gst_type ||
    d2?.gst_infos?.type ||
    d2?.gst_type ||
    d2?.calculation_infos?.gst_type ||
    d2?.calculations?.gst_type ||
    "EXCLUSIVE"
  ).toUpperCase();
  const isGstInclusive = gstTypeStr === "INCLUSIVE";

  const prods = (products ?? []);
  let computedSubtotal = 0;
  let computedGst = 0;
  prods.forEach((pr: any) => {
    const qty = Number(pr.stocks_infos?.stocks ?? pr.stocks ?? pr.received_stocks ?? pr.received_qty ?? pr.quantity ?? pr.qty ?? pr.stocks_added ?? 1);
    const price = Number(pr.pricing_infos?.[0]?.buy_price ?? pr.buy_price ?? 0);
    const gstPercent = parseGst(pr.gst || pr.datas?.gst || pr.taxGst || pr.tax_gst || 0);
    if (isGstInclusive) {
      let unitPriceIncl = price * (1 + gstPercent / 100);
      if (Math.abs(unitPriceIncl - Math.round(unitPriceIncl)) < 0.01) {
        unitPriceIncl = Math.round(unitPriceIncl);
      }
      const lineTotal = Math.round(qty * unitPriceIncl * 100) / 100;
      const lineTaxable = gstPercent > 0 ? Math.round((lineTotal / (1 + gstPercent / 100)) * 100) / 100 : lineTotal;
      const lineGst = Math.round((lineTotal - lineTaxable) * 100) / 100;
      computedSubtotal += lineTaxable;
      computedGst += lineGst;
    } else {
      const lineTaxable = Math.round(qty * price * 100) / 100;
      const lineGst = gstPercent > 0 ? Math.round((lineTaxable * (gstPercent / 100)) * 100) / 100 : 0;
      computedSubtotal += lineTaxable;
      computedGst += lineGst;
    }
  });

  const subtotal = (p as any).item_infos?.total_pur_cost ?? computedSubtotal;
  const totalGst = (p as any).item_infos?.total_gst_amount ?? computedGst;

  const totalCost = (p as any).total_cost ?? (subtotal + totalGst);
  const additionalChargesTotal = otherCharge + transportCharge;
  const grandTotal = totalCost;

  const totoalItems = (p as any).item_infos?.total_pur_items ?? (p as any).total_items;

  const paymentsList = Array.isArray((p as any).payment_infos) ? (p as any).payment_infos : [];
  const sumFromPayments = paymentsList.reduce((acc: number, cur: any) => acc + (Number(cur?.amount) || 0), 0);
  const paidAmount = paymentsList.length > 0
    ? sumFromPayments
    : ((p as any).paid_amount !== undefined && (p as any).paid_amount !== null
        ? Number((p as any).paid_amount)
        : Number(d2?.payment?.amountPaid ?? d2?.payment_info?.amountPaid ?? d2?.paid_amount ?? 0));
  const outstanding = (p as any).outstanding_amount !== undefined && (p as any).outstanding_amount !== null
    ? Number((p as any).outstanding_amount)
    : Math.max(0, grandTotal - paidAmount);

  return {
    id: p.id || (p as any).purchase_id || "",
    poNumber: d2?.purchaseDetails?.invoiceNo || (p as any).invoice_no || ((p as any).ui_id ? String((p as any).ui_id) : p.id?.slice(0, 8).toUpperCase() ?? "PO"),
    systemId: (p as any).ui_id ? String((p as any).ui_id) : "",
    date: dateObj.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }),
    time: timeObj.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }),
    vendor: String(vendorName),
    supplierId: String((p as any).supplier_id ?? vendorObj?.supplier_id ?? vendorObj?.id ?? d2?.supplier_id ?? d2?.supplier?.supplier_id ?? d2?.supplierDetails?.id ?? ""),
    totoalItems: totoalItems,
    version: (p as any).version || d2?.version || "v1",
    products: (products ?? []).map((pr: any) => {
      const pBuyPrice = pr.pricing_infos?.[0]?.buy_price ?? pr.buy_price;
      const pSellPrice = pr.pricing_infos?.[0]?.sell_price ?? pr.sell_price;
      const pStorage = pr.storage_location_infos?.name ?? pr.storage_locations?.[0]?.name ?? pr.storage_location ?? pr.datas?.storage_location;

      return {
        id: pr.id || pr.purchase_item_id || "",
        name: String(pr.name ?? pr.product_name ?? pr.product_id ?? "Item"),
        quantity: Number(pr.stocks_infos?.stocks ?? pr.stocks ?? pr.received_stocks ?? pr.received_qty ?? pr.quantity ?? pr.qty ?? pr.stocks_added ?? 1),
        stocks: Number(pr.stocks_infos?.stocks ?? pr.stocks ?? 0),
        stocks_before: pr.stocks_infos?.stocks_before ?? pr.stocks_before,
        buy_price: pBuyPrice,
        sell_price: pSellPrice,
        barcode: pr.barcode,
        category: pr.category,
        gst: parseGst(pr.gst || pr.datas?.gst || pr.taxGst || pr.tax_gst || 0),
        storage_location: pStorage,
        has_batch: pr.has_batch,
        has_serialno: pr.has_serialno,
        has_variant: pr.has_variant,
        variant: pr.variant || (pr.variant_infos ? { variant_name: pr.variant_infos.name, id: pr.variant_infos.id } : null),
        batch: pr.batch || (pr.batch_infos ? { batch_name: pr.batch_infos.name || pr.batch_infos.batch_name, mfg_date: pr.batch_infos.mfg_date, exp_date: pr.batch_infos.exp_date } : null),
        serial_info: pr.serial_info || (pr.serial_numbers ? { serial_numbers: pr.serial_numbers } : null),
        stocks_added: pr.stocks_added ?? pr.stocks_infos?.stocks ?? pr.stocks ?? 0,
        received_stocks: pr.received_stocks ?? pr.stocks_infos?.stocks ?? pr.stocks ?? 0,
        variants: Array.isArray(pr.variants) ? pr.variants.map((v: any) => ({
          id: v.id,
          name: v.name,
          buy_price: v.buy_price,
          sell_price: v.sell_price,
          stocks: v.stocks,
          stocks_before: v.stocks_before,
          batches: Array.isArray(v.batches) ? v.batches.map((b: any) => {
            const serialsArr = Array.isArray(b.serials)
              ? b.serials.flatMap((s: any) => s.serial_numbers || [])
              : (b.serial_numbers?.serial_numbers || b.serial_number?.serial_numbers || (Array.isArray(b.serial_numbers) ? b.serial_numbers : null));
            return {
              name: b.name,
              stocks: b.stocks ?? b.quantity ?? 1,
              expiry_date: b.expiry_date,
              manufacturing_date: b.manufacturing_date,
              serial_numbers: serialsArr && serialsArr.length > 0 ? serialsArr : null,
            };
          }) : [],
          serials: Array.isArray(v.serials) ? v.serials.map((s: any) => ({
            id: s.id,
            serial_numbers: s.serial_numbers || []
          })) : undefined
        })) : undefined,
        batches: Array.isArray(pr.batches) ? pr.batches.map((b: any) => {
          const serialsArr = Array.isArray(b.serials)
            ? b.serials.flatMap((s: any) => s.serial_numbers || [])
            : (b.serial_numbers?.serial_numbers || b.serial_number?.serial_numbers || (Array.isArray(b.serial_numbers) ? b.serial_numbers : null));
          return {
            name: b.name,
            stocks: b.stocks ?? b.quantity ?? 1,
            expiry_date: b.expiry_date,
            manufacturing_date: b.manufacturing_date,
            serial_numbers: serialsArr && serialsArr.length > 0 ? serialsArr : null,
          };
        }) : undefined,
        serials: Array.isArray(pr.serials) ? pr.serials.map((s: any) => ({
          id: s.id,
          serial_numbers: s.serial_numbers || []
        })) : undefined
      };
    }),
    total_cost: totalCost,
    paid_amount: paidAmount,
    outstanding: outstanding,
    purchaseType: typeMap[p.type] ?? "Purchase",
    paymentMethod: String(paymentsList[0]?.method ?? d2?.payment_info?.method ?? d2?.payment?.method ?? d2?.payment_method ?? "—"),
    charges: {
      other: otherCharge,
      transport: transportCharge,
    },
    grand_total: grandTotal,
    additional_charges_total: additionalChargesTotal,
    storage_location: d2?.storage_location || (p as any).storage_location || "",
    status: d2?.status ?? (p as any).status ?? "completed",
    payment_status: ((p as any).status?.toUpperCase() === "DRAFT" || d2?.status?.toUpperCase() === "DRAFT" || (p as any).payment_status?.toUpperCase() === "DRAFT") ? "DRAFT" : ((p as any).payment_status ?? "PENDING"),
    returns: (p as any).returns || d2?.returns || (p as any).purchase_returns || d2?.purchase_returns || [],
    refund_amount: Number((p as any).refund_amount || (p as any).return?.refund_amount || 0),
    notes: (p as any).notes || d2?.notes || d2?.purchaseDetails?.referenceNo || "",
    calculation_infos: (p as any).calculation_infos || d2?.calculation_infos || (p as any).calculations || d2?.calculations || null,
    gst_infos: (p as any).gst_infos || d2?.gst_infos || null,
    gst_type: gstTypeStr,
  };
}

/* ================= SCOPED STYLES ================= */
const STYLES = `
  .po-scrollbar::-webkit-scrollbar { width: 3px; }
  .po-scrollbar::-webkit-scrollbar-track { background: transparent; }
  .po-scrollbar::-webkit-scrollbar-thumb { background: #e4e4e7; border-radius: 10px; }
  .po-scrollbar::-webkit-scrollbar-thumb:hover { background: #a1a1aa; }

  .po-scrollbar-h::-webkit-scrollbar { height: 3px; }
  .po-scrollbar-h::-webkit-scrollbar-track { background: transparent; }
  .po-scrollbar-h::-webkit-scrollbar-thumb { background: #e4e4e7; border-radius: 10px; }
  .po-scrollbar-h::-webkit-scrollbar-thumb:hover { background: #a1a1aa; }

  .po-card {
    transition: box-shadow 0.2s ease, border-color 0.2s ease, transform 0.2s ease;
  }
  .po-card:hover {
    transform: translateY(-2px);
    box-shadow: 0 8px 24px -4px rgba(0,0,0,0.08), 0 2px 8px -2px rgba(0,0,0,0.04);
    border-color: #bfdbfe;
  }
  .po-card-flat {
    transition: box-shadow 0.15s ease, border-color 0.15s ease, background-color 0.15s ease;
  }
  .po-card-flat:hover {
    box-shadow: 0 2px 8px -2px rgba(0,0,0,0.06);
    border-color: #bfdbfe;
    background-color: #fafbff;
  }
  .po-row:hover { background-color: #fafbff; }
  .po-arrow { transition: transform 0.2s ease, color 0.2s ease; }
  .po-card:hover .po-arrow,
  .po-card-flat:hover .po-arrow,
  .po-row:hover .po-arrow { transform: translateX(2px); color: #2563eb; }


  .po-footer { transition: background-color 0.2s ease; }
  .po-card:hover .po-footer { background-color: #f8faff; }
`;

/* ================= SHARED HELPERS ================= */
const fmt = (n: number) => `₹${n.toLocaleString("en-IN")}`;





const PurchaseStatusBadge = ({ status }: { status?: string }) => {
  const st = (status || "COMPLETED").toUpperCase();
  let variant: any = "ps-completed";
  if (st === "CANCELED" || st === "CANCELLED") {
    variant = "ps-cancelled";
  } else if (st === "DRAFT" || st === "PENDING") {
    variant = "ps-draft";
  }
  return <AntBadge variant={variant} type="pill" dot>{st}</AntBadge>;
};

/* ================= GRID CARD ================= */
const GridCard = ({ po, selected, onClick }: { po: DirectPurchaseData; selected?: boolean; onClick: () => void }) => {
  const totalQty = po.products.reduce((s, i) => s + i.quantity, 0);
  return (
    <div
      onClick={onClick}
      className={`po-card group rounded-lg border shadow-sm cursor-pointer flex flex-col overflow-hidden transition-all ${selected ? "bg-blue-50 border-blue-400 ring-2 ring-blue-500/20" : "bg-white border-zinc-200"}`}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-100 bg-zinc-50/50">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="w-7 h-7 rounded-md bg-blue-50 flex items-center justify-center shrink-0">
            <ReceiptText size={14} className="text-blue-600" />
          </div>
          <div className="flex flex-col">
            <span className="text-sm font-semibold text-zinc-800 tracking-tight">{po.poNumber}</span>
            {po.systemId && po.systemId !== po.poNumber && (
              <span className="text-[10px] font-medium text-zinc-500">System ID: {po.systemId}</span>
            )}
          </div>
          <PurchaseStatusBadge status={po.status} />
          <PaymentStatusBadge status={po.status === "DRAFT" ? "DRAFT" : po.payment_status} outstanding={po.outstanding} grandTotal={po.grand_total || po.total_cost} amountPaid={po.paid_amount} />
          {po.purchaseType === "Purchase Return" && (
            <AntBadge variant="tag-returned" type="tag">Returned</AntBadge>
          )}
          {po.storage_location && (
            <span className="text-[9px] font-bold text-zinc-500 bg-zinc-50 border border-zinc-200 px-1.5 py-0.5 rounded-xl uppercase tracking-wider shrink-0">
              {po.storage_location}
            </span>
          )}
          {po.version && (
            <AntBadge variant="meta-version" type="tag">{po.version}</AntBadge>
          )}
        </div>
        <span className="shrink-0 text-xs font-medium text-zinc-400 bg-white border border-zinc-200 px-2.5 py-0.5 rounded-full">
          {po.products.length} item{po.products.length !== 1 ? "s" : ""}
        </span>
      </div>

      {/* Meta */}
      <div className="grid grid-cols-2 gap-4 px-5 py-4 border-b border-zinc-100">
        <div className="flex items-start gap-2.5">
          <Building2 size={14} className="text-zinc-400 mt-0.5 shrink-0" />
          <div className="min-w-0">
            <p className="text-[10px] font-semibold   text-zinc-400 mb-0.5">Vendor</p>
            <p className="text-sm font-medium text-zinc-700 truncate">{po.vendor}</p>
          </div>
        </div>
        <div className="flex items-start gap-2.5">
          <Calendar size={14} className="text-zinc-400 mt-0.5 shrink-0" />
          <div>
            <p className="text-[10px] font-semibold   text-zinc-400 mb-0.5">Date</p>
            <p className="text-sm font-medium text-zinc-700">{po.date}</p>
            <p className="text-[11px] text-zinc-400 mt-0.5">{po.time}</p>
          </div>
        </div>
        {po.storage_location && (
          <div className="col-span-2 flex items-start gap-2.5 pt-3 border-t border-zinc-100">
            <Building2 size={14} className="text-zinc-400 mt-0.5 shrink-0" />
            <div>
              <p className="text-[10px] font-semibold text-zinc-400 mb-0.5">Storage Location</p>
              <p className="text-xs font-semibold text-zinc-650 uppercase tracking-wide bg-zinc-50 border border-zinc-200 px-2 py-0.5 rounded-xl w-fit">
                {po.storage_location}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Products */}
      <div className="px-5 py-4 flex-grow flex flex-col">
        <div className="flex items-center gap-1.5 mb-3">
          <Package size={13} className="text-zinc-400" />
          <span className="text-[10px] font-semibold   text-zinc-400">Products Ordered</span>
        </div>
        <div className="po-scrollbar max-h-[9rem] overflow-y-auto space-y-1.5 pr-1">
          {po.products.map((p, idx) => {
            // Flatten variants/batches for display
            const variantRows: { variant?: string; batch?: string }[] = [];
            if (p.variants && p.variants.length > 0) {
              p.variants.forEach((v) => {
                const vName = typeof v.name === 'object' && v.name !== null ? ((v.name as any).variant_name || (v.name as any).name) : v.name;
                if (v.batches && v.batches.length > 0) {
                  v.batches.forEach((b) => {
                    const bName = typeof b.name === 'object' && b.name !== null ? ((b.name as any).batch_name || (b.name as any).name) : b.name;
                    variantRows.push({ variant: vName, batch: bName });
                  });
                } else {
                  variantRows.push({ variant: vName });
                }
              });
            } else if (p.batches && p.batches.length > 0) {
              p.batches.forEach((b) => {
                const bName = typeof b.name === 'object' && b.name !== null ? ((b.name as any).batch_name || (b.name as any).name) : b.name;
                variantRows.push({ batch: bName });
              });
            }
            const firstRow = variantRows[0];
            return (
              <div key={idx} className="flex items-start justify-between py-2 text-sm border-b border-zinc-50 last:border-0 gap-2">
                <div className="flex flex-col gap-0.5 min-w-0">
                  <span className="text-zinc-600 truncate group-hover:text-zinc-800 transition-colors text-xs font-semibold">{p.name}</span>
                  {(firstRow?.variant || firstRow?.batch) && (
                    <div className="flex flex-wrap gap-1 mt-0.5">
                      {firstRow.variant && firstRow.variant !== p.name && (
                        <AntBadge variant="lb-variant" type="tag">V: {firstRow.variant}</AntBadge>
                      )}
                      {firstRow.batch && (
                        <AntBadge variant="lb-batch" type="tag">B: {firstRow.batch}</AntBadge>
                      )}
                      {variantRows.length > 1 && (
                        <span className="text-[8px] font-bold text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded-xl border border-slate-200">
                          +{variantRows.length - 1} more
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <div className="shrink-0 flex flex-col items-end gap-1">
                  <span className="text-[10px] font-bold text-zinc-500 bg-zinc-50 border border-zinc-100 px-1.5 py-0.5 rounded-xl">
                    Recv: {p.quantity}
                  </span>
                  {p.stocks_before !== undefined && p.stocks_before !== null && (
                    <div className="flex items-center gap-1.5 text-[9px] font-bold text-zinc-400 uppercase">
                      <span>Op: {p.stocks_before}</span>
                      <span>•</span>
                      <span className="text-blue-500 font-extrabold">Cur: {p.stocks_before + p.quantity}</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Footer */}
      <div className="po-footer px-5 py-4 border-t border-zinc-100 bg-zinc-50/60 flex items-center justify-between gap-4 mt-auto">
        <div>
          <p className="text-[10px] font-semibold   text-zinc-400 mb-0.5">Total Amount</p>
          <div className="flex items-center gap-2">
            <AmountWithReturnHover total={po.total_cost} returns={po.returns || []} refundAmount={po.refund_amount} />
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <p className="text-[10px] font-semibold   text-zinc-400 mb-0.5">Qty</p>
            <p className="text-sm font-semibold text-zinc-700 tabular-nums">{totalQty}</p>
          </div>
          <div className={`w-8 h-8 rounded-full border border-zinc-200 bg-white flex items-center justify-center shadow-sm transition-all ${selected ? "bg-blue-500 text-white border-blue-500" : "group-hover:border-blue-200 group-hover:bg-blue-50"}`}>
            <ChevronRight size={15} className={`po-arrow ${selected ? "text-white rotate-90" : "text-zinc-400"}`} />
          </div>
        </div>
      </div>
    </div>
  );
};


const AmountWithReturnHover = ({ total, returns, refundAmount }: { total: number; returns?: any[]; refundAmount?: number }) => {
  const totalReturn = (returns?.reduce((sum, r) => {
    let rGst = Number(r.total_gst_amount || r.gst_amount || r.payment_infos?.gst_amount || 0);
    let rVal = Number(r.payment_infos?.return_value || r.total_refund_amount || r.refund_amount || r.return_value || r.totalAmount || r.amount || r.total_cost || r.return_cost || 0);
    if (rGst === 0 && Array.isArray(r.items)) {
      rGst = r.items.reduce((s: number, itm: any) => {
        const q = Number(itm.entered_qty || itm.quantity || 0);
        const p = Number(itm.buy_price || itm.price || 0);
        const g = parseGst(itm.gst || itm.gst_rate || 0);
        return s + (q * p * (g / 100));
      }, 0);
    }
    const itemsBase = Array.isArray(r.items) ? r.items.reduce((s: number, itm: any) => s + (Number(itm.entered_qty || itm.quantity || 0) * Number(itm.buy_price || itm.price || 0)), 0) : 0;
    if (rGst > 0 && (rVal <= itemsBase || rVal === 0)) {
      rVal = (itemsBase || rVal) + rGst;
    }
    return sum + rVal;
  }, 0) || 0) + Number(refundAmount || 0);

  if (totalReturn === 0) {
    return <span className="font-mono text-xs font-bold text-slate-900 tabular-nums">{fmt(total)}</span>;
  }

  const netAmount = Math.max(0, total - totalReturn);

  return (
    <div className="relative group inline-flex items-center justify-end gap-1.5 cursor-help">
      <span className="font-mono text-xs font-bold text-slate-900 tabular-nums">
        {fmt(netAmount)}
      </span>

      <div className="w-3.5 h-3.5 rounded-full bg-rose-50 text-rose-500 border border-rose-200 flex items-center justify-center shrink-0">
        <RotateCw size={8} />
      </div>

      {/* Dark Tooltip */}
      <div className="absolute right-0 top-full mt-2 w-48 bg-slate-900 rounded-lg shadow-xl border border-slate-800 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-[100] text-left flex flex-col p-3 pointer-events-none">
        <div className="flex justify-between items-center text-xs font-medium text-slate-400 mb-1">
          <span>Original</span>
          <span className="tabular-nums font-mono">{fmt(total)}</span>
        </div>
        <div className="flex justify-between items-center text-xs font-medium text-rose-400 mb-1.5">
          <span>Returned</span>
          <span className="tabular-nums font-mono">- {fmt(totalReturn)}</span>
        </div>
        <div className="flex justify-between items-center text-xs font-bold text-white border-t border-slate-700 pt-2 mt-0.5">
          <span>Net</span>
          <span className="tabular-nums font-mono">{fmt(netAmount)}</span>
        </div>
      </div>
    </div>
  );
};

const VerticalTable = ({ data, loadedCount, totalCount, isFilteredNarrowed, selectedIds, onSelect, lastElementRef, loadingMore, onRefresh, hasMore, onLoadMore }: { data: DirectPurchaseData[]; loadedCount: number; totalCount: number; isFilteredNarrowed: boolean; selectedIds: Set<string>; onSelect: (po: DirectPurchaseData) => void; lastElementRef?: any; loadingMore?: boolean; onRefresh?: () => void; hasMore?: boolean; onLoadMore?: () => void }) => {
  const navigate = useNavigate();
  const { purchase } = useBusinessApi();
  const { showToast } = useToast();
  const [drawerRecord, setDrawerRecord] = useState<any | null>(null);
  const [poToCancel, setPoToCancel] = useState<DirectPurchaseData | null>(null);
  const [poToDelete, setPoToDelete] = useState<DirectPurchaseData | null>(null);
  const [returnPurchase, setReturnPurchase] = useState<DirectPurchaseData | null>(null);
  const [paymentModalState, setPaymentModalState] = useState<{
    show: boolean;
    supplierId?: string;
    supplierName?: string;
    purchase?: DirectPurchaseData | null;
  }>({ show: false });

  return (
    <div className="bg-white border border-slate-100 rounded-lg shadow-sm overflow-hidden flex flex-col flex-1 min-h-0">
      <div className="overflow-x-auto overflow-y-auto flex-1 scrollbar-thin scrollbar-thumb-slate-200">
        <table className="w-full text-left border-collapse whitespace-nowrap text-sm">
          <thead className="sticky top-0 z-20 bg-slate-50 border-b border-slate-100">
            <tr>
              <th className="px-3 py-2.5 w-10 text-center">
                <input
                  type="checkbox"
                  checked={data.length > 0 && data.every(po => selectedIds.has(po.id))}
                  onChange={() => {
                    const allSelected = data.length > 0 && data.every(po => selectedIds.has(po.id));
                    if (allSelected) {
                      data.forEach(po => {
                        if (selectedIds.has(po.id)) onSelect(po);
                      });
                    } else {
                      data.forEach(po => {
                        if (!selectedIds.has(po.id)) onSelect(po);
                      });
                    }
                  }}
                  className="rounded border-slate-355 text-blue-605 focus:ring-blue-500/20 cursor-pointer"
                />
              </th>
              <th className="px-3 py-2.5 text-[10px] font-bold tracking-wider text-slate-800 uppercase text-left">Invoice No</th>
              <th className="px-3 py-2.5 text-[10px] font-bold tracking-wider text-slate-800 uppercase text-left">Purchase ID</th>
              <th className="px-3 py-2.5 text-[10px] font-bold tracking-wider text-slate-800 uppercase text-left">Supplier</th>
              <th className="px-3 py-2.5 text-[10px] font-bold tracking-wider text-slate-800 uppercase text-left">Date</th>
              <th className="px-3 py-2.5 text-[10px] font-bold tracking-wider text-slate-800 uppercase text-left hidden md:table-cell">Products</th>
              <th className="px-3 py-2.5 text-[10px] font-bold tracking-wider text-slate-800 uppercase text-right">Amount</th>
              <th className="px-3 py-2.5 text-[10px] font-bold tracking-wider text-slate-800 uppercase text-center">Status</th>
              <th className="px-3 py-2.5 text-[10px] font-bold tracking-wider text-slate-800 uppercase text-center">Payment Status</th>
              <th className="px-3 py-2.5 text-[10px] font-bold tracking-wider text-slate-800 uppercase text-right">Outstanding</th>
              <th className="px-3 py-2.5 w-24 text-right text-[10px] font-bold tracking-wider text-slate-800 uppercase sticky right-0 bg-slate-50 border-l border-slate-200 z-30 shadow-[-8px_0_12px_-4px_rgba(0,0,0,0.08)]">Actions</th>
            </tr>
          </thead>
          <tbody>
            {data.map((po) => {

              const isSelected = selectedIds.has(po.id);
              return (
                <tr
                  key={po.id}
                  className={`group cursor-default transition-colors border-b border-slate-50 ${isSelected ? "bg-blue-50 border-l-2 border-l-blue-500" : "hover:bg-slate-50/60"}`}
                >
                  {/* Checkbox */}
                  <td className="p-2.5 px-3 w-10 text-center">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => onSelect(po)}
                      className="rounded border-slate-350 text-blue-600 focus:ring-blue-500/20 cursor-pointer"
                    />
                  </td>
                  {/* Invoice No */}
                  <td className="p-2.5 px-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-md bg-blue-50 flex items-center justify-center shrink-0">
                        <ReceiptText size={13} className="text-blue-600" />
                      </div>
                      <div className="flex flex-col gap-0.5">
                        <span className="font-mono text-[11px] font-semibold text-slate-800">{po.poNumber || "—"}</span>
                        <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                          {po.storage_location && (
                            <span className="text-[9px] font-bold text-zinc-500 bg-zinc-50 border border-zinc-200 px-1.5 py-0.5 rounded-xl uppercase tracking-wider shrink-0">
                              {po.storage_location}
                            </span>
                          )}
                          {po.version && (
                            <AntBadge variant="meta-version" type="tag">{po.version}</AntBadge>
                          )}
                          {po.purchaseType === "Purchase Return" && (
                            <AntBadge variant="tx-sales-return" type="tag">Return</AntBadge>
                          )}
                          {(((po.returns?.length || 0) > 0 || ((po as any).purchase_returns?.length || 0) > 0)) && (
                            <AntBadge variant="tx-sales-return" type="tag">Returned</AntBadge>
                          )}
                        </div>
                      </div>
                    </div>
                  </td>

                  {/* Purchase ID */}
                  <td className="p-2.5 px-3">
                    <span className="font-mono text-[11px] font-semibold text-slate-700">{po.systemId || "—"}</span>
                  </td>

                  {/* Supplier */}
                  <td className="p-2.5 px-3">
                    <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
                      <Building2 size={13} className="text-slate-400 shrink-0" />
                      {po.vendor}
                    </div>
                  </td>

                  {/* Date */}
                  <td className="p-2.5 px-3">
                    <div className="flex flex-col gap-0.5">
                      <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
                        <Calendar size={13} className="text-slate-400 shrink-0" />
                        {po.date}
                      </div>
                      <span className="text-[10px] text-slate-400 pl-5 font-medium">{po.time}</span>
                    </div>
                  </td>

                  {/* Products */}
                  <td className="p-2.5 px-3 border-b border-slate-50 max-w-[200px]">
                    <span className="truncate text-xs font-semibold text-slate-700 block" title={po.products.map(p => p.name).join(", ")}>
                      {po.products.length > 1 ? `${po.products[0]?.name || "—"} +${po.products.length - 1} more` : (po.products[0]?.name || "—")}
                    </span>
                  </td>

                  {/* Amount */}
                  <td className="p-2.5 px-3 text-right">
                    <AmountWithReturnHover total={po.total_cost} returns={po.returns || []} refundAmount={po.refund_amount} />
                  </td>

                  {/* Purchase Status */}
                  <td className="p-2.5 px-3 text-center">
                    <PurchaseStatusBadge status={po.status} />
                  </td>

                  {/* Payment Status */}
                  <td className="p-2.5 px-3 text-center">
                    <div className="flex flex-col items-center gap-1">
                      <PaymentStatusBadge status={po.status === "DRAFT" ? "DRAFT" : po.payment_status} outstanding={po.outstanding} grandTotal={po.grand_total || po.total_cost} amountPaid={po.paid_amount} />
                    </div>
                  </td>

                  {/* Outstanding */}
                  <td className="p-2.5 px-3 text-right">
                    {po.outstanding && po.outstanding > 0 ? (
                      <span className="text-[11px] font-semibold text-amber-600 tabular-nums">{fmt(po.outstanding)}</span>
                    ) : (
                      <span className="text-[11px] font-semibold text-slate-400">—</span>
                    )}
                  </td>

                  {/* Actions */}
                  <td className="p-2.5 px-3 text-right whitespace-nowrap sticky right-0 bg-white group-hover:bg-slate-50 border-l border-slate-200 z-10 shadow-[-8px_0_12px_-4px_rgba(0,0,0,0.08)] transition-colors">
                    <div className="flex items-center justify-end gap-2 relative">
                      <button
                        onClick={() => navigate(`/purchase/detail/${po.id}`, { state: { po } })}
                        className="text-emerald-500 hover:text-emerald-600 transition-colors p-1"
                        title="View Purchase"
                      >
                        <Eye size={15} />
                      </button>
                      {po.purchaseType === 'Purchase' && po.status?.toUpperCase() !== 'CANCELED' && po.status?.toUpperCase() !== 'CANCELLED' && (
                        <button
                          onClick={() => {
                            const hasReturns = (po.returns?.length || 0) > 0 || ((po as any).purchase_returns?.length || 0) > 0;
                            if (hasReturns) {
                              showToast("Cannot edit purchase because items have been returned.", "warning");
                              return;
                            }
                            navigate(`/purchase/edit/${po.id}`);
                          }}
                          className={`p-1 transition-colors ${((po.returns?.length || 0) > 0 || ((po as any).purchase_returns?.length || 0) > 0)
                              ? 'text-slate-300 cursor-not-allowed'
                              : 'text-amber-400 hover:text-amber-500'
                            }`}
                          title={
                            ((po.returns?.length || 0) > 0 || ((po as any).purchase_returns?.length || 0) > 0)
                              ? "Cannot edit because items have been returned"
                              : "Edit Purchase"
                          }
                          disabled={((po.returns?.length || 0) > 0 || ((po as any).purchase_returns?.length || 0) > 0)}
                        >
                          <Pencil size={15} />
                        </button>
                      )}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            className="text-slate-800 hover:text-slate-900 transition-colors p-1 outline-none"
                            title="More actions"
                          >
                            <MoreVertical size={15} />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-44 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-50 text-left font-sans">
                          <DropdownMenuItem
                            onClick={() => showToast("Invoice generated and ready to print/share!", "info")}
                            className="flex items-center gap-2 w-full px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer outline-none"
                          >
                            <Printer size={13} />
                            Print / Share
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => {
                              const sId = po.supplierId || (po as any).supplier_id || (po as any).supplier?.id || (po as any).supplierDetails?.id;
                              setPaymentModalState({
                                show: true,
                                supplierId: sId,
                                supplierName: po.vendor,
                                purchase: po,
                              });
                            }}
                            className="flex items-center gap-2 w-full px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer outline-none"
                          >
                            <Banknote size={13} className="text-emerald-600" />
                            Record Payment
                          </DropdownMenuItem>
                          {po.status?.toUpperCase() !== 'DRAFT' && po.status?.toUpperCase() !== 'CANCELED' && po.status?.toUpperCase() !== 'CANCELLED' && (
                            <DropdownMenuItem
                              onClick={() => setReturnPurchase(po)}
                              className="flex items-center gap-2 w-full px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer outline-none"
                            >
                              <RotateCcw size={13} className="text-rose-600" />
                              Return Purchase
                            </DropdownMenuItem>
                          )}
                          {po.status?.toUpperCase() === 'DRAFT' ? (
                            <>
                              <DropdownMenuSeparator className="border-t border-slate-100 my-1 h-0 bg-transparent" />
                              <DropdownMenuItem
                                onClick={() => setPoToDelete(po)}
                                className="flex items-center gap-2 w-full px-3 py-2 text-xs font-semibold text-red-650 hover:bg-red-50 cursor-pointer outline-none"
                              >
                                <Trash2 size={13} />
                                Delete draft
                              </DropdownMenuItem>
                            </>
                          ) : po.status?.toUpperCase() !== 'CANCELED' && po.status?.toUpperCase() !== 'CANCELLED' && (
                            <>
                              <DropdownMenuSeparator className="border-t border-slate-100 my-1 h-0 bg-transparent" />
                              <DropdownMenuItem
                                onClick={() => setPoToCancel(po)}
                                className="flex items-center gap-2 w-full px-3 py-2 text-xs font-semibold text-red-650 hover:bg-red-50 cursor-pointer outline-none"
                              >
                                <XCircle size={13} />
                                Cancel purchase
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div ref={lastElementRef} className="h-4 w-full" />
        {loadingMore && <div className="py-4 text-center text-xs text-slate-500">Loading more...</div>}
      </div>

      {/* Footer */}
      <PaginationFooter
        loadedCount={loadedCount}
        totalCount={totalCount}
        filteredCount={data.length}
        isFilteredNarrowed={isFilteredNarrowed}
        itemLabel="purchases"
        hasMore={Boolean(hasMore)}
        loadingMore={loadingMore}
        onLoadMore={onLoadMore}
      />
      <GroupedItemsDrawer record={drawerRecord} onClose={() => setDrawerRecord(null)} type="purchase" />
      <SupplierRecordPaymentModal
        show={paymentModalState.show}
        onClose={() => setPaymentModalState({ show: false, purchase: null })}
        supplierId={paymentModalState.supplierId}
        supplierName={paymentModalState.supplierName}
        initialPurchase={paymentModalState.purchase}
        initialPurchaseId={paymentModalState.purchase?.id}
        onSuccess={() => {
          onRefresh?.();
        }}
      />
      {returnPurchase && (
        <PurchaseReturnDialog
          isOpen={!!returnPurchase}
          onClose={() => setReturnPurchase(null)}
          onSuccess={() => {
            setReturnPurchase(null);
            onRefresh?.();
          }}
          purchaseId={returnPurchase.id}
          shopId={SHOP_ID}
          outstanding={returnPurchase.outstanding ?? 0}
        />
      )}
            <ConfirmDialog
        isOpen={!!poToDelete}
        onClose={() => setPoToDelete(null)}
        onConfirm={async () => {
          if (!poToDelete) return;
          try {
            const activeShopId = localStorage.getItem("shop_id") || SHOP_ID;
            const targetId = poToDelete.id || (poToDelete as any).purchase_id || poToDelete.systemId;
            await purchase.deletePurchase(activeShopId, targetId);
            showToast("Draft purchase deleted successfully.", "success");
            setPoToDelete(null);
            if (onRefresh) onRefresh();
            else window.location.reload();
          } catch (err: any) {
            console.error("Failed to delete purchase:", err);
            const msg = err?.message || err?.detail?.description || err?.response?.data?.detail?.description || err?.response?.data?.detail?.msg || err?.response?.data?.detail || "Failed to delete draft purchase.";
            showToast(typeof msg === 'string' ? msg : "Failed to delete draft purchase.", "error");
          }
        }}
        title="Delete Draft Purchase"
        message="Are you sure you want to permanently delete this draft purchase? This action cannot be undone."
        confirmText="Delete Draft"
        cancelText="Cancel"
        variant="danger"
      />
      <ConfirmDialog
        isOpen={!!poToCancel}
        onClose={() => setPoToCancel(null)}
        onConfirm={async () => {
          if (!poToCancel) return;
          try {
            await purchase.cancelPurchase(localStorage.getItem('shop_id') || SHOP_ID, poToCancel.id);
            showToast("Purchase cancelled successfully.", "success");
            if (onRefresh) onRefresh();
            else window.location.reload();
          } catch (err: any) {
            console.error("Failed to cancel purchase:", err);
            const msg = err?.message || err?.detail?.description || err?.response?.data?.detail?.description || err?.response?.data?.detail?.msg || err?.response?.data?.detail || "Failed to cancel purchase.";
            showToast(typeof msg === 'string' ? msg : "Failed to cancel purchase.", "error");
          }
        }}
        title="Cancel Purchase"
        message="Are you sure you want to cancel this purchase? This action will reverse stock and cost changes."
        confirmText="Cancel Purchase"
        cancelText="Keep Purchase"
        variant="danger"
      />
    </div>
  );
};


/* ================= VIEW TOGGLE ================= */
const ViewToggle = ({
  current,
  onChange,
}: {
  current: ViewMode;
  onChange: (v: ViewMode) => void;
}) => {
  const options: { mode: ViewMode; icon: React.ReactNode; label: string }[] = [
    { mode: "grid", icon: <LayoutGrid size={14} />, label: "Grid view" },
    { mode: "vertical", icon: <List size={14} />, label: "Vertical view" },
  ];

  return (
    <div className="inline-flex items-center bg-zinc-100 rounded-lg p-0.5 gap-0.5">
      {options.map(({ mode, icon, label }) => (
        <button
          key={mode}
          onClick={() => onChange(mode)}
          title={label}
          className={`flex items-center justify-center w-8 h-8 rounded-md transition-all ${current === mode
            ? "bg-white shadow-sm text-blue-600 border border-zinc-200"
            : "text-zinc-400 hover:text-zinc-600"
            }`}
        >
          {icon}
        </button>
      ))}
    </div>
  );
};

/* ================= MAIN COMPONENT ================= */
const PurchaseHistory = () => {
  const { purchase, supplier } = useBusinessApi();
  const { postData, getLastError } = useApi();
  const location = useLocation();
  const isCleanMode = new URLSearchParams(location.search).get("mode") === "clean";
  const { setActions, setBottomActions } = useHeader();
  const [refreshKey, setRefreshKey] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [suppliersList, setSuppliersList] = useState<{ id: string; name: string }[]>([]);
  const [summaryStats, setSummaryStats] = useState<{ total: number; outstanding: number; returns: number; canceled: number }>({
    total: 0,
    outstanding: 0,
    returns: 0,
    canceled: 0,
  });

  const handleRefresh = useCallback(() => {
    setIsRefreshing(true);
    window.dispatchEvent(new CustomEvent('clear-api-cache'));
    setRefreshKey(prev => prev + 1);
    setTimeout(() => setIsRefreshing(false), 800);
  }, []);

  useEffect(() => {
    supplier.getByShop(localStorage.getItem('shop_id') || SHOP_ID).then((res: any) => {
      const data = Array.isArray(res?.data) ? res.data : (res?.data?.datas ?? []);
      setSuppliersList(data.map((s: any) => ({
        id: s.id,
        name: s.name || s.datas?.supplier_name || s.datas?.name || 'Unknown Supplier'
      })));
    }).catch(() => {});
  }, [supplier]);

  useEffect(() => {
    purchase.getPurchasesByShop(localStorage.getItem('shop_id') || SHOP_ID, {
      view: "PURCHASE_VIEW",
      limit: "100",
      offset: "1",
      include_meta: "true"
    }).then((res) => {
      if (res) {
        const itemsRaw = Array.isArray(res?.data) ? res.data : (res?.data?.purchases ?? res?.data?.datas ?? []);
        const parsedItems = itemsRaw.map(toDisplayData);
        const total = res?.data?.total_count ?? res?.data?.total ?? parsedItems.length;
        const isCanceled = (p: any) => ["CANCELED", "CANCELLED"].includes(String(p?.status || "").toUpperCase());
        const outstanding = parsedItems.filter((p: any) => !isCanceled(p) && (p.outstanding || 0) > 0).length;
        const returns = parsedItems.filter((p: any) => p.returns && p.returns.length > 0).length;
        const canceled = parsedItems.filter(isCanceled).length;
        setSummaryStats({ total, outstanding, returns, canceled });
      }
    }).catch(() => {});
  }, [purchase, refreshKey]);

  const handleOpenNewTab = () => {
    window.open(`${window.location.pathname}?mode=clean`, "_blank", "noopener,noreferrer");
  };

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
          <RotateCw size={13} className={isRefreshing ? "animate-spin text-emerald-600" : ""} />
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
        <GradientButton
          path="/purchase/add"
          className="h-8 flex items-center px-4 text-[12px] rounded-lg"
        >
          + Add Purchase
        </GradientButton>
      </div>
    );
    return () => setActions(null);
  }, [setActions, isCleanMode, isRefreshing, handleRefresh]);

  const [activeKpi, setActiveKpi] = useState("All Purchases");
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");



  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchTerm), 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const [viewMode, setViewMode] = useState<ViewMode>(() => (typeof window !== "undefined" && window.innerWidth < 768 ? "grid" : "vertical"));

  const [filterVendor, setFilterVendor] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterPaymentStatus, setFilterPaymentStatus] = useState("");
  const [filterPaymentMethod, setFilterPaymentMethod] = useState("");
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [selectedPurchases, setSelectedPurchases] = useState<Set<string>>(new Set());

  const toggleSelectPurchase = (id: string) => {
    setSelectedPurchases(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const [showBulkCancelConfirm, setShowBulkCancelConfirm] = useState(false);
  const [showBulkDeleteConfirm, setShowBulkDeleteConfirm] = useState(false);
  const { showToast } = useToast();

  const handleBulkCancel = useCallback(() => {
    if (selectedPurchases.size === 0) return;
    setShowBulkCancelConfirm(true);
  }, [selectedPurchases.size]);

  const handleBulkDelete = useCallback(() => {
    if (selectedPurchases.size === 0) return;
    setShowBulkDeleteConfirm(true);
  }, [selectedPurchases.size]);

  const performBulkCancel = async () => {
    try {
      for (const id of Array.from(selectedPurchases)) {
        await purchase.cancelPurchase(localStorage.getItem('shop_id') || SHOP_ID, id);
      }
      showToast("Selected purchases cancelled successfully.", "success");
      setSelectedPurchases(new Set());
      setRefreshKey(prev => prev + 1);
    } catch (err: any) {
      console.error("Failed to cancel purchases:", err);
      const msg = err?.message || err?.detail?.description || err?.response?.data?.detail?.description || err?.response?.data?.detail?.msg || err?.response?.data?.detail || "Failed to cancel some purchases.";
      showToast(typeof msg === 'string' ? msg : "Failed to cancel some purchases.", "error");
    }
  };

  const performBulkDelete = useCallback(async () => {
    if (selectedPurchases.size === 0) return;
    const ids = Array.from(selectedPurchases);
    const shopId = getShopId() || SHOP_ID;
    const res: any = await postData(`${ENDPOINTS.PURCHASES}/${shopId}/bulk-delete`, { ids });
    if (!res) {
      showToast(getLastError() || "Failed to delete selected purchases.", "error");
      return;
    }
    const resData = res?.data || res;
    const deletedCount = resData?.deleted_count ?? ids.length;
    const failedCount = resData?.failed_count ?? 0;
    const total = resData?.total ?? ids.length;

    if (failedCount === 0) {
      showToast(`Successfully deleted ${deletedCount} purchase${deletedCount === 1 ? "" : "s"}.`, "success");
    } else if (deletedCount > 0) {
      showToast(`Deleted ${deletedCount} of ${total} purchases. ${failedCount} could not be deleted.`, "warning");
    } else {
      showToast(`Could not delete selected purchases (${failedCount} failed).`, "error");
    }
    setSelectedPurchases(new Set());
    window.dispatchEvent(new CustomEvent('clear-api-cache'));
    setRefreshKey(prev => prev + 1);
  }, [selectedPurchases, postData, getLastError, showToast]);

  useEffect(() => {
    if (selectedPurchases.size >= 1) {
      setBottomActions(
        <div className="flex flex-wrap items-center justify-between gap-2 w-full animate-in fade-in slide-in-from-right-4 duration-300">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className="w-7 h-7 rounded-md bg-blue-500 text-white flex items-center justify-center text-[10px] font-black shrink-0">
              <ReceiptText size={14} />
            </div>
            <div>
              <p className="text-[12px] font-bold text-slate-800 leading-tight">
                Selected {selectedPurchases.size} Purchase{selectedPurchases.size === 1 ? "" : "s"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedPurchases(new Set())}
              className="h-8 px-3 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 font-semibold text-[11px] transition-colors"
            >
              Deselect
            </button>
            <button
              type="button"
              onClick={handleBulkCancel}
              className="h-8 px-3 rounded-md border border-red-200 bg-red-50 hover:bg-red-100 text-red-600 font-bold text-[11px] transition-colors flex items-center gap-1.5"
            >
              <XCircle size={13} />
              Cancel Purchases
            </button>
            <button
              type="button"
              onClick={handleBulkDelete}
              className="h-8 px-3 rounded-md border border-red-600 bg-red-600 hover:bg-red-700 text-white font-bold text-[11px] transition-colors flex items-center gap-1.5"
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
  }, [selectedPurchases, setBottomActions, handleBulkCancel, handleBulkDelete]);

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (fromDate) count++;
    if (toDate) count++;
    if (filterStatus) count++;
    if (filterPaymentStatus) count++;
    if (filterVendor) count++;
    if (filterPaymentMethod) count++;
    return count;
  }, [fromDate, toDate, filterStatus, filterPaymentStatus, filterVendor, filterPaymentMethod]);

  const resetFilters = () => {
    setFilterVendor("");
    setFromDate("");
    setToDate("");
    setFilterStatus("");
    setFilterPaymentStatus("");
    setSearchTerm("");
    setFilterPaymentMethod("");
  };

  const fetchPage = useCallback(async (limit: number, offset: number, filters: any) => {
    const params: any = {
      view: "PURCHASE_VIEW",
      limit: limit.toString(),
      offset: offset.toString(),
      include_meta: "true",
    };
    if (filters.search) params.q = filters.search;
    if (filters.supplier_id) params.supplier_id = filters.supplier_id;
    if (filters.fromDate) params.from_date = filters.fromDate;
    if (filters.toDate) params.to_date = filters.toDate;
    if (filters.status) params.status = filters.status;
    if (filters.payment_status) params.payment_status = filters.payment_status;
    if (filters.payment_method) params.payment_method = filters.payment_method;
    
    if (filters.activeKpi === "Outstanding Payments") {
      params.exclude_non_outstanding = true;
    }
    if (filters.activeKpi === "Purchase Returns") {
      params.exclude_non_return = true;
    }
    if (filters.activeKpi === "Purchase Canceled") {
      params.status = "CANCELED";
    }

    const res = await purchase.getPurchasesByShop(getShopId() || SHOP_ID, params);

    const itemsRaw = res ? (Array.isArray(res?.data) ? res.data : (res?.data?.purchases ?? res?.data?.datas ?? [])) : [];
    const parsedItems = itemsRaw.map(toDisplayData);
    const total = res?.data?.total_count ?? res?.data?.total ?? 0;

    return {
      items: parsedItems,
      hasMore: total > 0 ? itemsRaw.length === limit && (offset * limit) < total : itemsRaw.length === limit,
      stats: res?.data?.overall_stats,
      total
    };
  }, [purchase]);

  const filters = useMemo(() => ({
    search: debouncedSearch,
    supplier_id: filterVendor,
    fromDate,
    toDate,
    status: filterStatus,
    payment_status: filterPaymentStatus,
    payment_method: filterPaymentMethod,
    activeKpi,
    refreshKey
  }), [debouncedSearch, filterVendor, fromDate, toDate, filterStatus, filterPaymentStatus, filterPaymentMethod, activeKpi, refreshKey]);

  const { items, loading, loadingMore, hasMore, loadMore, totalCount, lastElementRef } = useInfiniteScroll<DirectPurchaseData, any>({
    fetchPage,
    filters,
    limit: 100
  });

  const filtered = useMemo(() => {
    let result = items as DirectPurchaseData[];

    if (filterStatus) {
      const target = filterStatus.toUpperCase();
      result = result.filter(po => {
        const s = (po.status || "").toUpperCase();
        const ps = (po.payment_status || "").toUpperCase();
        if (target === "CANCELED" || target === "CANCELLED") {
          return s === "CANCELED" || s === "CANCELLED" || ps === "CANCELED" || ps === "CANCELLED";
        }
        if (target === "DRAFT") {
          return s === "DRAFT" || ps === "DRAFT";
        }
        if (target === "COMPLETED") {
          return s === "COMPLETED" || (!["DRAFT", "CANCELED", "CANCELLED"].includes(s));
        }
        return s === target || ps === target;
      });
    }

    if (filterPaymentStatus) {
      const target = filterPaymentStatus.toUpperCase();
      result = result.filter(po => {
        const ps = (po.payment_status || "").toUpperCase();
        if (target === "PAID") return ["PAID", "COMPLETED"].includes(ps);
        if (target === "PARTIAL") return ["PARTIAL", "PARTIALLY_PAID", "PARTIAL_PAID", "PARTIALLY-PAID", "PARTIALY-PAID"].includes(ps);
        if (target === "PENDING") return ["PENDING", "NOT-PAID", "NOT_PAID", "UNPAID"].includes(ps);
        return ps === target;
      });
    }

    if (filterVendor) {
      result = result.filter(po => {
        if (po.supplierId && po.supplierId === filterVendor) return true;
        const suppObj = suppliersList.find(s => s.id === filterVendor);
        if (suppObj && po.vendor && po.vendor.toLowerCase() === suppObj.name.toLowerCase()) return true;
        return false;
      });
    }

    if (filterPaymentMethod) {
      const target = filterPaymentMethod.toUpperCase();
      result = result.filter(po => {
        const pm = (po.paymentMethod || "").toUpperCase();
        if (target === "BANK_TRANSFER" || target === "BANK") {
          return pm.includes("BANK");
        }
        if (target === "CREDIT" || target === "ON_CREDIT") {
          return pm.includes("CREDIT") || (po.outstanding ?? 0) > 0 || (po.paid_amount ?? 0) === 0;
        }
        return pm === target || pm.includes(target);
      });
    }

    return result;
  }, [items, filterStatus, filterPaymentStatus, filterPaymentMethod, filterVendor, suppliersList]);



  const handleCardClick = (po: DirectPurchaseData) => {
    toggleSelectPurchase(po.id);
  };

  return (
    <>
      <style>{STYLES}</style>

      <div className="flex-1 flex flex-col min-h-0 gap-2.5 font-sans w-full overflow-hidden relative">
        {/* ── KPI Row ── */}
        {!isCleanMode && (
          <div className="flex gap-3 pb-1 overflow-x-auto scrollbar-none">
            <StatCard
              label="All Purchases"
              value={String(summaryStats.total)}
              icon={<ReceiptText size={18} />}
              iconBg="bg-blue-50"
              iconColor="text-blue-600"
              subValue="All purchases"
              onClick={() => setActiveKpi("All Purchases")}
              className={activeKpi === "All Purchases" ? "ring-2 ring-blue-400 border-transparent shadow-sm" : ""}
            />
            <StatCard
              label="Outstanding Payments"
              value={String(summaryStats.outstanding)}
              icon={<Calendar size={18} />}
              iconBg="bg-amber-50"
              iconColor="text-amber-500"
              subValue="Purchases with outstanding > 0"
              onClick={() => setActiveKpi(prev => prev === "Outstanding Payments" ? "All Purchases" : "Outstanding Payments")}
              className={activeKpi === "Outstanding Payments" ? "ring-2 ring-amber-400 border-transparent shadow-sm" : ""}
            />
            <StatCard
              label="Purchase Returns"
              value={String(summaryStats.returns)}
              icon={<RotateCw size={18} />}
              iconBg="bg-rose-50"
              iconColor="text-rose-550"
              subValue="Purchases with linked returns tag"
              onClick={() => setActiveKpi(prev => prev === "Purchase Returns" ? "All Purchases" : "Purchase Returns")}
              className={activeKpi === "Purchase Returns" ? "ring-2 ring-rose-400 border-transparent shadow-sm" : ""}
            />
            <StatCard
              label="Purchase Canceled"
              value={String(summaryStats.canceled)}
              icon={<XCircle size={18} />}
              iconBg="bg-slate-100"
              iconColor="text-slate-600"
              subValue="Canceled purchase orders"
              onClick={() => setActiveKpi(prev => prev === "Purchase Canceled" ? "All Purchases" : "Purchase Canceled")}
              className={activeKpi === "Purchase Canceled" ? "ring-2 ring-slate-400 border-transparent shadow-sm" : ""}
            />
          </div>
        )}

        {/* ── Toolbar ── */}
        <div className="bg-white border border-slate-200/80 rounded-xl p-2.5 sm:p-2 sm:px-3 flex flex-wrap items-center gap-2 shadow-xs">
          <SearchBar
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onClear={() => setSearchTerm("")}
            placeholder="Search PO number or vendor…"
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

          <div className="flex-1" />

          <ViewToggle current={viewMode} onChange={setViewMode} />
        </div>

        <RightSidebarFilter
          isOpen={isFilterOpen}
          onClose={() => setIsFilterOpen(false)}
          onApply={() => setIsFilterOpen(false)}
          onClear={resetFilters}
          title="Purchase Order Filters"
        >
          <div className="space-y-4">
            {/* Date Range */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Date Range</label>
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

            {/* Purchase Status */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Purchase Status</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setFilterStatus("")}
                  className={`h-9 rounded-md text-xs font-semibold border transition-all ${!filterStatus ? "border-slate-800 bg-slate-800 text-white" : "border-slate-200 text-slate-600 bg-slate-50 hover:bg-slate-100"}`}
                >
                  All Statuses
                </button>
                <button
                  type="button"
                  onClick={() => setFilterStatus("COMPLETED")}
                  className={`h-9 rounded-md text-xs font-semibold border transition-all ${filterStatus === "COMPLETED" ? "border-emerald-500 bg-emerald-50 text-emerald-700 font-bold" : "border-slate-200 text-slate-600 bg-slate-50 hover:bg-slate-100"}`}
                >
                  Completed
                </button>
                <button
                  type="button"
                  onClick={() => setFilterStatus("DRAFT")}
                  className={`h-9 rounded-md text-xs font-semibold border transition-all ${filterStatus === "DRAFT" ? "border-slate-600 bg-slate-100 text-slate-800 font-bold" : "border-slate-200 text-slate-600 bg-slate-50 hover:bg-slate-100"}`}
                >
                  Draft
                </button>
                <button
                  type="button"
                  onClick={() => setFilterStatus("CANCELED")}
                  className={`h-9 rounded-md text-xs font-semibold border transition-all ${filterStatus === "CANCELED" ? "border-rose-500 bg-rose-50 text-rose-700 font-bold" : "border-slate-200 text-slate-600 bg-slate-50 hover:bg-slate-100"}`}
                >
                  Canceled
                </button>
              </div>
            </div>

            {/* Payment Status */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Payment Status</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setFilterPaymentStatus("")}
                  className={`h-9 rounded-md text-xs font-semibold border transition-all ${!filterPaymentStatus ? "border-slate-800 bg-slate-800 text-white" : "border-slate-200 text-slate-600 bg-slate-50 hover:bg-slate-100"}`}
                >
                  All Payments
                </button>
                <button
                  type="button"
                  onClick={() => setFilterPaymentStatus("PAID")}
                  className={`h-9 rounded-md text-xs font-semibold border transition-all ${filterPaymentStatus === "PAID" ? "border-emerald-500 bg-emerald-50 text-emerald-700 font-bold" : "border-slate-200 text-slate-600 bg-slate-50 hover:bg-slate-100"}`}
                >
                  Paid
                </button>
                <button
                  type="button"
                  onClick={() => setFilterPaymentStatus("PARTIAL")}
                  className={`h-9 rounded-md text-xs font-semibold border transition-all ${filterPaymentStatus === "PARTIAL" ? "border-amber-500 bg-amber-50 text-amber-700 font-bold" : "border-slate-200 text-slate-600 bg-slate-50 hover:bg-slate-100"}`}
                >
                  Partial
                </button>
                <button
                  type="button"
                  onClick={() => setFilterPaymentStatus("PENDING")}
                  className={`h-9 rounded-md text-xs font-semibold border transition-all ${filterPaymentStatus === "PENDING" ? "border-rose-500 bg-rose-50 text-rose-700 font-bold" : "border-slate-200 text-slate-600 bg-slate-50 hover:bg-slate-100"}`}
                >
                  Pending
                </button>
              </div>
            </div>

            {/* Vendor / Supplier */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Vendor / Supplier</label>
              <ReusableSelect
                value={filterVendor}
                onValueChange={setFilterVendor}
                options={[
                  { label: "All Vendors", value: "" },
                  ...suppliersList.map(s => ({ label: s.name, value: s.id }))
                ]}
                placeholder="All Vendors"
                className="h-9 py-2 px-3 text-xs bg-slate-50 border-slate-200 rounded-lg font-semibold text-slate-750 hover:bg-white focus:bg-white shadow-none transition-colors"
              />
            </div>

            {/* Payment Method */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Payment Method</label>
              <ReusableSelect
                value={filterPaymentMethod}
                onValueChange={setFilterPaymentMethod}
                options={[
                  { label: "All Payment Methods", value: "" },
                  { label: "Cash", value: "CASH" },
                  { label: "Card", value: "CARD" },
                  { label: "UPI", value: "UPI" },
                  { label: "Bank Transfer", value: "BANK_TRANSFER" },
                  { label: "Credit", value: "CREDIT" }
                ]}
                placeholder="All Payment Methods"
                className="h-9 py-2 px-3 text-xs bg-slate-50 border-slate-200 rounded-lg font-semibold text-slate-750 hover:bg-white focus:bg-white shadow-none transition-colors"
              />
            </div>
          </div>
        </RightSidebarFilter>

        {/* ── Content ── */}
        {loading && filtered.length === 0 && !searchTerm && !debouncedSearch ? (
          <div className="p-3">
            <SkeletonLoader variant="table" rows={8} cols={6} />
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-zinc-400">
            <ReceiptText size={32} className="mb-3 opacity-30" />
            <p className="text-sm font-medium">No purchase orders found</p>
            <p className="text-xs mt-1">Try adjusting your filters</p>
          </div>
        ) : viewMode === "grid" ? (
          <div className="bg-white border border-slate-100 rounded-lg shadow-sm overflow-hidden flex flex-col flex-1 min-h-0">
            <div className="overflow-y-auto p-2.5 sm:p-4 flex-1 min-h-0">
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-5">
                {filtered.map((po) => (
                  <div key={po.id}>
                    <GridCard po={po} selected={selectedPurchases.has(po.id)} onClick={() => handleCardClick(po)} />
                  </div>
                ))}
              </div>
              <div ref={lastElementRef} className="h-4 w-full" />
              {loadingMore && <div className="py-4 text-center text-xs text-slate-500">Loading more...</div>}
            </div>
            <PaginationFooter
              loadedCount={items.length}
              totalCount={Math.max(items.length, totalCount || items.length)}
              filteredCount={filtered.length}
              isFilteredNarrowed={filtered.length !== items.length}
              itemLabel="purchases"
              hasMore={hasMore}
              loadingMore={loadingMore}
              onLoadMore={loadMore}
            />
          </div>
        ) : (
          <VerticalTable
            data={filtered}
            loadedCount={items.length}
            totalCount={Math.max(items.length, totalCount || items.length)}
            isFilteredNarrowed={filtered.length !== items.length}
            selectedIds={selectedPurchases}
            onSelect={(po) => toggleSelectPurchase(po.id)}
            lastElementRef={lastElementRef}
            loadingMore={loadingMore}
            onRefresh={() => setRefreshKey(prev => prev + 1)}
            hasMore={hasMore}
            onLoadMore={loadMore}
          />
        )}
      </div>
      <ConfirmDialog
        isOpen={showBulkCancelConfirm}
        onClose={() => setShowBulkCancelConfirm(false)}
        onConfirm={performBulkCancel}
        title="Cancel Purchases"
        message={`Are you sure you want to cancel these ${selectedPurchases.size} purchases? This action will reverse stock and cost changes.`}
        confirmText="Cancel Purchases"
        cancelText="Keep Purchases"
        variant="danger"
      />
      <ConfirmDialog
        isOpen={showBulkDeleteConfirm}
        onClose={() => setShowBulkDeleteConfirm(false)}
        onConfirm={performBulkDelete}
        title="Delete Purchases"
        message={`Are you sure you want to permanently delete ${selectedPurchases.size} selected purchase${selectedPurchases.size === 1 ? "" : "s"}? This action cannot be undone.`}
        confirmText={`Delete ${selectedPurchases.size} Purchase${selectedPurchases.size === 1 ? "" : "s"}`}
        cancelText="Keep Purchases"
        variant="danger"
      />
    </>
  );
};

export default PurchaseHistory;

