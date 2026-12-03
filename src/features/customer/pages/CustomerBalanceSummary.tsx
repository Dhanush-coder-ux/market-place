import {
  Users, Filter, Trash2, Edit3,
  Eye, Banknote, Wallet, ExternalLink, RefreshCw
} from "lucide-react";
import { useNavigate, useLocation } from "react-router-dom";
import { useHeader } from "@/context/HeaderContext";
import { StatCard } from "@/components/common/StatsCard";

import { GradientButton, SearchBar, Button } from "@/components/ui";
import { useBusinessApi } from "@/context/BusinessApiContext";
import { useApi } from "@/context/ApiContext";
import { ENDPOINTS, getShopId } from "@/services/endpoints";
import type { CustomerRecord } from "@/types/api";
import { useToast } from "@/context/ToastContext";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { ColumnPicker } from "@/components/common/ColumnPicker";
import { RightSidebarFilter } from "@/components/common/RightSidebarFilter";
import { useEffect, useMemo, useState, useCallback } from "react";
import { RecordPaymentModal } from "@/features/customer/components/RecordPaymentModal";
import { useInfiniteScroll } from "@/hooks/useInfiniteScroll";
import { PaginationFooter, PaginationCountPill } from "@/components/common/PaginationFooter";


export default function CustomerBalanceSummary() {
  const navigate = useNavigate();
  const location = useLocation();
  const isCleanMode = new URLSearchParams(location.search).get("mode") === "clean";

  const handleOpenNewTab = () => {
    window.open(`${window.location.pathname}?mode=clean`, "_blank", "noopener,noreferrer");
  };

  const { setActions, setBottomActions } = useHeader();
  const { customer } = useBusinessApi();
  const { postData, getLastError, clearError } = useApi();
  const { showToast } = useToast();

  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isBulkDeleteDialogOpen, setIsBulkDeleteDialogOpen] = useState(false);
  const [customerToDelete, setCustomerToDelete] = useState<CustomerRecord | null>(null);
  const [selectedCustomers, setSelectedCustomers] = useState<Set<string>>(new Set());

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchTerm), 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const handleRefresh = useCallback(() => {
    setIsRefreshing(true);
    window.dispatchEvent(new CustomEvent('clear-api-cache'));
    setRefreshKey(prev => prev + 1);
    setTimeout(() => setIsRefreshing(false), 800);
  }, []);

  // Payment Modal State
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [selectedCustomerForPayment, setSelectedCustomerForPayment] = useState<CustomerRecord | null>(null);

  // Dynamic Column State
  const [availableKeys, setAvailableKeys] = useState<string[]>([]);
  const [selectedKeys, setSelectedKeys] = useState<string[]>(() => {
    const saved = localStorage.getItem("customer_table_columns");
    return saved ? JSON.parse(saved) : ["email", "phone", "customer_type"];
  });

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

        <GradientButton path="/customers/add" className="h-8 flex items-center px-4 text-[12px] rounded-lg">
          + Add Customer
        </GradientButton>
      </div>
    );
    return () => setActions(null);
  }, [setActions, navigate, isCleanMode, isRefreshing, handleRefresh]);

  const fetchPage = useCallback(async (limit: number, offset: number, filters: any) => {
    const targetShopId = getShopId();
    if (!targetShopId) return { items: [], hasMore: false, total: 0 };
    const params: Record<string, string> = {
      limit: limit.toString(),
      offset: offset.toString(),
      include_meta: "true",
    };
    if (filters.search) params.q = filters.search;
    if (filters.fromDate) params.from_date = filters.fromDate;
    if (filters.toDate) params.to_date = filters.toDate;

    const res = await customer.getCustomersByShopId(targetShopId, params);
    let data: CustomerRecord[] = [];
    let total = 0;
    if (res) {
      const actualData = res.data;
      const listRaw = Array.isArray(actualData)
        ? actualData
        : (actualData?.customers ?? actualData?.datas ?? []);
      data = (Array.isArray(listRaw) ? listRaw : [listRaw]).filter(Boolean);
      total = actualData?.total_count ?? actualData?.total ?? actualData?.overall_datas?.total_customers ?? 0;
    }

    return {
      items: data,
      hasMore: total > 0 ? data.length === limit && (offset * limit) < total : data.length === limit,
      total,
    };
  }, [customer]);

  const infiniteFilters = useMemo(() => ({
    search: debouncedSearch,
    fromDate,
    toDate,
    refreshKey,
  }), [debouncedSearch, fromDate, toDate, refreshKey]);

  const {
    items: customers,
    loading,
    loadingMore,
    hasMore,
    loadMore,
    totalCount,
    lastElementRef,
  } = useInfiniteScroll<CustomerRecord, typeof infiniteFilters>({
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
    if (!customers || customers.length === 0) return;
    const keys = new Set<string>();
    customers.forEach((c: any) => {
      if (!c) return;
      ["email", "mobile_number", "outstanding", "credit_limit", "can_have_credit", "ui_id", "created_at", "updated_at"].forEach(k => keys.add(k));
      if (c.datas) {
        Object.keys(c.datas).forEach(k => {
          if (k !== "address") keys.add(k);
        });
      }
    });
    setAvailableKeys(Array.from(keys).sort());
  }, [customers]);

  const handleDelete = async () => {
    if (!customerToDelete) return;
    try {
      const targetShopId = getShopId();
      if (!targetShopId) {
        showToast("Shop ID not found", "error");
        return;
      }
      await customer.deleteCustomer(targetShopId, customerToDelete.id);
      showToast("Customer deleted successfully", "success");
      setSelectedCustomers(prev => {
        const next = new Set(prev);
        next.delete(customerToDelete.id);
        return next;
      });
      setRefreshKey(prev => prev + 1);
    } catch (err: any) {
      showToast(err?.message || "Failed to delete customer", "error");
    } finally {
      setIsDeleteDialogOpen(false);
      setCustomerToDelete(null);
    }
  };

  const toggleSelectCustomer = useCallback((id: string) => {
    setSelectedCustomers(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const handleBulkDelete = () => {
    if (selectedCustomers.size === 0) return;
    setIsBulkDeleteDialogOpen(true);
  };

  const handleBulkDeleteConfirm = async () => {
    if (selectedCustomers.size === 0) return;
    setIsBulkDeleteDialogOpen(false);
    const targetShopId = getShopId();
    if (!targetShopId) {
      showToast("Shop ID not found", "error");
      return;
    }
    try {
      const res: any = await postData(
        `${ENDPOINTS.CUSTOMERS}/${targetShopId}/bulk-delete`,
        { ids: Array.from(selectedCustomers) }
      );
      if (!res) {
        const errMsg = getLastError();
        clearError();
        showToast(errMsg || "You are not authorized or failed to delete selected customers.", "error");
        return;
      }
      const resData = res?.data || res;
      const deletedCount = resData?.deleted_count ?? 0;
      const failedCount = resData?.failed_count ?? 0;
      const total = resData?.total ?? selectedCustomers.size;

      if (failedCount === 0) {
        showToast(`Successfully deleted all ${deletedCount} selected customers.`, "success");
      } else if (deletedCount > 0) {
        showToast(`Deleted ${deletedCount} of ${total} customers. ${failedCount} could not be deleted.`, "warning");
      } else {
        showToast(`Could not delete selected customers (${failedCount} failed).`, "error");
      }
      setSelectedCustomers(new Set());
      setRefreshKey(prev => prev + 1);
    } catch (err: any) {
      showToast(err?.message || "Failed to bulk delete customers", "error");
    }
  };

  useEffect(() => {
    if (selectedCustomers.size >= 1) {
      setBottomActions(
        <div className="flex items-center justify-between w-full animate-in fade-in slide-in-from-right-4 duration-300">
          <div className="flex items-center gap-3">
            <div className="w-7 h-7 rounded-md bg-blue-500 text-white flex items-center justify-center text-[10px] font-black shrink-0">
              C
            </div>
            <div>
              <p className="text-[12px] font-bold text-slate-800 leading-tight">
                Selected {selectedCustomers.size} {selectedCustomers.size === 1 ? "Customer" : "Customers"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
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
  }, [selectedCustomers, setBottomActions]);



  const stats = useMemo(() => {
    let creditCount = 0;
    let outstanding = 0;
    let credit = 0;
    customers.forEach(c => {
      if (!c) return;
      if (c.can_have_credit ?? c.datas?.can_have_credit ?? false) creditCount++;
      outstanding += Number(c.outstanding_infos?.amount ?? c.outstanding ?? c.datas?.outstanding_balance ?? 0);
      credit += Number((c as any).credit_infos?.limit ?? c.credit_limit ?? c.datas?.credit_limit ?? 0);
    });
    return { active: creditCount, outstanding, credit };
  }, [customers]);

  const filteredCustomers = useMemo(() => {
    return customers.filter(c => {
      if (!c) return false;
      const name = (c.name || "").toLowerCase();
      const email = (c.email || "").toLowerCase();
      const mobile = (c.mobile_number || "").toLowerCase();
      const matchesSearch = name.includes(searchTerm.toLowerCase()) ||
        email.includes(searchTerm.toLowerCase()) ||
        mobile.includes(searchTerm.toLowerCase());
      return matchesSearch;
    });
  }, [customers, searchTerm]);

  const toggleSelectAllCustomers = useCallback(() => {
    const allSelected =
      filteredCustomers.length > 0 &&
      filteredCustomers.every(c => selectedCustomers.has(c.id));
    if (allSelected) {
      setSelectedCustomers(new Set());
    } else {
      setSelectedCustomers(new Set(filteredCustomers.map(c => c.id)));
    }
  }, [filteredCustomers, selectedCustomers]);

  const activeFilters = [
    fromDate,
    toDate
  ].filter(Boolean).length;

  return (
    <div className="flex-1 flex flex-col min-h-0 font-sans w-full overflow-hidden relative">
      {/* Stats Section */}
      {!isCleanMode && (
        <div className="flex flex-nowrap overflow-x-auto custom-scrollbar gap-3 pb-1 -mx-2 px-2 sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:overflow-visible sm:pb-0 sm:mx-0 sm:px-0 touch-pan-x">
          <StatCard
            label="Total Customers"
            value={customers.length}
            icon={Users}
            iconBg="bg-blue-50"
            iconColor="text-blue-600"
            className="flex-1"
          />
          <StatCard
            label="Credit Customers"
            value={stats.active}
            icon={Users}
            iconBg="bg-emerald-50"
            iconColor="text-emerald-600"
            className="flex-1"
          />
          <StatCard
            label="Outstanding Balance"
            value={stats.outstanding.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            prefix="₹"
            icon={Banknote}
            iconBg="bg-rose-50"
            iconColor="text-rose-500"
            className="flex-1"
          />
          <StatCard
            label="Total Credit Limit"
            value={stats.credit.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            prefix="₹"
            icon={Wallet}
            iconBg="bg-indigo-50"
            iconColor="text-indigo-600"
            className="flex-1"
          />
        </div>
      )}

      <div className="bg-white border border-slate-200/80 rounded-xl p-2.5 px-3 sm:px-3.5 flex flex-wrap items-center gap-2 shadow-xs mt-2">
        <SearchBar
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          onClear={() => setSearchTerm("")}
          placeholder="Search customer…"
          size="sm"
          className="w-full sm:w-72 md:w-80 shrink-0"
        />

        <Button
          type="button"
          variant="outline"
          onClick={() => setIsFilterOpen(true)}
          className={activeFilters > 0 ? "border-blue-200 text-blue-600 bg-blue-50/60" : ""}
          title="Filters"
        >
          <Filter size={14} />
          Filters
          {activeFilters > 0 && (
            <span className="ml-0.5 px-1.5 py-0.5 bg-blue-600 text-white rounded-full text-[10px] font-bold">
              {activeFilters}
            </span>
          )}
        </Button>

        <ColumnPicker
          availableKeys={availableKeys}
          selectedKeys={selectedKeys}
          onApply={setSelectedKeys}
          storageKey="customer_table_columns"
          className="h-8 px-3 rounded-md border border-slate-200 text-slate-650 bg-white hover:bg-slate-50 active:scale-95 transition-all text-xs font-semibold shadow-sm shrink-0 flex items-center justify-center gap-1.5"
        />

        <div className="flex-1" />

        {(!loading || customers.length > 0) && (
          <PaginationCountPill
            loadedCount={customers.length}
            totalCount={Math.max(customers.length, totalCount || customers.length)}
            filteredCount={filteredCustomers.length}
            isFilteredNarrowed={filteredCustomers.length !== customers.length}
            itemLabel="customers"
            icon={<Users size={13} className="text-slate-500 shrink-0" />}
          />
        )}
      </div>

      <RightSidebarFilter
        isOpen={isFilterOpen}
        onClose={() => setIsFilterOpen(false)}
        onApply={() => {}}
        onClear={() => { setFromDate(""); setToDate(""); }}
        title="Customer Filters"
      >
        <div className="space-y-4">

          <div className="flex items-center gap-2">
            <div className="space-y-1.5 flex-1">
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">From</label>
              <input
                type="date"
                value={fromDate}
                onChange={e => setFromDate(e.target.value)}
                className="w-full h-9 px-3 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-750 focus:outline-none focus:border-slate-300 focus:bg-white transition-colors"
              />
            </div>
            <div className="space-y-1.5 flex-1">
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">To</label>
              <input
                type="date"
                value={toDate}
                onChange={e => setToDate(e.target.value)}
                className="w-full h-9 px-3 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-750 focus:outline-none focus:border-slate-300 focus:bg-white transition-colors"
              />
            </div>
          </div>
        </div>
      </RightSidebarFilter>

      <div className="bg-white rounded-b-xl border border-gray-200 shadow-sm overflow-hidden flex flex-col flex-1 min-h-0 mt-2">
        {/* Mobile Card View */}
        <div className="md:hidden flex-1 overflow-y-auto p-2.5 space-y-2.5">
          {filteredCustomers.length === 0 ? (
            <div className="py-16 text-center text-slate-400 italic font-medium text-sm">No customers found.</div>
          ) : (
            filteredCustomers.map((c) => {
              const isSelected = selectedCustomers.has(c.id);
              const phone = (c as any).contact_infos?.mobile_number || c.mobile_number;
              const email = (c as any).contact_infos?.email || c.email;
              const outstanding = Number(c.outstanding_infos?.amount ?? c.outstanding ?? c.datas?.outstanding_balance ?? 0);
              const creditLimit = Number((c as any).credit_infos?.limit ?? c.credit_limit ?? c.datas?.credit_limit ?? 0);
              const hasCredit = c.can_have_credit ?? c.datas?.can_have_credit ?? false;

              return (
                <div
                  key={`mob-cbal-${c.id}`}
                  onClick={() => navigate(`/customers/${c.id}`)}
                  className={`rounded-xl border p-3 shadow-xs active:scale-[0.99] transition-all cursor-pointer ${
                    isSelected ? "border-blue-400 bg-blue-50/30" : "border-slate-200 bg-white"
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelectCustomer(c.id)}
                      onClick={(e) => e.stopPropagation()}
                      className="mt-1 rounded border-slate-300 text-blue-600 focus:ring-blue-500/20 w-4 h-4 shrink-0"
                    />
                    <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-blue-600 to-blue-400 flex items-center justify-center text-white text-sm font-bold shrink-0">
                      {String(c.name || "?")[0].toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[13px] font-bold text-slate-800 truncate">{String(c.name || "Untitled")}</p>
                        <span className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          hasCredit ? "bg-emerald-50 text-emerald-700 border-emerald-100" : "bg-slate-50 text-slate-400 border-slate-200"
                        }`}>
                          {hasCredit ? "Credit On" : "No Credit"}
                        </span>
                      </div>
                      {phone && <p className="text-[11px] font-semibold text-slate-500 mt-0.5">{String(phone)}</p>}
                      {email && <p className="text-[11px] text-slate-400 truncate">{String(email)}</p>}
                    </div>
                  </div>

                  <div className="mt-2.5 pt-2 border-t border-slate-100 grid grid-cols-2 gap-2 text-[11px]">
                    <div>
                      <span className="text-[9px] font-bold uppercase text-slate-400 block">Credit Limit</span>
                      <span className="font-bold text-slate-700 tabular-nums">
                        ₹{creditLimit.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-[9px] font-bold uppercase text-slate-400 block">Outstanding</span>
                      <span className={`font-bold tabular-nums ${outstanding > 0 ? "text-rose-600" : "text-emerald-600"}`}>
                        ₹{outstanding.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    </div>
                  </div>

                  <div className="mt-2.5 pt-2 border-t border-slate-100 flex flex-wrap items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => { setSelectedCustomerForPayment(c); setShowPaymentModal(true); }}
                      disabled={outstanding <= 0}
                      className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 ${
                        outstanding > 0 ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-400 cursor-not-allowed"
                      }`}
                    >
                      <Banknote size={13} /> Pay
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/customers/${c.id}`)}
                      className="h-8 px-2.5 rounded-lg bg-blue-50 text-blue-700 text-[11px] font-semibold flex items-center gap-1"
                    >
                      <Eye size={13} /> View
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/customers/${c.id}/edit`)}
                      className="h-8 px-2.5 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-semibold flex items-center gap-1"
                    >
                      <Edit3 size={12} /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => { setCustomerToDelete(c); setIsDeleteDialogOpen(true); }}
                      className="h-8 w-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center"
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

        <div className="hidden md:block overflow-x-auto overflow-y-auto flex-1 min-h-0 pf-scroll">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-20 bg-slate-50/95 backdrop-blur-sm shadow-sm">
              <tr className="text-slate-400 text-[10px] font-bold border-b border-slate-100">
                <th className="px-4 py-4 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={filteredCustomers.length > 0 && filteredCustomers.every(c => selectedCustomers.has(c.id))}
                    onChange={toggleSelectAllCustomers}
                    className="rounded border-slate-350 text-blue-600 focus:ring-blue-500/20 cursor-pointer"
                  />
                </th>
                <th className="px-6 py-4 whitespace-nowrap min-w-[200px]">Customer</th>
                {selectedKeys.map(key => (
                  <th key={key} className="px-6 py-4 whitespace-nowrap capitalize">{key.replace(/_/g, ' ')}</th>
                ))}
                <th className="px-6 py-4 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {filteredCustomers.length === 0 ? (
                <tr>
                  <td colSpan={selectedKeys.length + 3} className="py-20 text-center text-slate-400 italic font-medium">No customers found.</td>
                </tr>
              ) : (
                filteredCustomers.map((c) => {
                  const isSelected = selectedCustomers.has(c.id);
                  return (
                  <tr
                    key={c.id}
                    className={`group transition-all cursor-pointer ${isSelected ? "bg-blue-50 border-l-2 border-l-blue-500" : "hover:bg-blue-50/30"}`}
                    onClick={() => navigate(`/customers/${c.id}`)}
                  >
                    <td className="px-4 py-4 w-10 text-center" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectCustomer(c.id)}
                        className="rounded border-slate-350 text-blue-600 focus:ring-blue-500/20 cursor-pointer"
                      />
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-blue-600 to-blue-400 flex items-center justify-center text-white text-sm font-bold shadow-lg shadow-blue-100">
                          {String(c.name || "?")[0].toUpperCase()}
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-slate-700 tracking-tight">
                            {String(c.name || "Untitled")}
                          </p>
                          {((c as any).contact_infos?.mobile_number || c.mobile_number || (c as any).contact_infos?.email || c.email) ? (
                            <div className="flex flex-col gap-0">
                              {((c as any).contact_infos?.mobile_number || c.mobile_number) && (
                                <p className="text-[11px] font-semibold text-slate-400">
                                  {String((c as any).contact_infos?.mobile_number || c.mobile_number)}
                                </p>
                              )}
                              {((c as any).contact_infos?.email || c.email) && (
                                <p className="text-[11px] font-medium text-slate-400 truncate max-w-[180px]">
                                  {String((c as any).contact_infos?.email || c.email)}
                                </p>
                              )}
                            </div>
                          ) : (
                            <p className="text-[11px] font-medium text-slate-300">—</p>
                          )}
                        </div>
                      </div>
                    </td>
                    {selectedKeys.map(key => {
                      // Map column key aliases to actual data fields
                      let value: any;
                      if (key === 'phone' || key === 'mobile_number') {
                        value = (c as any).contact_infos?.mobile_number ?? c.mobile_number ?? c.datas?.mobile_number;
                      } else if (key === 'email') {
                        value = (c as any).contact_infos?.email ?? c.email ?? c.datas?.email;
                      } else if (key === 'credit_limit') {
                        value = (c as any).credit_infos?.limit ?? c.credit_limit ?? c.datas?.credit_limit;
                      } else {
                        value = (c as any).datas?.[key] ?? (c as any)[key];
                      }

                      let displayValue = value != null && value !== '' ? String(value) : '—';

                      if (key === 'can_have_credit') {
                        const hasCred = value ?? false;
                        return (
                          <td key={key} className="px-6 py-4 whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              hasCred
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-100'
                                : 'bg-slate-50 text-slate-400 border-slate-200'
                            }`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${hasCred ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                              {hasCred ? 'Yes' : 'No'}
                            </span>
                          </td>
                        );
                      } else if (key === 'outstanding') {
                        value = (c as any).outstanding_infos?.amount ?? c.outstanding ?? c.datas?.outstanding_balance ?? 0;
                        displayValue = `₹${Number(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
                      } else if ((key === 'created_at' || key === 'updated_at') && value) {
                        displayValue = new Date(value).toLocaleString("en-IN", {
                          year: 'numeric', month: 'short', day: 'numeric',
                          hour: '2-digit', minute: '2-digit'
                        });
                      } else if ((key === 'outstanding' || key === 'credit_limit' || key === 'outstanding_balance') && value != null) {
                        displayValue = `₹${Number(value).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
                      }

                      return (
                        <td key={key} className="px-6 py-4 whitespace-nowrap">
                          <p className={`text-[12px] font-semibold tracking-tight ${key === 'customer_type' || key === 'payment_cycle' ? 'text-blue-600 bg-blue-50 w-fit px-2 py-0.5 rounded-md' : 'text-slate-600'}`}>
                            {displayValue}
                          </p>
                        </td>
                      );
                    })}
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={(e) => { e.stopPropagation(); setSelectedCustomerForPayment(c); setShowPaymentModal(true); }}
                          disabled={Number(c.outstanding_infos?.amount ?? c.outstanding ?? c.datas?.outstanding_balance ?? 0) <= 0}
                          className={`p-2 rounded-lg transition-all shadow-sm ${
                            Number(c.outstanding_infos?.amount ?? c.outstanding ?? c.datas?.outstanding_balance ?? 0) > 0 
                              ? "active:scale-95 text-emerald-500 hover:text-emerald-600 hover:bg-emerald-50" 
                              : "text-slate-300 bg-slate-50 cursor-not-allowed"
                          }`}
                          title={Number(c.outstanding_infos?.amount ?? c.outstanding ?? c.datas?.outstanding_balance ?? 0) > 0 ? "Record Payment" : "No Outstanding"}
                        >
                          <Banknote size={16} />
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); navigate(`/customers/${c.id}`); }}
                          className="p-2 text-slate-400 hover:text-blue-600 hover:bg-white rounded-lg transition-all shadow-sm active:scale-95"
                        >
                          <Eye size={16} />
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); navigate(`/customers/${c.id}/edit`); }}
                          className="p-2 text-slate-400 hover:text-blue-600 hover:bg-white rounded-lg transition-all shadow-sm active:scale-95"
                        >
                          <Edit3 size={16} />
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); setCustomerToDelete(c); setIsDeleteDialogOpen(true); }}
                          className="p-2 text-slate-400 hover:text-rose-600 hover:bg-white rounded-lg transition-all shadow-sm active:scale-95"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
          <div ref={!isMobile ? lastElementRef : null} className="h-4 w-full" />
        </div>

        {!loading && customers.length > 0 && (
          <PaginationFooter
            loadedCount={customers.length}
            totalCount={Math.max(customers.length, totalCount || customers.length)}
            filteredCount={filteredCustomers.length}
            isFilteredNarrowed={filteredCustomers.length !== customers.length}
            itemLabel="customers"
            hasMore={hasMore}
            loadingMore={loadingMore}
            onLoadMore={loadMore}
          />
        )}
      </div>

      <ConfirmDialog
        isOpen={isDeleteDialogOpen}
        onClose={() => setIsDeleteDialogOpen(false)}
        onConfirm={handleDelete}
        title="Remove Customer"
        description={`Are you sure you want to remove ${customerToDelete?.name}? This action cannot be undone.`}
        confirmText="Remove Customer"
        type="danger"
      />

      <ConfirmDialog
        isOpen={isBulkDeleteDialogOpen}
        onClose={() => setIsBulkDeleteDialogOpen(false)}
        onConfirm={handleBulkDeleteConfirm}
        title="Delete Selected Customers"
        description={`Are you sure you want to delete all ${selectedCustomers.size} selected customers? This action cannot be undone.`}
        confirmText={`Delete ${selectedCustomers.size} Customers`}
        type="danger"
      />

      {/* Record Payment Modal */}
      <RecordPaymentModal
        show={showPaymentModal}
        onClose={() => setShowPaymentModal(false)}
        customer={selectedCustomerForPayment}
        onSuccess={() => {
          setShowPaymentModal(false);
          setRefreshKey(prev => prev + 1);
        }}
      />
    </div>
  );
}

