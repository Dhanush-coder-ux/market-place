import { ReusableSelect } from "@/components/ui/ReusableSelect";
import React, { useState, useMemo, useEffect, useCallback } from "react";
import {
  X, ArrowUp, ArrowDown,
  User, TrendingUp, TrendingDown, Activity,
  Filter,
  FileText, Layers, Hash, Zap, Copy, ExternalLink,
  ChevronRight, Eye, Trash2, RefreshCw
} from "lucide-react";

import { GradientButton, SearchBar, Button } from "@/components/ui";
import { StatCard } from "@/components/common/StatsCard";
import { TypeBadge } from "@/components/common/SuperUI";
import { AntBadge } from "@/components/ui/AntBadge";
import { useApi } from "@/context/ApiContext";
import { ENDPOINTS, getShopId, SHOP_ID } from "@/services/endpoints";
import { useHeader } from "@/context/HeaderContext";
import { ColumnPicker } from "@/components/common/ColumnPicker";
import { useNavigate, useLocation } from "react-router-dom";
import { useToast } from "@/context/ToastContext";
import { createPortal } from "react-dom";
import { RightSidebarFilter } from "@/components/common/RightSidebarFilter";
import { useInfiniteScroll } from "@/hooks/useInfiniteScroll";
import { stockMovAdjApi } from "@/services/api/stockMovAdj";
import SkeletonLoader from "@/components/common/SkeletonLoader";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { PaginationFooter, PaginationCountPill } from "@/components/common/PaginationFooter";

// ─── Types & Interfaces ──────────────────────────────────────────────────────

export type MovementType =
  | "OPENING"
  | "OPENING_STOCK"
  | "PURCHASE"
  | "PURCHASE_UPDATE"
  | "PURCHASE_CANCEL"
  | "PURCHASE_RETURN"
  | "SALES"
  | "ONLINE_SALES"
  | "OFFLINE_SALES"
  | "TRANSFER"
  | "STOCK_ADJUSTMENT"
  | "ADJUSTMENT"
  | "PO_PURCHASE"
  | "PRODUCTION"
  | "SALE_RETURN"
  | "SALES_RETURN"
  | "ONLINE_SALES_RETURN"
  | "OFFLINE_SALES_RETURN"
  | "SALES_EXCHANGE"
  | "OFFLINE_SALES_EXCHANGE"
  | "ONLINE_SALES_EXCHANGE"
  | "OFFLINE_EXCHANGE"
  | "ONLINE_EXCHANGE"
  | "OFFLINE_EXCHANGE_RETURN"
  | "ONLINE_EXCHANGE_RETURN"
  | "EXCHANGE";
export type StatusType = "Completed" | "Pending";

export interface Movement {
  id: string;
  fullId?: string;
  product: string;
  sku: string;
  type: MovementType;
  qty: number;
  stocks_before?: number;
  source: string;
  destination: string;
  ref: string;
  date: string;
  status: StatusType;
  user: string;
  notes: string;
  variant?: string;
  batch?: string;
  expiry_date?: string;
  manufacturing_date?: string;
  serial_numbers?: string[];
  current_stock?: number;
  productsList?: any[];
  skuLabel?: string;
  skuValue?: string;
}

// ─── Mock Data ───────────────────────────────────────────────────────────────

const WAREHOUSES = ["All Locations", "Warehouse A", "Warehouse B", "Store Front", "Cold Storage", "Returns Depot"];

// ─── Helpers ─────────────────────────────────────────────────────────────────

function parseMovementDate(dateVal?: any): Date {
  if (!dateVal) return new Date();
  if (dateVal instanceof Date) return dateVal;
  let str = String(dateVal).trim().replace(" ", "T");
  if (str.includes("T") && !str.endsWith("Z") && !str.includes("+") && !/[0-9]-[0-9]{2}:[0-9]{2}$/.test(str)) {
    const utcDate = new Date(str + "Z");
    if (!isNaN(utcDate.getTime())) return utcDate;
  }
  const parsed = new Date(str.includes("T") ? str : str + "T00:00:00");
  return isNaN(parsed.getTime()) ? new Date() : parsed;
}

function fmt(dateStr: string) {
  const d = parseMovementDate(dateStr);
  return d.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true });
}

