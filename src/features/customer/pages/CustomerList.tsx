import { useRef, useState, useMemo, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  Users, Filter,
  AlertCircle, CreditCard,
  Loader2, Eye, Pencil, MoreVertical, Trash2, Plus, FileUp, RefreshCw
} from "lucide-react";
import ExcelImportModal from "@/components/common/ExcelImportModal";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import ActionMenu, { ActionMenuItem, ActionMenuDivider } from "@/components/common/ActionMenu";
import SkeletonLoader from "@/components/common/SkeletonLoader";
import { RecordPaymentModal } from "@/features/customer/components/RecordPaymentModal";
import { useHeader } from "@/context/HeaderContext";
import { GradientButton, SearchBar, Button } from "@/components/ui";
import { useBusinessApi } from "@/context/BusinessApiContext";
import { useApi } from "@/context/ApiContext";
import { ENDPOINTS, getShopId } from "@/services/endpoints";
import { StatCard } from "@/components/common/StatsCard";
import { RightSidebarFilter } from "@/components/common/RightSidebarFilter";
import { useInfiniteScroll } from "@/hooks/useInfiniteScroll";
import { useToast } from "@/context/ToastContext";
import { PaginationFooter, PaginationCountPill } from "@/components/common/PaginationFooter";

const fmt = (n: number) => `₹${n.toLocaleString("en-IN")}`;