function fmtDate(dateStr: string) {
  const d = parseMovementDate(dateStr);
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function fmtTime(dateStr: string) {
  const d = parseMovementDate(dateStr);
  return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
}

const formatStockValue = (val: number | null | undefined) => {
  if (val === null || val === undefined || isNaN(Number(val))) return '—';
  const n = Number(val);
  if (Math.abs(n % 1) < 0.0001) return Math.round(n).toString();
  return Number(n.toFixed(2)).toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
};



// Fixed styling helper to accommodate all MovementTypes

interface DetailDrawerProps {
  movement: Movement;
  onClose: () => void;
}

function DetailDrawer({ movement, onClose }: DetailDrawerProps) {
  const { showToast } = useToast();
  if (!movement) return null;

  const copyToClipboard = (e: React.MouseEvent, text: string) => {
    e.stopPropagation();
    navigator.clipboard.writeText(text);
    showToast("Copied to clipboard!", "success");
  };

  const isPositive = movement.qty > 0;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex justify-end" onClick={onClose}>
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity" />
      <div
        className="relative w-full max-w-md bg-white border-l border-slate-200 h-full overflow-y-auto shadow-2xl flex flex-col animate-in slide-in-from-right duration-300"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-white/80 sticky top-0 z-20 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-lg flex items-center justify-center text-white shadow-lg ${isPositive ? 'bg-[var(--mv-purchase-bg)] shadow-[var(--mv-purchase-bd)]' : 'bg-[var(--mv-preturn-bg)] shadow-[var(--mv-preturn-bd)]'}`}>
              {isPositive ? <TrendingUp size={20} /> : <TrendingDown size={20} />}
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-800  tracking-tight">Movement Detail</h3>
              <p className="text-[10px] text-slate-400 font-bold  ">REF: {movement.ref}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-all border border-transparent hover:border-slate-200">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 p-6 space-y-8">

          {/* Main Impact Hero */}
          <div className={`rounded-lg border-2 p-6 text-center space-y-4 shadow-sm transition-all ${isPositive ? 'bg-[var(--mv-purchase-bg)] border-[var(--mv-purchase-bd)]' : 'bg-[var(--mv-preturn-bg)] border-[var(--mv-preturn-bd)]'}`}>
            <div className="space-y-1">
              <p className="text-[10px] font-black text-slate-400  tracking-[0.2em]">Net Stock Impact</p>
              <div className="flex items-center justify-center gap-3">
                <span className={`text-4xl font-black tabular-nums ${isPositive ? 'text-[var(--ps-completed-tx)]' : 'text-[var(--ps-cancel-tx)]'}`}>
                  {isPositive ? `+${formatStockValue(movement.qty)}` : formatStockValue(movement.qty)}
                </span>
                <span className="text-slate-400 font-bold text-sm">Units</span>
              </div>
              {movement.current_stock !== undefined && (
                <p className="text-xs font-bold text-slate-500 mt-2">
                  Current Available Stock: <span className="text-slate-700">{formatStockValue(movement.current_stock)} units</span>
                </p>
              )}
            </div>

            {movement.stocks_before !== undefined && (
              <div className="grid grid-cols-3 gap-2 bg-white/80 p-3 rounded-lg border border-white shadow-sm">
                <div className="flex flex-col items-center">
                  <span className="text-[8px] font-black text-slate-400  tracking-tighter">Opening Stock</span>
                  <span className="text-xs font-bold text-slate-700">{formatStockValue(movement.stocks_before)}</span>
                </div>
                <div className="flex flex-col items-center border-x border-slate-100">
                  <span className={`text-[8px] font-black  tracking-tighter ${isPositive ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {isPositive ? "Stock In" : "Stock Out"}
                  </span>
                  <span className={`text-xs font-bold ${isPositive ? 'text-[var(--ps-completed-tx)]' : 'text-[var(--ps-cancel-tx)]'}`}>
                    {isPositive ? `+${formatStockValue(movement.qty)}` : formatStockValue(movement.qty)}
                  </span>
                </div>
                <div className="flex flex-col items-center">
                  <span className="text-[8px] font-black text-blue-400  tracking-tighter">Closing Stock</span>
                  <span className="text-xs font-bold text-[var(--mv-sales-tx)]">{formatStockValue((movement.stocks_before ?? 0) + movement.qty)}</span>
                </div>
              </div>
            )}

            <div className="inline-flex items-center px-3 py-1 rounded-full bg-white border border-slate-100 shadow-sm">
              <TypeBadge type={movement.type} />
            </div>
          </div>

          {/* Structured Inventory Path */}
          <div className="space-y-4">
            {movement.productsList && movement.productsList.length > 1 ? (
              <>
                <h4 className="text-[10px] font-black text-slate-400 tracking-[0.2em] px-1">Grouped Items Specification ({movement.productsList.length})</h4>
                <div className="space-y-3">
                  {movement.productsList.map((p, idx) => {
                    const hasSpec = p.variant || p.batch || (p.serial_numbers && p.serial_numbers.length > 0);
                    return (
                      <div key={idx} className="bg-slate-50 border border-slate-100 rounded-lg p-3 hover:bg-slate-100/55 hover:shadow-sm transition-all">
                        <div className="flex justify-between items-start gap-2 mb-1.5">
                          <div>
                            <p className="text-slate-800 font-bold text-xs leading-tight">{p.name}</p>
                            <span className="text-[9px] font-mono text-slate-400 mt-0.5 block">{p.skuLabel}: {p.skuValue}</span>
                          </div>
                          <span className={`text-xs font-black tabular-nums ${p.qty > 0 ? 'text-emerald-650' : 'text-rose-655'}`}>
                            {p.qty > 0 ? `+${formatStockValue(p.qty)}` : formatStockValue(p.qty)}
                          </span>
                        </div>
                        {hasSpec && (
                          <div className="flex flex-col gap-2 mt-2 pt-2 border-t border-slate-200/50">
                            {p.variant && (
                              <div className="pl-2.5 border-l-2 border-violet-200">
                                <AntBadge variant="at-variant" type="tag">{p.variant}</AntBadge>
                              </div>
                            )}
                            {p.batch && (
                              <div className="pl-2.5 border-l-2 border-amber-200">
                                <div className="bg-white border border-slate-100 rounded p-2 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
                                  <div className="flex justify-between items-center">
                                    <AntBadge variant="at-batch" type="tag">B: {p.batch}</AntBadge>
                                    <span className={`text-[10px] font-black ${p.qty > 0 ? 'text-[var(--ps-completed-tx)]' : 'text-[var(--ps-cancel-tx)]'}`}>Qty: {formatStockValue(p.qty)}</span>
                                  </div>
                                  {(p.expiry_date || p.manufacturing_date) && (
                                    <div className="flex gap-3 text-[9px] text-slate-400 mt-1 font-medium">
                                      {p.manufacturing_date && <span>MFG: {fmtDate(p.manufacturing_date)}</span>}
                                      {p.expiry_date && <span>EXP: {fmtDate(p.expiry_date)}</span>}
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}
                            {p.serial_numbers && p.serial_numbers.length > 0 && (
                              <div className="pl-2.5 border-l-2 border-blue-200">
                                <div className="bg-white border border-slate-100 rounded p-2 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
                                  <p className="text-[9px] font-black text-slate-400 mb-1.5 uppercase tracking-wider flex items-center gap-1">
                                    Serial Numbers
                                    <span className="bg-slate-100 text-slate-500 px-1 rounded-full text-[8px]">{p.serial_numbers.length}</span>
                                  </p>
                                  <div className="flex flex-wrap gap-1">
                                    {p.serial_numbers.map((sn: any, sIdx: number) => (
                                      <span key={sIdx} className="text-[9px] font-mono text-slate-600 bg-slate-50 border border-slate-200 px-1.5 py-0.5 rounded-xl font-bold">{typeof sn === 'object' ? ((sn as any).name || (sn as any).id) : sn}</span>
                                    ))}
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <>
                <h4 className="text-[10px] font-black text-slate-400  tracking-[0.2em] px-1">Inventory Specification Path</h4>

                {/* Product Level */}
                <div className="relative pl-6 before:absolute before:left-[11px] before:top-8 before:bottom-0 before:w-0.5 before:bg-slate-100">
                  <div className="relative group mb-4">
                    <div className="absolute -left-[19px] top-1.5 w-4 h-4 rounded-full border-2 border-blue-500 bg-white z-10" />
                    <div className="bg-blue-50/40 border border-[var(--mv-sales-bd)] rounded-lg p-4 transition-all hover:bg-[var(--mv-sales-bg)] hover:shadow-md hover:shadow-blue-500/5">
                      <div className="flex items-center gap-2 text-[var(--mv-sales-tx)] font-black text-[10px]   mb-1">
                        <Layers size={12} /> Product Root
                      </div>
                      <p className="text-slate-800 font-bold text-base leading-tight">{movement.product}</p>
                      <div className="flex items-center gap-2 mt-2">
                        <span className="text-[10px] font-mono text-slate-400 bg-white px-2 py-0.5 rounded-xl border border-slate-100">{movement.skuLabel}: {movement.skuValue}</span>
                        <button onClick={(e) => copyToClipboard(e, movement.id)} className="text-[9px] font-bold text-blue-500 hover:underline">Copy ID</button>
                      </div>
                    </div>
                  </div>

                  {/* Variant Level */}
                  {movement.variant && (
                    <div className="relative group mb-4">
                      <div className="absolute -left-[19px] top-1.5 w-4 h-4 rounded-full border-2 border-violet-500 bg-white z-10" />
                      <div className="bg-violet-50/40 border border-[var(--at-variant-bd)] rounded-lg p-4 ml-2 transition-all hover:bg-[var(--mv-sales-bg)] hover:shadow-md hover:shadow-violet-500/5">
                        <div className="flex items-center gap-2 text-[var(--at-variant-tx)] font-black text-[10px]   mb-1">
                          <Activity size={12} /> Variant Configuration
                        </div>
                        <p className="text-slate-800 font-bold text-sm">{movement.variant}</p>
                      </div>
                    </div>
                  )}

                  {/* Batch Level */}
                  {movement.batch && (
                    <div className="relative group mb-4">
                      <div className="absolute -left-[19px] top-1.5 w-4 h-4 rounded-full border-2 border-amber-500 bg-white z-10" />
                      <div className="bg-amber-50/40 border border-[var(--at-batch-bd)] rounded-lg p-4 ml-4 transition-all hover:bg-[var(--mv-sales-bg)] hover:shadow-md hover:shadow-amber-500/5">
                        <div className="flex items-center gap-2 text-[var(--at-batch-tx)] font-black text-[10px]   mb-1">
                          <Hash size={12} /> Batch Identifier
                        </div>
                        <p className="text-slate-800 font-bold text-sm mb-2">{movement.batch}</p>

                        {(movement.expiry_date || movement.manufacturing_date) && (
                          <div className="space-y-1.5 border-t border-[var(--at-batch-bd)] pt-2 mt-2">
                            {movement.manufacturing_date && (
                              <div className="flex justify-between items-center text-[10px]">
                                <span className="text-[var(--at-batch-tx)]/70 font-bold  tracking-tight">MFG Date</span>
                                <span className="text-slate-700 font-bold">{fmtDate(movement.manufacturing_date)}</span>
                              </div>
                            )}
                            {movement.expiry_date && (
                              <>
                                <div className="flex justify-between items-center text-[10px]">
                                  <span className="text-[var(--at-batch-tx)]/70 font-bold  tracking-tight">EXP Date</span>
                                  <span className="text-slate-700 font-bold">{fmtDate(movement.expiry_date)}</span>
                                </div>
                                <div className="flex justify-between items-center bg-white/50 rounded-lg px-2 py-1 mt-1">
                                  <span className="text-[9px] font-black text-rose-500  ">Remaining</span>
                                  <span className="text-[10px] font-black text-[var(--ps-cancel-tx)] tabular-nums">
                                    {(() => {
                                      const diff = new Date(movement.expiry_date).getTime() - new Date().getTime();
                                      const days = Math.ceil(diff / (1000 * 3600 * 24));
                                      return days > 0 ? `${days} Days` : "Expired";
                                    })()}
                                  </span>
                                </div>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Serial Numbers Level */}
                  {movement.serial_numbers && movement.serial_numbers.length > 0 && (
                    <div className="relative group">
                      <div className="absolute -left-[19px] top-1.5 w-4 h-4 rounded-full border-2 border-emerald-500 bg-white z-10" />
                      <div className="bg-emerald-50/30 border border-[var(--ps-completed-bd)] rounded-lg p-4 ml-6 transition-all hover:bg-[var(--mv-sales-bg)] hover:shadow-md hover:shadow-emerald-500/5">
                        <div className="flex items-center gap-2 text-[var(--ps-completed-tx)] font-black text-[10px]   mb-3">
                          <Zap size={12} fill="currentColor" /> Unique Serials ({movement.serial_numbers.length})
                        </div>
                        <div className="flex flex-wrap gap-1.5 max-h-[120px] overflow-y-auto custom-scrollbar pr-1">
                          {movement.serial_numbers.map((sn, i) => (
                            <span key={i} className="px-2 py-1 rounded-xl bg-white border border-[var(--ps-completed-bd)] text-emerald-700 font-mono text-[10px] font-bold shadow-sm">
                              {typeof sn === 'object' ? ((sn as any).name || (sn as any).id) : sn}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Context Details */}
          <div className="grid grid-cols-2 gap-3 pt-4 border-t border-slate-100">
            <div className="bg-slate-50 rounded-lg p-4 border border-slate-100">
              <p className="text-[10px] font-bold text-slate-400   mb-1.5">Source</p>
              <p className="text-slate-900 font-bold text-xs">{movement.source}</p>
            </div>
            <div className="bg-slate-50 rounded-lg p-4 border border-slate-100">
              <p className="text-[10px] font-bold text-slate-400   mb-1.5">Destination</p>
              <p className="text-slate-900 font-bold text-xs">{movement.destination}</p>
            </div>
          </div>

          {/* Timeline & Metadata */}
          <div className="space-y-3 pt-2">
            <div className="flex items-center gap-3 text-xs text-slate-600 bg-slate-50 rounded-lg p-4 border border-slate-100">
              <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center shadow-sm text-slate-400 border border-slate-200">🕐</div>
              <div>
                <p className="text-[10px] font-bold text-slate-400  tracking-tight">Processed At</p>
                <span className="font-bold text-slate-700">{fmt(movement.date)}</span>
              </div>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-600 bg-slate-50 rounded-lg p-4 border border-slate-100">
              <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center shadow-sm text-slate-400 border border-slate-200">
                <User size={16} />
              </div>
              <div>
                <p className="text-[10px] font-bold text-slate-400  tracking-tight">Executed By</p>
                <span className="font-bold text-slate-700">{movement.user}</span>
              </div>
            </div>
          </div>

          {/* Notes Card */}
          {movement.notes && (
            <div className="bg-[var(--mv-sales-bg)] rounded-lg p-4 border border-[var(--mv-sales-bd)]/50">
              <div className="flex items-center gap-2 text-[var(--mv-sales-tx)] font-bold text-[10px]   mb-2">
                <FileText size={14} /> Description / Reason
              </div>
              <p className="text-slate-700 text-xs leading-relaxed font-medium">{movement.notes}</p>
            </div>
          )}

        </div>

        {/* Footer actions */}
        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/30 flex gap-3 sticky bottom-0">
          <button
            onClick={onClose}
            className="flex-1 h-11 rounded-lg bg-white border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50 transition-all shadow-sm active:scale-95"
          >
            Close View
          </button>
        </div>

      </div>
    </div>,
    document.body
  );
}

function AddMovementModal({ onClose }: { onClose: () => void }) {
  // Use real types for the form dropdown
  const formTypes = ["PURCHASE", "PO_PURCHASE", "PURCHASE_UPDATE", "SALES", "TRANSFER", "STOCK_ADJUSTMENT", "SALE_RETURN"];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" onClick={onClose}>
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" />
      <div className="relative bg-white border border-slate-200 rounded-lg shadow-2xl w-full max-w-lg mx-4 p-6" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-semibold text-slate-900">Add Stock Movement</h2>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="space-y-4">
          {[
            ["Product Name / SKU", "text", "e.g. Wireless Headphones"],
            ["Movement Type", "select", formTypes],
            ["Quantity", "number", "e.g. 50"],
            ["Source Location", "select", WAREHOUSES.slice(1)],
            ["Destination", "select", WAREHOUSES.slice(1)],
            ["Reference", "text", "Order ID / Invoice ID"],
            ["Notes", "textarea", "Optional remarks"]
          ].map(([label, type, placeholder]) => (
            <div key={label as string}>
              <label className="block text-xs text-slate-500 font-semibold   mb-1.5">{label as string}</label>
              {type === "select" ? (
                <ReusableSelect
                  value=""
                  placeholder="Select option"
                  onValueChange={() => {}}
                  options={(placeholder as string[]).map(o => ({ label: o.replace('_', ' '), value: o }))}
                />
              ) : type === "textarea" ? (
                <textarea rows={2} className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2.5 text-slate-900 text-sm font-medium placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 resize-none shadow-sm transition-all" placeholder={placeholder as string} />
              ) : (
                <input type={type as string} className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2.5 text-slate-900 text-sm font-medium placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 shadow-sm transition-all" placeholder={placeholder as string} />
              )}
            </div>
          ))}
        </div>
        <div className="flex gap-3 mt-8">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-medium transition-colors shadow-sm">Cancel</button>
          <button onClick={onClose} className="flex-1 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors shadow-md shadow-blue-500/20">Save Movement</button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function StockMovementPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const isCleanMode = new URLSearchParams(location.search).get("mode") === "clean";

  const handleOpenNewTab = () => {
    window.open(`${window.location.pathname}?mode=clean`, "_blank", "noopener,noreferrer");
  };

  const { setActions } = useHeader();
  const [refreshKey, setRefreshKey] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [search, setSearch] = useState(() => {
    return location.state?.product?.name || location.state?.product?.ui_id || "";
  });
  const [typeFilter, setTypeFilter] = useState("All");
  const [statusFilter, setStatus] = useState("All");
  const [warehouseFilter, setWH] = useState("All Locations");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [selectedMvt, setSelected] = useState<Movement | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [sortField, setSort] = useState<"date" | "qty">("date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const { showToast } = useToast();

  const handleRefresh = useCallback(() => {
    setIsRefreshing(true);
    window.dispatchEvent(new CustomEvent('clear-api-cache'));
    setRefreshKey(prev => prev + 1);
    setTimeout(() => setIsRefreshing(false), 800);
  }, []);

  const copyToClipboard = (e: React.MouseEvent, text: string) => {
    e.stopPropagation();
    navigator.clipboard.writeText(text);
    showToast("Copied to clipboard!", "success");
  };

  // Dynamic Column State
  const [availableKeys] = useState<string[]>(["source", "destination", "user", "notes"]);
  const [selectedKeys, setSelectedKeys] = useState<string[]>(() => {
    const saved = localStorage.getItem('stock_movement_columns');
    const parsed = saved ? JSON.parse(saved) : ["user", "notes"];
    return parsed.filter((k: string) => k !== "sku" && k !== "ref");
  });
  const [isFilterOpen, setIsFilterOpen] = useState(false);

  const { getData, postData, getLastError } = useApi();

  // --- Header Actions ---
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
            className="h-8 w-8 flex items-center justify-center rounded-lg border border-slate-200 text-slate-650 bg-white hover:bg-slate-50 active:scale-95 transition-all shadow-sm shrink-0"
            title="Open in New Tab"
          >
            <ExternalLink size={13} />
          </button>
        )}

        <GradientButton
          onClick={() => navigate("/stock-adjustment")}
          className="h-8 flex items-center px-4 text-[12px] rounded-lg"
        >
          + Add Adjustment
        </GradientButton>
      </div>
    );
    return () => setActions(null);
  }, [setActions, navigate, isCleanMode, isRefreshing, handleRefresh]);

  const { setBottomActions } = useHeader();
  const [selectedMovements, setSelectedMovements] = useState<Set<string>>(new Set());
  const [showBulkDeleteDialog, setShowBulkDeleteDialog] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const toggleSelectMovement = (id: string) => {
    setSelectedMovements(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const [directionFilter, setDirectionFilter] = useState<"ALL" | "IN" | "OUT">("ALL");
  const [analyticsStats, setAnalyticsStats] = useState<any>(null);
  const [summaryStats, setSummaryStats] = useState<{ total: number; totalIn: number; totalOut: number; totalInCount: number; totalOutCount: number }>({
    total: 0,
    totalIn: 0,
    totalOut: 0,
    totalInCount: 0,
    totalOutCount: 0,
  });

  useEffect(() => {
    getData(ENDPOINTS.ANALYTICS_STOCKMOVADJ_OVERALL, { shop_id: SHOP_ID })
      .then((res) => {
        const data = res?.data ?? res;
        if (data) {
          setAnalyticsStats({ overview: { stock_adjustment: data } });
        }
      })
      .catch(() => { });

    stockMovAdjApi.getStockMovementsByShop(SHOP_ID, { limit: "100", offset: "1" }).then((res: any) => {
      if (res && res.data) {
        const rawList = Array.isArray(res.data) ? res.data : (res.data.datas || res.data.movements || []);
        let inSum = 0;
        let outSum = 0;
        let inCount = 0;
        let outCount = 0;
        rawList.forEach((m: any) => {
          const items = m.items || m.productsList || [];
          let hasIn = false;
          let hasOut = false;
          if (items.length > 0) {
            items.forEach((p: any) => {
              const q = Number(p.qty) || 0;
              if (q > 0) { inSum += q; hasIn = true; }
              else if (q < 0) { outSum += Math.abs(q); hasOut = true; }
            });
          } else {
            const q = Number(m.qty) || 0;
            if (q > 0) { inSum += q; hasIn = true; }
            else if (q < 0) { outSum += Math.abs(q); hasOut = true; }
          }
          if (hasIn) inCount++;
          if (hasOut) outCount++;
        });
        setSummaryStats({
          total: rawList.length,
          totalIn: Number(inSum.toFixed(2)),
          totalOut: Number(outSum.toFixed(2)),
          totalInCount: inCount,
          totalOutCount: outCount,
        });
      }
    }).catch(() => {});
  }, [getData, refreshKey]);

  const handleBulkDelete = useCallback(() => {
    if (selectedMovements.size === 0) return;
    setShowBulkDeleteDialog(true);
  }, [selectedMovements.size]);

  const performBulkDelete = useCallback(async () => {
    if (selectedMovements.size === 0) return;
    const ids = Array.from(selectedMovements);
    const shopId = getShopId() || SHOP_ID;
    setBulkDeleting(true);
    try {
      const res: any = await postData(`${ENDPOINTS.STOCK_MOV_ADJ}/${shopId}/bulk-delete`, { ids });
      if (!res) {
        showToast(getLastError() || "Failed to delete selected stock movements.", "error");
        return;
      }
      const resData = res?.data || res;
      const deletedCount = resData?.deleted_count ?? ids.length;
      const failedCount = resData?.failed_count ?? 0;
      const total = resData?.total ?? ids.length;

      if (failedCount === 0) {
        showToast(`Successfully deleted ${deletedCount} stock movement${deletedCount === 1 ? "" : "s"}.`, "success");
      } else if (deletedCount > 0) {
        showToast(`Deleted ${deletedCount} of ${total} stock movements. ${failedCount} could not be deleted.`, "warning");
      } else {
        showToast(`Could not delete selected stock movements (${failedCount} failed).`, "error");
      }

      setShowBulkDeleteDialog(false);
      setSelectedMovements(new Set());
      window.dispatchEvent(new CustomEvent('clear-api-cache'));
      setRefreshKey(prev => prev + 1);
    } finally {
      setBulkDeleting(false);
    }
  }, [selectedMovements, postData, getLastError, showToast]);

  useEffect(() => {
    if (selectedMovements.size >= 1) {
      setBottomActions(
        <div className="flex items-center justify-between w-full animate-in fade-in slide-in-from-right-4 duration-300">
          <div className="flex items-center gap-3">
            <div className="w-7 h-7 rounded-md bg-blue-500 text-white flex items-center justify-center text-[10px] font-black shrink-0">
              <Activity size={14} />
            </div>
            <div>
              <p className="text-[12px] font-bold text-slate-800 leading-tight">
                Selected {selectedMovements.size} Stock Movement{selectedMovements.size === 1 ? "" : "s"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedMovements(new Set())}
              className="h-8 px-3 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 font-semibold text-[11px] transition-colors"
            >
              Deselect
            </button>
            <button
              type="button"
              onClick={handleBulkDelete}
              className="h-8 px-3 rounded-md border border-red-200 bg-red-600 hover:bg-red-700 text-white font-bold text-[11px] transition-colors flex items-center gap-1.5"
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
  }, [selectedMovements, setBottomActions, handleBulkDelete]);

  const fetchPage = useCallback(async (limit: number, offset: number, filters: any) => {
    const params: any = {
      limit: limit.toString(),
      offset: offset.toString(),
      include_meta: "true",
    };

    if (filters.search) params.q = filters.search;
    if (filters.type && filters.type !== "All") params.type = filters.type;
    if (filters.dateFrom) params.from_date = filters.dateFrom;
    if (filters.dateTo) params.to_date = filters.dateTo;

    const targetShopId = getShopId() || SHOP_ID;
    const adjRes = await stockMovAdjApi.getStockMovementsByShop(targetShopId, params);
    const rawData = adjRes?.data;
    const aData: any[] = Array.isArray(rawData)
      ? rawData
      : (rawData?.movements ?? rawData?.datas ?? []);
    const total: number = rawData?.total_count ?? rawData?.total ?? 0;

    // Map type string to MovementType
    const mapType = (t: string): string => {
      return t ? t.toUpperCase() : "ADJUSTMENT";
    };

    const resolveMovementUser = (a: any, finalType?: string): string => {
      const typeStr = String(finalType || a?.movement_type || a?.type || "").toUpperCase();
      const descStr = String(a?.description || "").toLowerCase();
      const addedByStr = String(a?.added_by || "");
      const roleStr = String(a?.user_info?.role || a?.role || "").toLowerCase();
      const originStr = String(a?.additional_infos?.origin || a?.origin || "").toUpperCase();

      const isOnlineOrder =
        typeStr.includes("ONLINE") ||
        descStr.includes("online") ||
        addedByStr.includes("(Online)") ||
        roleStr === "customer" ||
        originStr.includes("ONLINE");

      const acceptedBy =
        a?.accepted_by ||
        a?.additional_infos?.accepted_by ||
        a?.status_updated_by ||
        a?.additional_infos?.status_updated_by ||
        a?.additional_infos?.order_accepted_by ||
        a?.additional_infos?.executed_by ||
        a?.executed_by;

      if (isOnlineOrder) {
        if (acceptedBy && String(acceptedBy).trim() && !String(acceptedBy).includes("(Online)")) {
          return String(acceptedBy);
        }
        // If not accepted yet or fallback, avoid customer name and show Staff / Merchant or System
        if (
          addedByStr &&
          !addedByStr.includes("(Online)") &&
          roleStr !== "customer" &&
          addedByStr.toLowerCase() !== "customer" &&
          addedByStr.toLowerCase() !== "system" &&
          !descStr.includes(addedByStr.toLowerCase())
        ) {
          return addedByStr;
        }
        return "Staff / Merchant";
      }

      return String(
        acceptedBy ||
        a?.added_by ||
        a?.user_name ||
        a?.user_info?.name ||
        a?.user ||
        a?.executed_by ||
        a?.performed_by ||
        "System"
      );
    };

    const adjMovements: Movement[] = aData.map((a: any) => {
      const finalType = mapType(a.movement_type || a.type || "");
      const dateStr = String(a.created_at || a.adjusted_date || a.date || a.updated_at || new Date().toISOString());

      const items: any[] = Array.isArray(a.products) ? a.products : (Array.isArray(a.items) ? a.items : []);
      const productsList = items.map((item: any) => {
        const isDecrement = item.type === "DECREMENT";
        const stocksAdj = item.stock_infos?.stocks || item.stocks_adjusted || item.stocks || 0;
        const stocksBefore = item.stock_infos?.stocks_before ?? item.stocks_before ?? 0;
        const stocksAfter = item.stock_infos?.stocks_after ?? item.stocks_after ?? 0;

        const qty = isDecrement ? -Math.abs(Number(stocksAdj)) : Math.abs(Number(stocksAdj));
        const rawSku = item.sku || item.datas?.sku || item.custom_fields?.sku || "";
        const uiId = item.ui_id || item.id || "";
        const hasSku = !!rawSku;
        const skuLabel = hasSku ? "SKU" : "ID";
        const skuValue = hasSku ? rawSku : uiId;

        return {
          name: item.name || item.product_id || item.inventory_id || "—",
          sku: item.ui_id || item.id?.slice(0, 8) || "",
          rawSku,
          uiId,
          skuLabel,
          skuValue,
          qty,
          stocks_before: Number(stocksBefore),
          current_stock: Number(stocksAfter),
          variant: item.variant_infos?.variant_name || item.variant || item.variant_id || "",
          batch: item.batch_infos?.batch_name || item.batch_infos?.name || item.batch || item.batch_id || "",
          serial_numbers: Array.isArray(item.serial_numbers) ? item.serial_numbers : (Array.isArray(item.serial_info) ? item.serial_info : []),
        };
      });

      // Determine source/destination based on type
      let source = "System";
      let destination = "Warehouse";
      if (finalType.includes("EXCHANGE")) {
        const firstDir = String(items[0]?.type || a.type || "").toUpperCase();
        const firstQty = productsList[0]?.qty ?? 0;
        const isInbound = firstDir === "INCREMENT" || (firstDir !== "DECREMENT" && firstQty >= 0);
        source = isInbound ? "Customer" : "Warehouse";
        destination = isInbound ? "Warehouse" : "Customer";
      } else if (finalType.includes("SALES")) {
        source = finalType.includes("RETURN") ? "Customer" : "Warehouse";
        destination = finalType.includes("RETURN") ? "Warehouse" : "Customer";
      } else if (finalType.includes("PURCHASE") || finalType.includes("PO_")) {
        source = "Supplier";
        destination = "Warehouse";
      } else if (finalType.includes("ADJUSTMENT")) {
        source = "Stock";
        destination = "Adjusted";
      }

      const firstItem = productsList[0] ?? { name: "—", sku: "", skuLabel: "ID", skuValue: "", qty: 0, stocks_before: 0, current_stock: 0, variant: "", batch: "", serial_numbers: [] };
      const smId = a.stock_movement_id || a.id;

      return {
        id: a.ui_id || smId?.slice(0, 8).toUpperCase() || "—",
        fullId: smId,
        product: firstItem.name,
        sku: firstItem.sku,
        skuLabel: firstItem.skuLabel,
        skuValue: firstItem.skuValue,
        type: finalType as MovementType,
        qty: firstItem.qty,
        stocks_before: firstItem.stocks_before,
        source,
        destination,
        ref: a.ui_id ? `REF-${a.ui_id}` : (smId?.slice(0, 8).toUpperCase() || "—"),
        date: dateStr,
        status: "Completed" as StatusType,
        user: resolveMovementUser(a, finalType),
        notes: a.description || "",
        variant: firstItem.variant,
        batch: firstItem.batch,
        serial_numbers: firstItem.serial_numbers,
        current_stock: firstItem.current_stock,
        productsList,
      };
    });

    return {
      items: adjMovements,
      hasMore: total > 0 ? aData.length === limit && (offset * limit) < total : aData.length === limit,
      stats: null,
      total
    };
  }, [getData, refreshKey]);


  const filters = useMemo(() => ({
    search: debouncedSearch,
    type: typeFilter,
    status: statusFilter,
    warehouse: warehouseFilter,
    dateFrom,
    dateTo,
    sortField,
    sortDir,
    refreshKey,
  }), [debouncedSearch, typeFilter, statusFilter, warehouseFilter, dateFrom, dateTo, sortField, sortDir, refreshKey]);

  const { items: filtered, loading, loadingMore, hasMore, totalCount, lastElementRef, loadMore } = useInfiniteScroll({
    fetchPage,
    filters,
    limit: 100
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

  const pageData = useMemo(() => {
    let result = [...filtered];

    if (debouncedSearch) {
      const lower = debouncedSearch.toLowerCase();
      result = result.filter(m =>
        (m.product && m.product.toLowerCase().includes(lower)) ||
        (m.sku && m.sku.toLowerCase().includes(lower)) ||
        (m.id && m.id.toLowerCase().includes(lower)) ||
        (m.fullId && m.fullId.toLowerCase().includes(lower)) ||
        (m.ref && m.ref.toLowerCase().includes(lower)) ||
        (m.batch && m.batch.toLowerCase().includes(lower)) ||
        (m.variant && m.variant.toLowerCase().includes(lower)) ||
        (m.type && m.type.toLowerCase().includes(lower)) ||
        (m.skuValue && m.skuValue.toLowerCase().includes(lower))
      );
    }

    if (directionFilter === "IN") {
      result = result.filter(m => (m.qty > 0) || (m.productsList && m.productsList.some((p: any) => Number(p.qty) > 0)));
    } else if (directionFilter === "OUT") {
      result = result.filter(m => (m.qty < 0) || (m.productsList && m.productsList.some((p: any) => Number(p.qty) < 0)));
    }

    if (typeFilter && typeFilter !== "All") {
      result = result.filter(m => m.type.toUpperCase() === typeFilter.toUpperCase());
    }

    if (dateFrom) {
      const from = new Date(dateFrom).setHours(0, 0, 0, 0);
      result = result.filter(m => new Date(m.date).getTime() >= from);
    }

    if (dateTo) {
      const to = new Date(dateTo).setHours(23, 59, 59, 999);
      result = result.filter(m => new Date(m.date).getTime() <= to);
    }

    result.sort((a, b) => {
      if (sortField === "date") {
        const timeB = parseMovementDate(b.date).getTime();
        const timeA = parseMovementDate(a.date).getTime();
        if (timeB !== timeA) {
          return sortDir === "desc" ? timeB - timeA : timeA - timeB;
        }
        const idB = String(b.fullId || b.id || "");
        const idA = String(a.fullId || a.id || "");
        return sortDir === "desc" ? idB.localeCompare(idA) : idA.localeCompare(idB);
      } else {
        const diff = Math.abs(b.qty) - Math.abs(a.qty);
        return sortDir === "desc" ? diff : -diff;
      }
    });

    return result;
  }, [filtered, directionFilter, debouncedSearch, typeFilter, dateFrom, dateTo, sortField, sortDir]);





  function toggleSort(field: "date" | "qty") {
    if (sortField === field) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSort(field); setSortDir("desc"); }
  }

  function resetFilters() {
    setDirectionFilter("ALL"); setSearch(""); setTypeFilter("All"); setStatus("All"); setWH("All Locations"); setDateFrom(""); setDateTo("");
  }



  const SortBtn = ({ field, label, align = "left" }: { field: "date" | "qty", label: string, align?: "left" | "right" }) => (
    <button onClick={() => toggleSort(field)} className={`flex items-center gap-1 text-slate-500 hover:text-[var(--mv-sales-tx)] transition-colors font-semibold group w-full ${align === "right" ? "justify-end" : "justify-start"}`}>
      <span>{label}</span>
      <span className={`transition-opacity ${sortField === field ? "opacity-100 text-[var(--mv-sales-tx)]" : "opacity-0 group-hover:opacity-40"}`}>
        {sortDir === "asc" && sortField === field ? <ArrowUp className="w-3.5 h-3.5" /> : <ArrowDown className="w-3.5 h-3.5" />}
      </span>
    </button>
  );

  if (loading && pageData.length === 0) {
    return (
      <div className="flex-1 p-6">
        <SkeletonLoader variant="list" rows={8} showStats={true} />
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 font-sans w-full overflow-hidden relative">
      <style>{`
        .font-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace !important; }
        @keyframes slideIn { from { transform: translateX(100%); opacity:0 } to { transform: translateX(0); opacity:1 } }
        ::-webkit-scrollbar { width:6px; height:6px; } 
        ::-webkit-scrollbar-track { background:#f4f7fb } 
        ::-webkit-scrollbar-thumb { background:#cbd5e1; border-radius:3px }
        ::-webkit-scrollbar-thumb:hover { background:#94a3b8; }
      `}</style>

      {/* ── Summary Cards ── */}
      {!isCleanMode && (
        <div className="flex gap-3 overflow-x-auto pb-1 scrollbar-none">
          <StatCard
            label="All Movements"
            value={(analyticsStats?.overview?.stock_adjustment?.total_stockmovadj ?? summaryStats.total).toString()}
            icon={Activity}
            iconBg="bg-blue-50"
            iconColor="text-blue-600"
            subValue="Every stock movement"
            onClick={() => setDirectionFilter("ALL")}
            className={directionFilter === "ALL" ? "ring-2 ring-blue-500 border-blue-400 bg-blue-50/20" : "hover:border-blue-200"}
          />
          <StatCard
            label="Stock In"
            value={(analyticsStats?.overview?.stock_adjustment?.total_stockmovadj_increments_count ?? summaryStats.totalInCount ?? 0).toString()}
            icon={TrendingUp}
            iconBg="bg-emerald-50"
            iconColor="text-emerald-600"
            valueColor="text-emerald-600 font-bold"
            subValue="Purchase, Opening Stock, Sales Return, Sales Exchange, Positive Adjustment"
            onClick={() => setDirectionFilter(prev => prev === "IN" ? "ALL" : "IN")}
            className={directionFilter === "IN" ? "ring-2 ring-emerald-500 border-emerald-400 bg-emerald-50/20" : "hover:border-emerald-200"}
          />
          <StatCard
            label="Stock Out"
            value={(analyticsStats?.overview?.stock_adjustment?.total_stockmovadj_decrements_count ?? summaryStats.totalOutCount ?? 0).toString()}
            icon={TrendingDown}
            iconBg="bg-rose-50"
            iconColor="text-rose-600"
            valueColor="text-rose-600 font-bold"
            subValue="Sales, Purchase Return, or Negative Adjustment"
            onClick={() => setDirectionFilter(prev => prev === "OUT" ? "ALL" : "OUT")}
            className={directionFilter === "OUT" ? "ring-2 ring-rose-500 border-rose-400 bg-rose-50/20" : "hover:border-rose-200"}
          />
        </div>
      )}

      {/* ── Filter & Search Section ── */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-2.5 px-3 sm:px-3.5 flex flex-wrap items-center gap-2 shadow-xs mt-2">
        <SearchBar
          value={search}
          onChange={e => setSearch(e.target.value)}
          onClear={() => setSearch("")}
          placeholder="Search product, SKU, movement ID…"
          size="sm"
          className="w-full sm:w-72 md:w-80 shrink-0"
        />

        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => setIsFilterOpen(true)}
            className={Boolean(dateFrom || dateTo) ? "border-blue-200 text-[var(--mv-sales-tx)] bg-[var(--mv-sales-bg)]" : ""}
            title="Filters"
          >
            <Filter size={14} />
            Filters
            {(Boolean(dateFrom || dateTo)) && <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />}
          </Button>

          <ColumnPicker
            availableKeys={availableKeys}
            selectedKeys={selectedKeys}
            onApply={setSelectedKeys}
            storageKey="stock_movement_columns"
            className="h-8 px-3 rounded-md border text-xs font-semibold flex items-center gap-1.5 active:scale-95 transition-all shadow-sm shrink-0 "
          />
        </div>

        {(!loading || filtered.length > 0) && (
          <div className="ml-auto shrink-0">
            <PaginationCountPill
              loadedCount={filtered.length}
              totalCount={Math.max(filtered.length, totalCount || filtered.length)}
              filteredCount={pageData.length}
              isFilteredNarrowed={pageData.length !== filtered.length}
              itemLabel="movements"
              icon={<Activity size={13} className="text-slate-500 shrink-0" />}
            />
          </div>
        )}
      </div>

      <RightSidebarFilter
        isOpen={isFilterOpen}
        onClose={() => setIsFilterOpen(false)}
        onApply={() => { }}
        onClear={resetFilters}
        title="Stock Movement Filters"
      >
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <div className="space-y-1.5 flex-1">
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">From</label>
              <input
                type="date"
                value={dateFrom}
                onChange={e => setDateFrom(e.target.value)}
                className="w-full h-9 px-3 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-750 focus:outline-none focus:border-slate-300 focus:bg-white transition-colors"
              />
            </div>
            <div className="space-y-1.5 flex-1">
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">To</label>
              <input
                type="date"
                value={dateTo}
                onChange={e => setDateTo(e.target.value)}
                className="w-full h-9 px-3 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-750 focus:outline-none focus:border-slate-300 focus:bg-white transition-colors"
              />
            </div>
          </div>
        </div>
      </RightSidebarFilter>

      {/* ── Table Section ── */}
      <div className="bg-white border border-slate-100 rounded-lg shadow-sm min-w-0 overflow-hidden flex flex-col flex-1 min-h-0 mt-2">
        {/* Mobile Card View */}
        <div className="md:hidden flex-1 overflow-y-auto p-2.5 space-y-2.5">
          {pageData.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-400 font-medium">No movements found.</div>
          ) : (
            pageData.map((m, idx) => {
              const hasList = m.productsList && m.productsList.length > 1;
              const firstProd = m.productsList?.[0] || {};
              const totalQty = hasList ? m.productsList!.reduce((sum, p) => sum + p.qty, 0) : m.qty;
              const currentStockVal = (() => {
                const prods = m.productsList;
                if (!prods || prods.length === 0) {
                  const sb = m.stocks_before;
                  if (sb === undefined || sb === null) return null;
                  return sb + (firstProd.qty ?? m.qty);
                }
                let total = 0;
                for (const p of prods) {
                  const sb = p.stocks_before;
                  if (sb === undefined || sb === null) return null;
                  total += sb + p.qty;
                }
                return total;
              })();
              const selectionId = m.fullId || m.id;
              const isSelected = selectedMovements.has(selectionId);

              return (
                <div
                  key={`mob-mvt-${m.id}-${idx}`}
                  onClick={() => setSelected(m)}
                  className={`rounded-xl border p-3 transition-all active:scale-[0.99] cursor-pointer ${
                    isSelected ? "border-blue-400 bg-blue-50/30" : "border-slate-200 bg-white shadow-xs"
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelectMovement(selectionId)}
                      onClick={(e) => e.stopPropagation()}
                      className="mt-1 rounded border-slate-300 text-blue-600 focus:ring-blue-500/20 w-4 h-4 shrink-0"
                    />
                    <div className={`w-9 h-9 rounded-lg bg-gradient-to-br flex items-center justify-center text-white text-xs font-black shrink-0 ${totalQty > 0 ? "from-emerald-500 to-emerald-400" : "from-rose-500 to-rose-400"}`}>
                      {(hasList ? firstProd.name : m.product)?.[0]?.toUpperCase() || "—"}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[13px] font-bold text-slate-900 leading-snug line-clamp-2">
                          {hasList ? firstProd.name : m.product}
                        </p>
                        <TypeBadge type={m.type} />
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px] text-slate-500">
                        <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">#{m.id}</span>
                        <span>{fmtDate(m.date)} · {fmtTime(m.date)}</span>
                        {hasList && (
                          <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-bold">
                            +{m.productsList!.length - 1} items
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                    <div>
                      <span className="text-[9px] font-bold uppercase text-slate-400 block">Qty Change</span>
                      <span className={`text-[13px] font-black tabular-nums ${totalQty > 0 ? "text-emerald-600" : "text-rose-600"}`}>
                        {totalQty > 0 ? `+${formatStockValue(totalQty)}` : formatStockValue(totalQty)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[9px] font-bold uppercase text-slate-400 block">After Stock</span>
                      <span className="font-bold text-slate-800 tabular-nums">
                        {currentStockVal !== null ? formatStockValue(currentStockVal) : "—"}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); setSelected(m); }}
                      className="h-8 px-2.5 rounded-lg bg-emerald-50 text-emerald-700 text-[11px] font-semibold flex items-center gap-1"
                    >
                      <Eye size={13} /> Details
                    </button>
                  </div>
                </div>
              );
            })
          )}
          <div ref={isMobile ? lastElementRef : null} className="h-4 w-full" />
        </div>

        <div
          className="hidden md:block overflow-auto flex-1 scrollbar-thin scrollbar-thumb-slate-200"
        >
          <table className="w-full text-left border-collapse table-fixed">
            <thead className="sticky top-0 z-20 bg-slate-50 border-b border-slate-200">
              <tr className="text-slate-400 text-[10px] font-bold tracking-[0.15em]">
                <th className="px-4 py-3 w-10 text-center border-r border-slate-100">
                  <input
                    type="checkbox"
                    checked={pageData.length > 0 && pageData.every(m => selectedMovements.has(m.fullId || m.id))}
                    onChange={() => {
                      const allSelected = pageData.length > 0 && pageData.every(m => selectedMovements.has(m.fullId || m.id));
                      if (allSelected) {
                        setSelectedMovements(new Set());
                      } else {
                        setSelectedMovements(new Set(pageData.map(m => m.fullId || m.id)));
                      }
                    }}
                    className="rounded border-slate-350 text-[var(--mv-sales-tx)] focus:ring-blue-500/20 cursor-pointer"
                  />
                </th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-800 border-r border-slate-100 last:border-r-0 w-[25%] min-w-[260px]">Product Information</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-800 border-r border-slate-100 last:border-r-0 w-[12%] min-w-[125px]">Movement Type</th>
                <th className="px-4 py-3 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-800 border-r border-slate-100 last:border-r-0 w-[10%] min-w-[90px]">Stock In / Out</th>
                <th className="px-4 py-3 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-800 border-r border-slate-100 last:border-r-0 w-[10%] min-w-[90px]">Stock After</th>
                {selectedKeys.map(key => {
                  let width = "w-[12%] min-w-[120px]";
                  if (key === "notes") width = "w-[20%] min-w-[180px]";
                  if (key === "user") width = "w-[10%] min-w-[100px]";
                  return (
                    <th key={key} className={`px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-800 border-r border-slate-100 last:border-r-0 ${width}`}>{key.replace(/_/g, ' ')}</th>
                  );
                })}
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-800 border-r border-slate-100 last:border-r-0 w-[15%] min-w-[150px]">
                  <SortBtn field="date" label="Date & Time" />
                </th>
                <th className="px-4 py-3 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-800 w-14 sticky right-0 bg-slate-50 border-l border-slate-200 z-30 shadow-[-8px_0_12px_-4px_rgba(0,0,0,0.08)]">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm bg-white">
              {pageData.length === 0 ? (
                <tr>
                  <td colSpan={selectedKeys.length + 7} className="py-20 text-center text-slate-400 font-medium italic bg-white">
                    No movements found matching your filters.
                  </td>
                </tr>
              ) : pageData.map((m, idx) => {
                const hasList = m.productsList && m.productsList.length > 1;
                const rowKey = `${m.id}-${idx}`;
                const totalQty = hasList
                  ? m.productsList!.reduce((sum, p) => sum + p.qty, 0)
                  : m.qty;

                const firstProd = m.productsList?.[0] || {};
                const currentStockVal = (() => {
                  const prods = m.productsList;
                  if (!prods || prods.length === 0) {
                    const sb = m.stocks_before;
                    if (sb === undefined || sb === null) return null;
                    return sb + (firstProd.qty ?? m.qty);
                  }
                  let total = 0;
                  for (const p of prods) {
                    const sb = p.stocks_before;
                    if (sb === undefined || sb === null) return null;
                    total += sb + p.qty;
                  }
                  return total;
                })();

                const truncateId = (id?: string) => {
                  if (!id) return "—";
                  return id.length > 10 ? `${id.slice(0, 6)}...` : id;
                };

                const formatVariantBrief = (v?: string | null) => {
                  if (!v) return "—";
                  let str = String(v).trim();
                  if (!str) return "—";
                  if (str.includes(" : ")) {
                    str = str
                      .split("/")
                      .map((part: string) => part.split(":")[1]?.trim() || part.trim())
                      .filter(Boolean)
                      .join(" / ");
                  }
                  return str.length > 30 ? `${str.slice(0, 27)}...` : str;
                };

                const selectionId = m.fullId || m.id;
                return (
                  <React.Fragment key={rowKey}>
                    <tr
                      className={`group transition-all cursor-default border-b border-slate-100 last:border-b-0 ${selectedMovements.has(selectionId) ? "bg-[var(--mv-sales-bg)] border-l-[var(--mv-sales-dot)]" : "hover:bg-blue-50/30 even:bg-slate-50/20"}`}
                    >
                      <td className="px-4 py-3 align-middle border-r border-slate-100 text-center">
                        <input
                          type="checkbox"
                          checked={selectedMovements.has(selectionId)}
                          onChange={() => toggleSelectMovement(selectionId)}
                          className="rounded border-slate-350 text-[var(--mv-sales-tx)] focus:ring-blue-500/20 cursor-pointer"
                        />
                      </td>
                      <td className="px-4 py-3 align-middle border-r border-slate-100 last:border-r-0">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className={`w-8 h-8 rounded-md bg-gradient-to-br flex items-center justify-center text-white text-xs font-black shrink-0 shadow-sm ${totalQty > 0 ? "from-emerald-500 to-emerald-400 shadow-emerald-50" : "from-rose-500 to-rose-400 shadow-rose-50"}`}>
                            {(hasList ? firstProd.name : m.product)?.[0]?.toUpperCase() || "—"}
                          </div>
                          <div className="flex flex-col min-w-0 gap-0.5">
                            <span className="text-[13px] font-semibold text-slate-800 truncate leading-tight">
                              {hasList ? firstProd.name : m.product}
                            </span>
                            <div className="flex items-center flex-wrap gap-1.5 mt-0.5">
                              <button
                                onClick={(e) => copyToClipboard(e, m.id)}
                                className="group flex items-center gap-1 text-[9px] font-extrabold text-slate-400 bg-slate-50 px-1.5 py-0.5 rounded-xl border border-slate-100 hover:bg-slate-100 hover:text-slate-600 transition-all leading-none"
                              >
                                ID: {m.id}
                                <Copy size={8} className="opacity-0 group-hover:opacity-100 transition-opacity" />
                              </button>
                              <span className="text-[9px] font-medium text-slate-400 font-mono">{hasList ? firstProd.skuLabel : m.skuLabel}: {hasList ? firstProd.skuValue : m.skuValue}</span>
                              {(hasList ? firstProd.variant : m.variant) && (
                                <span onClick={(e) => copyToClipboard(e, (hasList ? firstProd.variant : m.variant) || "")} className="cursor-pointer" title="Click to copy">
                                  <AntBadge variant="at-variant" type="tag">{formatVariantBrief(hasList ? firstProd.variant : m.variant)}</AntBadge>
                                </span>
                              )}
                              {(hasList ? firstProd.batch : m.batch) && (
                                <span onClick={(e) => copyToClipboard(e, (hasList ? firstProd.batch : m.batch) || "")} className="cursor-pointer" title="Click to copy">
                                  <AntBadge variant="at-batch" type="tag">B: {truncateId(hasList ? firstProd.batch : m.batch)}</AntBadge>
                                </span>
                              )}
                              {hasList && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelected(m);
                                  }}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-xl text-[9px] font-extrabold bg-[var(--mv-sales-bg)] text-[var(--mv-sales-tx)] border border-[var(--mv-sales-bd)] hover:bg-blue-100 transition-colors shrink-0 shadow-sm"
                                  title="View Items"
                                >
                                  <ChevronRight size={10} strokeWidth={3} />
                                  <span>+ {m.productsList!.length - 1} more</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 align-middle border-r border-slate-100 last:border-r-0">
                        <TypeBadge type={m.type} />
                      </td>
                      <td className="px-4 py-3 text-center align-middle border-r border-slate-100 last:border-r-0 bg-slate-50/30">
                        <span className={`text-[13px] font-black tabular-nums ${totalQty > 0 ? "text-[var(--ps-completed-tx)]" : "text-[var(--ps-cancel-tx)]"}`}>
                          {totalQty > 0 ? `+${formatStockValue(totalQty)}` : formatStockValue(totalQty)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center align-middle border-r border-slate-100 last:border-r-0">
                        <span className="text-[12px] font-bold text-[var(--mv-sales-tx)] tabular-nums">
                          {currentStockVal !== null ? formatStockValue(currentStockVal) : '—'}
                        </span>
                      </td>
                      {selectedKeys.map(key => {
                        const value = m[key as keyof Movement];
                        const displayValue = value === undefined || value === null || String(value).trim() === "" ? "—" :
                          typeof value === 'object' ? (Array.isArray(value) ? value.join(", ") : JSON.stringify(value)) :
                            String(value);

                        if (key === "notes" && displayValue !== "—") {
                          return (
                            <td key={key} className="px-4 py-3 align-middle border-r border-slate-100 last:border-r-0">
                              <p className="text-[12px] font-bold text-slate-600 tracking-tight whitespace-normal break-words">
                                {displayValue}
                              </p>
                            </td>
                          );
                        }

                        return (
                          <td key={key} className="px-4 py-3 align-middle border-r border-slate-100 last:border-r-0 truncate">
                            <p className="text-[12px] font-bold text-slate-600 tracking-tight">
                              {displayValue}
                            </p>
                          </td>
                        );
                      })}
                      <td className="px-4 py-3 align-middle border-r border-slate-100 last:border-r-0">
                        <div className="flex flex-col gap-0.5">
                          <span className="text-[13px] font-semibold text-slate-700">
                            {fmtDate(m.date)}
                          </span>
                          <span className="text-[11px] text-slate-400 font-bold">
                            {fmtTime(m.date)}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center align-middle w-14 whitespace-nowrap sticky right-0 bg-white group-hover:bg-slate-50 border-l border-slate-200 z-10 shadow-[-8px_0_12px_-4px_rgba(0,0,0,0.08)] transition-colors" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => setSelected(m)}
                          className="text-emerald-500 hover:text-[var(--ps-completed-tx)] transition-colors p-1"
                          title="View Details"
                        >
                          <Eye size={15} />
                        </button>
                      </td>
                    </tr>


                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
          <div ref={!isMobile ? lastElementRef : null} className="h-4 w-full" />
        </div>

        {loadingMore && <div className="py-4 text-center text-xs text-slate-500">Loading more...</div>}
        {/* Infinite Scroll Footer */}
        {!loading && filtered.length > 0 && (
          <PaginationFooter
            loadedCount={filtered.length}
            totalCount={Math.max(filtered.length, totalCount || filtered.length)}
            filteredCount={pageData.length}
            isFilteredNarrowed={pageData.length !== filtered.length}
            itemLabel="movements"
            hasMore={hasMore}
            loadingMore={loadingMore}
            onLoadMore={loadMore}
          />
        )}
      </div>

      {/* Overlays */}
      {selectedMvt && <DetailDrawer movement={selectedMvt} onClose={() => setSelected(null)} />}
      {showAdd && <AddMovementModal onClose={() => setShowAdd(false)} />}
      <ConfirmDialog
        isOpen={showBulkDeleteDialog}
        onClose={() => !bulkDeleting && setShowBulkDeleteDialog(false)}
        onConfirm={performBulkDelete}
        title="Delete Selected Stock Movements"
        description={`Are you sure you want to delete ${selectedMovements.size} selected stock movement${selectedMovements.size === 1 ? "" : "s"}? This action cannot be undone.`}
        confirmText={`Delete ${selectedMovements.size} Movement${selectedMovements.size === 1 ? "" : "s"}`}
        loading={bulkDeleting}
        type="danger"
      />
    </div>
  );
}