const CustomerList = () => {
  const navigate = useNavigate();
  const { setActions, setBottomActions } = useHeader();
  const { customer } = useBusinessApi();
  const { showToast } = useToast();

  /* ── State ── */

  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [filterOutstanding, setFilterOutstanding] = useState("All");
  const [isImportOpen, setIsImportOpen] = useState(false);

  const handleRefresh = useCallback(() => {
    setIsRefreshing(true);
    window.dispatchEvent(new CustomEvent('clear-api-cache'));
    setRefreshKey(prev => prev + 1);
    setTimeout(() => setIsRefreshing(false), 800);
  }, []);

  const { getData, postData, getLastError, clearError } = useApi();
  const [isBulkDeleteDialogOpen, setIsBulkDeleteDialogOpen] = useState(false);
  const [analyticsStats, setAnalyticsStats] = useState<any>(null);
  const [summaryStats, setSummaryStats] = useState<{ total: number; outstanding: number }>({
    total: 0,
    outstanding: 0,
  });
  const [selectedCustomerForPayment, setSelectedCustomerForPayment] = useState<any>(null);

  useEffect(() => {
    const targetShopId = getShopId();
    if (!targetShopId) return;
    getData(ENDPOINTS.ANALYTICS_CUSTOMER_OVERALL, { shop_id: targetShopId })
      .then((res) => {
        const data = res?.data ?? res;
        if (data) {
          setAnalyticsStats(data);
        }
      })
      .catch(() => {});

    customer.getCustomersByShopId(targetShopId, {
      shop_id: targetShopId,
      limit: "100",
      offset: "1"
    }).then((res) => {
      if (res && res.data) {
        const dataList = Array.isArray(res.data) ? res.data : (res.data.datas ?? []);
        const total = dataList.length;
        const outstanding = dataList.filter((c: any) => {
          const amt = c.outstanding_infos?.amount ?? c.outstanding ?? (typeof c.outstanding_infos === 'number' ? c.outstanding_infos : 0);
          return Number(amt) > 0;
        }).length;
        setSummaryStats({ total, outstanding });
      }
    }).catch(() => {});
  }, [getData, customer, refreshKey]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchTerm), 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);
 
  /* ── Header Actions ── */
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
        <button
          onClick={() => setIsImportOpen(true)}
          className="h-8 px-3 rounded-lg border border-slate-200 text-slate-650 font-medium text-[12px] bg-white hover:bg-slate-50 transition-colors flex items-center gap-1.5"
        >
          <FileUp size={13} />
          Import
        </button>

        <GradientButton path="/customers/add" className="h-8 flex items-center px-4 text-[12px] rounded-lg">+ Add Customer</GradientButton>
      </div>
    );
    return () => setActions(null);
  }, [setActions, navigate, isRefreshing, handleRefresh]);

  /* ── Fetch Page ── */
  const fetchPage = useCallback(async (limit: number, offset: number, filters: any) => {
    const targetShopId = getShopId();
    const params: any = {
      shop_id: targetShopId,
      limit: limit.toString(),
      offset: offset.toString(),
      include_meta: "true",
    };
    
    if (filters.search) params.q = filters.search;
    if (filters.fromDate) params.from_date = filters.fromDate;
    if (filters.toDate) params.to_date = filters.toDate;
    if (filters.filterOutstanding === "Outstanding") params.exclude_non_outstanding = true;
    if (filters.filterOutstanding === "Cleared") params.exclude_outstanding = true;

    const res = await customer.getCustomersByShopId(targetShopId, params);

    let fetchedStats = null;
    if (res?.data?.overall_datas) {
      fetchedStats = res.data.overall_datas;
    }

    const dataList = Array.isArray(res?.data)
      ? res.data
      : (res?.data?.customers ?? res?.data?.datas ?? []);
    const total = res?.data?.total_count ?? res?.data?.total ?? fetchedStats?.total_customers ?? 0;

    return {
      items: dataList,
      hasMore: total > 0 ? dataList.length === limit && (offset * limit) < total : dataList.length === limit,
      stats: fetchedStats,
      total
    };
  }, [customer]);

  /* ── API Filters ── */
  const apiFilters = useMemo(() => ({
    search: debouncedSearch,
    fromDate,
    toDate,
    filterOutstanding,
    refreshKey
  }), [debouncedSearch, fromDate, toDate, filterOutstanding, refreshKey]);

  const { items: filteredCustomers, loading, loadingMore, hasMore, loadMore, totalCount, lastElementRef } = useInfiniteScroll({
    fetchPage,
    filters: apiFilters,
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

  const activeFilters = useMemo(() => {
    let count = 0;
    if (fromDate) count++;
    if (toDate) count++;
    if (filterOutstanding !== "All") count++;
    return count;
  }, [fromDate, toDate, filterOutstanding]);
  const clearAll = () => { setFromDate(""); setToDate(""); setSearchTerm(""); setFilterOutstanding("All"); };

  /* ── Row Selection ── */
  const [selectedCustomers, setSelectedCustomers] = useState<Set<string>>(new Set());
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);

  const toggleSelectCustomer = (id: string) => {
    setSelectedCustomers(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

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
    } catch (e: any) {
      showToast(e?.message || "Failed to bulk delete customers", "error");
    }
  };

  const handleDeleteCustomer = async (id: string) => {
    if (!window.confirm("Are you sure you want to delete this customer?")) return;
    try {
      const targetShopId = getShopId();
      if (!targetShopId) {
        showToast("Shop ID not found", "error");
        return;
      }
      await customer.deleteCustomer(targetShopId, id);
      showToast("Customer deleted successfully", "success");
      setSelectedCustomers(prev => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      setRefreshKey(prev => prev + 1);
    } catch (e: any) {
      showToast(e?.message || "Failed to delete customer", "error");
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

  if (loading && filteredCustomers.length === 0 && !searchTerm && !debouncedSearch) {
    return (
      <div className="flex-1 p-6">
        <SkeletonLoader variant="list" rows={8} showStats={true} />
      </div>
    );
  }

  return (
    <>
      <div className="flex-1 flex flex-col min-h-0 gap-2.5 font-sans w-full overflow-hidden relative">

      {/* ── KPI Row ── */}
      <div className="flex gap-3 pb-1 overflow-x-auto scrollbar-none shrink-0">
        <StatCard
          label="All Customers"
          value={analyticsStats?.total_customers ?? summaryStats.total}
          icon={<Users size={18} />}
          iconBg="bg-blue-50"
          iconColor="text-blue-600"
          subValue="All registered customers"
          onClick={() => setFilterOutstanding("All")}
          className={filterOutstanding === "All" ? "ring-2 ring-blue-400 border-transparent shadow-sm" : ""}
        />
        <StatCard
          label="Outstanding Due"
          value={String(analyticsStats?.outstanding_customers_count ?? summaryStats.outstanding)}
          icon={<AlertCircle size={18} />}
          iconBg="bg-rose-50"
          iconColor="text-rose-500"
          subValue="Customers with unpaid balances"
          onClick={() => setFilterOutstanding(prev => prev === "Outstanding" ? "All" : "Outstanding")}
          className={filterOutstanding === "Outstanding" ? "ring-2 ring-rose-400 border-transparent shadow-sm" : ""}
        />
      </div>

      {/* ── Search & Filter Bar ── */}
      <div className="flex items-center gap-2 flex-wrap shrink-0">
        <SearchBar
          value={searchTerm}
          onChange={e => setSearchTerm(e.target.value)}
          onClear={() => setSearchTerm("")}
          placeholder="Search customers..."
          size="sm"
          className="w-full sm:flex-1 sm:min-w-[200px] sm:max-w-sm"
        />

        <Button
          type="button"
          variant="outline"
          onClick={() => setIsFilterOpen(true)}
          className={activeFilters > 0 ? "border-blue-200 bg-blue-50/60 text-blue-600" : ""}
        >
          <Filter size={14} />
          Filters
          {activeFilters > 0 && (
            <span className="ml-0.5 px-1.5 py-0.5 bg-blue-600 text-white rounded-full text-[10px] font-bold">{activeFilters}</span>
          )}
        </Button>

        <div className="ml-auto shrink-0">
          {(!loading || filteredCustomers.length > 0) && (
            <PaginationCountPill
              loadedCount={filteredCustomers.length}
              totalCount={Math.max(filteredCustomers.length, totalCount || filteredCustomers.length)}
              itemLabel="customers"
              icon={<Users size={13} className="text-slate-500 shrink-0" />}
            />
          )}
        </div>
      </div>

      {/* ── Filter Sidebar ── */}
      <RightSidebarFilter
        isOpen={isFilterOpen}
        onClose={() => setIsFilterOpen(false)}
        onApply={() => setIsFilterOpen(false)}
        onClear={clearAll}
        title="Customer Filters"
      >
        <div className="space-y-5">
          {/* Date Range */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Registration Date</label>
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
                  className="w-full h-9 px-3 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-755 focus:outline-none focus:border-slate-300 focus:bg-white transition-colors"
                />
              </div>
            </div>
          </div>

          {/* Outstanding Status */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Outstanding Balance</label>
            <div className="grid grid-cols-1 gap-2">
              {[
                { label: "All Customers", value: "All", desc: "Show all customer records" },
                { label: "Has Outstanding", value: "Outstanding", desc: "Customers with pending dues" },
                { label: "Cleared / No Due", value: "Cleared", desc: "Zero balance or cleared" },
              ].map(opt => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setFilterOutstanding(opt.value)}
                  className={`px-3 py-2.5 rounded-lg text-left border transition-all ${filterOutstanding === opt.value ? "border-blue-600 bg-blue-50 text-blue-700 font-bold" : "border-slate-200 text-slate-600 bg-slate-50 hover:bg-slate-100"}`}
                >
                  <p className="text-xs font-semibold">{opt.label}</p>
                  <p className="text-[10px] text-slate-400 font-normal">{opt.desc}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      </RightSidebarFilter>

      {/* ── Table Card ── */}
      <div className="bg-white rounded-lg shadow-sm border border-slate-100 min-w-0 overflow-hidden flex flex-col flex-1 min-h-0 mt-1">
        {/* Mobile Card View */}
        <div className="md:hidden flex-1 overflow-y-auto p-2.5 space-y-2.5">
          {filteredCustomers.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-400 font-medium">
              No customers found matching your filters.
            </div>
          ) : (
            filteredCustomers.map((c: any) => {
              const isSelected = selectedCustomers.has(c.id);
              const name = c.name || "Unknown";
              const outstanding = c.outstanding_infos?.amount ?? c.outstanding ?? 0;
              const customerEmail = c.contact_infos?.email || c.email || "";
              const customerPhone = c.contact_infos?.mobile_number || c.mobile_number || "";
              const customerCreditLimit = c.credit_infos?.limit ?? c.credit_limit ?? 0;
              const createdDate = c.created_at ? new Date(c.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";

              return (
                <div
                  key={`mob-cust-${c.id}`}
                  onClick={() => navigate(`/customers/${c.id}`)}
                  className={`rounded-xl border p-3 transition-all active:scale-[0.99] cursor-pointer ${
                    isSelected ? "border-blue-400 bg-blue-50/30" : "border-slate-200 bg-white shadow-xs"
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
                    <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 border border-blue-100 flex items-center justify-center font-bold text-sm shrink-0">
                      {String(name).charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[13px] font-bold text-slate-900 truncate">{name}</p>
                          <p className="text-[10px] font-mono text-slate-400">{c.ui_id || c.id?.slice(0, 8)} · {createdDate}</p>
                        </div>
                        <span className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          c.can_have_credit ? "bg-emerald-50 text-emerald-700 border-emerald-100" : "bg-slate-50 text-slate-400 border-slate-200"
                        }`}>
                          {c.can_have_credit ? "Credit On" : "No Credit"}
                        </span>
                      </div>
                      {(customerPhone || customerEmail) && (
                        <div className="mt-1 text-[11px] text-slate-500 space-y-0.5">
                          {customerPhone && <p className="font-medium text-slate-600">{customerPhone}</p>}
                          {customerEmail && <p className="truncate text-slate-400">{customerEmail}</p>}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="mt-2.5 pt-2 border-t border-slate-100 grid grid-cols-2 gap-2 text-[11px]">
                    <div>
                      <span className="text-[9px] font-bold uppercase text-slate-400 block">Credit Limit</span>
                      <span className="font-bold text-slate-800 font-mono">{fmt(customerCreditLimit)}</span>
                    </div>
                    <div className="text-right">
                      <span className="text-[9px] font-bold uppercase text-slate-400 block">Outstanding</span>
                      <span className={`font-bold font-mono ${outstanding > 0 ? "text-rose-600" : "text-emerald-600"}`}>
                        {fmt(outstanding)}
                      </span>
                    </div>
                  </div>

                  <div className="mt-2.5 pt-2 border-t border-slate-100 flex flex-wrap items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => setSelectedCustomerForPayment(c)}
                      className="h-8 px-2.5 rounded-lg bg-indigo-50 text-indigo-700 text-[11px] font-semibold flex items-center gap-1"
                    >
                      <CreditCard size={12} /> Payment
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/customers/${c.id}`)}
                      className="h-8 px-2.5 rounded-lg bg-emerald-50 text-emerald-700 text-[11px] font-semibold flex items-center gap-1"
                    >
                      <Eye size={13} /> View
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/customers/${c.id}/edit`)}
                      className="h-8 px-2.5 rounded-lg bg-amber-50 text-amber-700 text-[11px] font-semibold flex items-center gap-1"
                    >
                      <Pencil size={12} /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCustomer(c.id)}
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
          {loadingMore && (
            <div className="py-4 text-center">
              <Loader2 size={16} className="animate-spin text-blue-500 mx-auto" />
            </div>
          )}
          <div ref={isMobile ? lastElementRef : null} className="h-4 w-full" />
        </div>

        <div className="hidden md:block overflow-auto flex-1 scrollbar-thin scrollbar-thumb-slate-100">
          <table className="w-full text-left min-w-[700px] border-collapse relative">
            <thead className="sticky top-0 z-20 bg-white shadow-[0_1px_0_0_#e2e8f0]">
              <tr>
                <th className="py-3 px-4 text-[10px] font-semibold text-slate-500 uppercase tracking-wider w-10 text-center">
                  <input
                    type="checkbox"
                    checked={filteredCustomers.length > 0 && filteredCustomers.every((c: any) => selectedCustomers.has(c.id))}
                    onChange={() => {
                      const allSelected = filteredCustomers.length > 0 && filteredCustomers.every((c: any) => selectedCustomers.has(c.id));
                      if (allSelected) {
                        setSelectedCustomers(new Set());
                      } else {
                        setSelectedCustomers(new Set(filteredCustomers.map((c: any) => c.id)));
                      }
                    }}
                    className="rounded border-slate-350 text-blue-600 focus:ring-blue-500/20 cursor-pointer"
                  />
                </th>
                <th className="py-3 px-4 text-[10px] font-semibold text-slate-500 uppercase tracking-wider">ID</th>
                <th className="py-3 px-4 text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Customer</th>
                <th className="py-3 px-4 text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Contact</th>
                <th className="py-3 px-4 text-[10px] font-semibold text-slate-500 uppercase tracking-wider text-right">Credit Limit</th>
                <th className="py-3 px-4 text-[10px] font-semibold text-slate-500 uppercase tracking-wider text-right">Outstanding</th>
                <th className="py-3 px-4 text-[10px] font-semibold text-slate-500 uppercase tracking-wider text-center">Credit</th>
                <th className="py-3 px-4 text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Created</th>
                <th className="py-3 px-4 text-[10px] font-semibold text-slate-500 uppercase tracking-wider text-right w-24 sticky right-0 bg-white shadow-[-8px_0_12px_-4px_rgba(0,0,0,0.08)]">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white">
              {filteredCustomers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-16 text-center text-sm text-slate-400 font-medium">
                    No customers found matching your filters.
                  </td>
                </tr>
              ) : (
                filteredCustomers.map((c: any) => {
                  const isSelected = selectedCustomers.has(c.id);
                  const name = c.name || "Unknown";

                  const outstanding = c.outstanding_infos?.amount ?? c.outstanding ?? 0;
                  const customerEmail = c.contact_infos?.email || c.email || "";
                  const customerPhone = c.contact_infos?.mobile_number || c.mobile_number || "";
                  const customerCreditLimit = c.credit_infos?.limit ?? c.credit_limit ?? 0;
                  const createdDate = c.created_at ? new Date(c.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";

                  return (
                    <tr
                      key={c.id}
                      className={`group transition-all cursor-default ${isSelected ? "bg-blue-50 border-l-2 border-l-blue-500" : "hover:bg-slate-50/60"}`}
                    >
                      <td className="px-4 py-4 border-b border-slate-200 w-10 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectCustomer(c.id)}
                          className="rounded border-slate-350 text-blue-600 focus:ring-blue-500/20 cursor-pointer"
                        />
                      </td>
                      <td className="px-4 py-4 border-b border-slate-200">
                        <span className="text-[11px] font-mono font-semibold text-slate-700">{c.ui_id || c.id?.slice(0, 8)}</span>
                      </td>
                      <td className="px-4 py-4 border-b border-slate-200">
                        <div className="flex items-center gap-3">
                          <div className="min-w-0">
                            <p className="text-[13px] font-bold text-slate-800 truncate">{name}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4 border-b border-slate-200">
                        <p className="text-[12px] font-semibold text-slate-600 truncate">{customerEmail || "—"}</p>
                        <p className="text-[11px] font-medium text-slate-400">{customerPhone || "—"}</p>
                      </td>
                      <td className="px-4 py-4 border-b border-slate-200 text-right">
                        <span className="text-[13px] font-bold text-slate-700 font-mono">{fmt(customerCreditLimit)}</span>
                      </td>
                      <td className="px-4 py-4 border-b border-slate-200 text-right">
                        <span className={`text-[13px] font-bold font-mono ${outstanding > 0 ? "text-rose-600" : "text-emerald-600"}`}>
                          {fmt(outstanding)}
                        </span>
                      </td>
                      <td className="px-4 py-4 border-b border-slate-200 text-center">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          c.can_have_credit
                            ? "bg-emerald-50 text-emerald-700 border-emerald-100"
                            : "bg-slate-50 text-slate-400 border-slate-200"
                        }`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${c.can_have_credit ? "bg-emerald-500" : "bg-slate-400"}`} />
                          {c.can_have_credit ? "Yes" : "No"}
                        </span>
                      </td>
                      <td className="px-4 py-4 border-b border-slate-200">
                        <span className="text-[11px] font-semibold text-slate-500">{createdDate}</span>
                      </td>
                      <td className="px-4 py-4 border-b border-slate-200 text-right sticky right-0 bg-white group-hover:bg-slate-50 border-l border-slate-200 z-10 shadow-[-8px_0_12px_-4px_rgba(0,0,0,0.08)] transition-colors whitespace-nowrap">
                        <div className="flex items-center justify-end gap-2 relative">
                          <button
                            onClick={() => navigate(`/customers/${c.id}`)}
                            className="text-emerald-500 hover:text-emerald-600 transition-colors p-1"
                            title="View Customer"
                          >
                            <Eye size={15} />
                          </button>
                          <button
                            onClick={() => navigate(`/customers/${c.id}/edit`)}
                            className="text-amber-400 hover:text-amber-500 transition-colors p-1"
                            title="Edit Customer"
                          >
                            <Pencil size={15} />
                          </button>
                          <div className="relative">
                            <button
                              ref={activeMenuId === c.id ? menuBtnRef : undefined}
                              onClick={(e) => { e.stopPropagation(); setActiveMenuId(activeMenuId === c.id ? null : c.id); }}
                              className="text-slate-800 hover:text-slate-900 transition-colors p-1"
                              title="More actions"
                            >
                              <MoreVertical size={15} />
                            </button>
                            <ActionMenu
                              triggerRef={menuBtnRef}
                              open={activeMenuId === c.id}
                              onClose={() => setActiveMenuId(null)}
                              width={176}
                            >
                              <ActionMenuItem icon={<CreditCard size={13} />} onClick={() => { setActiveMenuId(null); setSelectedCustomerForPayment(c); }}>
                                Record Payment
                              </ActionMenuItem>
                              <ActionMenuItem icon={<Plus size={13} />} onClick={() => { setActiveMenuId(null); navigate(`/billing?customer_id=${c.id}`); }}>
                                Record Sale
                              </ActionMenuItem>
                              <ActionMenuDivider />
                              <ActionMenuItem icon={<Trash2 size={13} />} danger onClick={() => { setActiveMenuId(null); handleDeleteCustomer(c.id); }}>
                                Delete
                              </ActionMenuItem>
                            </ActionMenu>
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}

              {/* Loading more indicator */}
              {loadingMore && (
                <tr>
                  <td colSpan={8} className="py-4 text-center">
                    <Loader2 size={16} className="animate-spin text-blue-500 mx-auto" />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          <div ref={!isMobile ? lastElementRef : null} className="h-4 w-full" />
        </div>

        {/* Footer row count */}
        {!loading && filteredCustomers.length > 0 && (
          <PaginationFooter
            loadedCount={filteredCustomers.length}
            totalCount={Math.max(filteredCustomers.length, totalCount || filteredCustomers.length)}
            itemLabel="customers"
            hasMore={hasMore}
            loadingMore={loadingMore}
            onLoadMore={loadMore}
          />
        )}
      </div>
      </div>

      <RecordPaymentModal 
        show={!!selectedCustomerForPayment} 
        onClose={() => setSelectedCustomerForPayment(null)} 
        customer={selectedCustomerForPayment} 
        onSuccess={() => { 
          setSelectedCustomerForPayment(null); 
          setRefreshKey(prev => prev + 1); 
        }} 
      />

      {/* ── Excel Import Modal ── */}
      <ExcelImportModal
        open={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        onSuccess={() => { setIsImportOpen(false); setRefreshKey(prev => prev + 1); }}
        entityType="customer"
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
    </>
  );
};

export default CustomerList;
