import { Filter, Users, ExternalLink, Eye, Pencil, MoreVertical, Trash2, Mail, RefreshCw } from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { StatCard } from '@/components/common/StatsCard';
import SkeletonLoader from "@/components/common/SkeletonLoader";
import { GradientButton, SearchBar, Button } from '@/components/ui';
import { useApi } from '@/context/ApiContext';
import { ENDPOINTS, getShopId } from '@/services/endpoints';
import type { EmployeeRecord } from '@/types/api';
import { useHeader } from '@/context/HeaderContext';
import { useToast } from '@/context/ToastContext';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ColumnPicker } from '@/components/common/ColumnPicker';
import { RightSidebarFilter } from '@/components/common/RightSidebarFilter';
import { employeeApi } from '@/services/api/employee';
import { useEffect, useMemo, useState, useRef, useCallback } from 'react';
import ActionMenu, { ActionMenuItem } from '@/components/common/ActionMenu';
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll';
import { PaginationFooter, PaginationCountPill } from '@/components/common/PaginationFooter';

export default function Employee() {
  const { getData, postData, deleteData, loading, error, clearError, getLastError } = useApi();
  const { showToast } = useToast();

  useEffect(() => {
    if (error) {
      showToast(error, "error");
      clearError();
    }
  }, [error, clearError, showToast]);
  const navigate = useNavigate();
  const location = useLocation();
  const isCleanMode = new URLSearchParams(location.search).get("mode") === "clean";

  const handleOpenNewTab = () => {
    window.open(`${window.location.pathname}?mode=clean`, "_blank", "noopener,noreferrer");
  };

  const { setActions, setBottomActions } = useHeader();

  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [fromDate, setFromDate] = useState<string>("");
  const [toDate, setToDate] = useState<string>("");
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isBulkDeleteDialogOpen, setIsBulkDeleteDialogOpen] = useState(false);
  const [employeeToDelete, setEmployeeToDelete] = useState<EmployeeRecord | null>(null);
  const [selectedEmployees, setSelectedEmployees] = useState<Set<string>>(new Set());
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);

  const handleRefresh = useCallback(() => {
    setIsRefreshing(true);
    window.dispatchEvent(new CustomEvent('clear-api-cache'));
    setRefreshKey(prev => prev + 1);
    setTimeout(() => setIsRefreshing(false), 800);
  }, []);

  // Dynamic Column State
  const [availableKeys, setAvailableKeys] = useState<string[]>([]);
  const [selectedKeys, setSelectedKeys] = useState<string[]>(() => {
    const saved = localStorage.getItem('employee_table_columns');
    return saved ? JSON.parse(saved) : ["email", "mobile_number", "role"];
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

        <GradientButton path="/employee/add" className="h-8 flex items-center px-4 text-[12px] rounded-lg">
          + Add Employee
        </GradientButton>
      </div>
    );
    return () => setActions(null);
  }, [setActions, navigate, isCleanMode, isRefreshing, handleRefresh]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchTerm), 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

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

    const res = await getData(`${ENDPOINTS.EMPLOYEES}/by/shop/${targetShopId}`, params);
    let data: EmployeeRecord[] = [];
    let total = 0;
    let overallDatas: any = null;
    if (res) {
      const raw = res.data?.datas ? res.data.datas : (Array.isArray(res.data) ? res.data : [res.data]);
      data = (Array.isArray(raw) ? raw : [raw]).filter(Boolean);
      overallDatas = res.data?.overall_datas ?? null;
      total = res.data?.total_count ?? res.data?.total ?? overallDatas?.total_employees ?? 0;
    }

    return {
      items: data,
      hasMore: total > 0 ? data.length === limit && (offset * limit) < total : data.length === limit,
      stats: overallDatas,
      total,
    };
  }, [getData]);

  const infiniteFilters = useMemo(() => ({
    search: debouncedSearch,
    fromDate,
    toDate,
    refreshKey,
  }), [debouncedSearch, fromDate, toDate, refreshKey]);

  const {
    items: employees,
    loading: listLoading,
    loadingMore,
    hasMore,
    loadMore,
    totalCount,
    stats: empStats,
    lastElementRef,
  } = useInfiniteScroll<EmployeeRecord, typeof infiniteFilters>({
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
    if (!employees || employees.length === 0) return;
    const keys = new Set<string>();
    employees.forEach((e: any) => {
      if (!e) return;
      Object.keys(e).forEach(k => {
        if (!["id", "shop_id", "ui_id", "name", "datas", "created_at", "updated_at", "joined_date"].includes(k)) {
          keys.add(k);
        }
      });
      if (e.datas) {
        Object.keys(e.datas).forEach(k => {
          if (!["id", "shop_id", "name", "salary_range", "address"].includes(k)) {
            keys.add(k);
          }
        });
      }
      keys.add("joined_date");
    });
    setAvailableKeys(Array.from(keys).sort());
  }, [employees]);

  const handleDelete = async () => {
    if (!employeeToDelete) return;
    try {
      const targetShopId = getShopId();
      if (!targetShopId) {
        showToast("Shop ID not found", "error");
        return;
      }
      const targetId = String(employeeToDelete.employee_id || employeeToDelete.id);
      const res = await deleteData(`${ENDPOINTS.EMPLOYEES}/${targetShopId}/${targetId}`);
      if (res) {
        showToast("Employee deleted successfully", "success");
        setSelectedEmployees(prev => {
          const next = new Set(prev);
          next.delete(String(employeeToDelete.employee_id || employeeToDelete.id));
          return next;
        });
        setRefreshKey(prev => prev + 1);
      }
    } catch (err: any) {
      showToast(err?.message || "Failed to delete employee", "error");
    } finally {
      setIsDeleteDialogOpen(false);
      setEmployeeToDelete(null);
    }
  };

  const handleBulkDelete = () => {
    if (selectedEmployees.size === 0) return;
    setIsBulkDeleteDialogOpen(true);
  };

  const handleBulkDeleteConfirm = async () => {
    if (selectedEmployees.size === 0) return;
    setIsBulkDeleteDialogOpen(false);
    const targetShopId = getShopId();
    if (!targetShopId) {
      showToast("Shop ID not found", "error");
      return;
    }
    try {
      const res: any = await postData(
        `${ENDPOINTS.EMPLOYEES}/${targetShopId}/bulk-delete`,
        { ids: Array.from(selectedEmployees) }
      );
      if (!res) {
        const errMsg = getLastError();
        clearError();
        showToast(errMsg || "You are not authorized or failed to delete selected employees.", "error");
        return;
      }
      const resData = res?.data || res;
      const deletedCount = resData?.deleted_count ?? 0;
      const failedCount = resData?.failed_count ?? 0;
      const total = resData?.total ?? selectedEmployees.size;

      if (failedCount === 0) {
        showToast(`Successfully deleted all ${deletedCount} selected employees.`, "success");
      } else if (deletedCount > 0) {
        showToast(`Deleted ${deletedCount} of ${total} employees. ${failedCount} could not be deleted.`, "warning");
      } else {
        showToast(`Could not delete selected employees (${failedCount} failed).`, "error");
      }
      setSelectedEmployees(new Set());
      setRefreshKey(prev => prev + 1);
    } catch (e: any) {
      showToast(e?.message || "Failed to bulk delete employees", "error");
    }
  };

  const handleResendVerification = async (emp: EmployeeRecord) => {
    const empId = emp?.employee_id || emp?.id || (emp as any)?._id;
    const currentShopId = emp?.shop_id || getShopId();

    if (!empId || !currentShopId) {
      showToast("Missing employee ID or shop ID", "error");
      return;
    }
    try {
      await employeeApi.resendVerificationEmail({
        id: String(empId),
        shop_id: String(currentShopId)
      });
      showToast("Verification invite email sent successfully!", "success");
    } catch (err: any) {
      const msg = err?.detail?.description || err?.detail?.msg || err?.message || "Failed to send verification email";
      showToast(msg, "error");
    }
  };

  const toggleSelectEmployee = (id: string) => {
    setSelectedEmployees(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const filteredEmployees = useMemo(() => {
    let result = employees;

    if (debouncedSearch) {
      const q = debouncedSearch.toLowerCase();
      result = result.filter((emp: any) => {
        if (!emp) return false;
        const name = emp.name || "";
        const email = emp.email || "";
        const mobile = emp.mobile_number || "";
        const role = emp.role || "";
        const empId = emp.ui_id || emp.id || "";
        return name.toLowerCase().includes(q) ||
               email.toLowerCase().includes(q) ||
               mobile.toLowerCase().includes(q) ||
               role.toLowerCase().includes(q) ||
               empId.toLowerCase().includes(q) ||
               (emp.employee_id || "").toLowerCase().includes(q);
      });
    }

    return result;
  }, [employees, debouncedSearch]);

  

  useEffect(() => {
    if (selectedEmployees.size >= 1) {
      setBottomActions(
        <div className="flex items-center justify-between w-full animate-in fade-in slide-in-from-right-4 duration-300">
          <div className="flex items-center gap-3">
            <div className="w-7 h-7 rounded-md bg-blue-500 text-white flex items-center justify-center text-[10px] font-black shrink-0">
              E
            </div>
            <div>
              <p className="text-[12px] font-bold text-slate-800 leading-tight">
                Selected {selectedEmployees.size} {selectedEmployees.size === 1 ? "Employee" : "Employees"}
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
  }, [selectedEmployees, setBottomActions]);

  if ((loading || listLoading) && employees.length === 0 && !searchTerm && !debouncedSearch) {
    return (
      <div className="flex-1 p-6">
        <SkeletonLoader variant="list" rows={8} showStats={true} />
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 gap-2.5 font-sans w-full overflow-hidden relative">
      <style>{`
        .pf-scroll::-webkit-scrollbar { width:6px; height:6px; } 
        .pf-scroll::-webkit-scrollbar-track { background:#f4f7fb } 
        .pf-scroll::-webkit-scrollbar-thumb { background:#cbd5e1; border-radius:3px }
        .pf-scroll::-webkit-scrollbar-thumb:hover { background:#94a3b8 }
      `}</style>

      {/* Stats Section */}
      {!isCleanMode && (
        <div className="flex gap-3 overflow-x-auto pb-1 scrollbar-none">
          <StatCard
            icon={<Users size={18} />}
            iconBg="bg-blue-50 text-blue-650"
            label="Total Members"
            value={Math.max(employees.length, totalCount || empStats?.total_employees || employees.length).toString()}
            subValue="active members"
          />
        </div>
      )}

      {/* Toolbar */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-2.5 px-3 sm:px-3.5 flex flex-wrap items-center gap-2 shadow-xs mt-2">
        <SearchBar
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          onClear={() => setSearchTerm("")}
          placeholder="Search employee name, role…"
          size="sm"
          className="w-full sm:w-72 md:w-80 shrink-0"
        />
        <Button
          type="button"
          variant="outline"
          onClick={() => setIsFilterOpen(true)}
          className={Boolean(fromDate || toDate) ? "border-blue-200 text-blue-600 bg-blue-50/60" : ""}
        >
          <Filter size={14} />
          Filters
          {Boolean(fromDate || toDate) && <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />}
        </Button>
        <ColumnPicker
          availableKeys={availableKeys}
          selectedKeys={selectedKeys}
          onApply={setSelectedKeys}
          storageKey="employee_table_columns"
          className="h-8 px-3 rounded-md border border-slate-200 text-slate-655 bg-white hover:bg-slate-50 active:scale-95 transition-all text-xs font-semibold shadow-sm shrink-0 flex items-center justify-center gap-1.5"
        />
        <div className="flex-1" />

        {(!listLoading || employees.length > 0) && (
          <PaginationCountPill
            loadedCount={employees.length}
            totalCount={Math.max(employees.length, totalCount || empStats?.total_employees || employees.length)}
            filteredCount={filteredEmployees.length}
            isFilteredNarrowed={filteredEmployees.length !== employees.length}
            itemLabel="employees"
            icon={<Users size={13} className="text-slate-500 shrink-0" />}
          />
        )}
      </div>

      <RightSidebarFilter
        isOpen={isFilterOpen}
        onClose={() => setIsFilterOpen(false)}
        onApply={() => {}}
        onClear={() => { setFromDate(""); setToDate(""); }}
        title="Employee Filters"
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



      {/* Table Section */}
      <div className="bg-white rounded-lg shadow-sm border border-slate-100 min-w-0 overflow-hidden flex flex-col flex-1 min-h-0 mt-2">
        {/* Mobile Card View */}
        <div className="md:hidden flex-1 overflow-y-auto p-2.5 space-y-2.5">
          {filteredEmployees.length === 0 ? (
            <div className="py-16 text-center text-slate-400 font-medium italic text-sm">No employees matching your filters.</div>
          ) : (
            filteredEmployees.map((emp) => {
              const empId = String(emp.employee_id || emp.id);
              const isSelected = selectedEmployees.has(empId);
              const role = (emp.datas as any)?.role || (emp as any).role;
              const email = (emp.datas as any)?.email || (emp as any).email;
              const phone = (emp.datas as any)?.mobile_number || (emp as any).mobile_number || (emp.datas as any)?.phone;

              return (
                <div
                  key={`mob-emp-${empId}`}
                  onClick={() => navigate(`/employee/${empId}`)}
                  className={`rounded-xl border p-3 transition-all active:scale-[0.99] cursor-pointer ${
                    isSelected ? "border-blue-400 bg-blue-50/30" : "border-slate-200 bg-white shadow-xs"
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelectEmployee(empId)}
                      onClick={(e) => e.stopPropagation()}
                      className="mt-1 rounded border-slate-300 text-blue-600 focus:ring-blue-500/20 w-4 h-4 shrink-0"
                    />
                    <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 border border-blue-100 flex items-center justify-center font-bold text-sm shrink-0">
                      {String(emp.name || "E").charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[13px] font-bold text-slate-900 truncate">{emp.name || "Unknown"}</p>
                          {role && (
                            <span className="inline-block mt-0.5 text-[10px] font-semibold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md">
                              {String(role)}
                            </span>
                          )}
                        </div>
                        {emp.accepted ? (
                          <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border bg-emerald-50 text-emerald-600 border-emerald-100">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            Accepted
                          </span>
                        ) : (
                          <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border bg-amber-50 text-amber-600 border-amber-100">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                            Pending
                          </span>
                        )}
                      </div>
                      {(phone || email) && (
                        <div className="mt-1 text-[11px] text-slate-500 space-y-0.5">
                          {phone && <p className="font-medium text-slate-600">{String(phone)}</p>}
                          {email && <p className="truncate text-slate-400">{String(email)}</p>}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="mt-2.5 pt-2 border-t border-slate-100 flex flex-wrap items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                    {!emp.accepted && (
                      <button
                        type="button"
                        onClick={() => handleResendVerification(emp)}
                        className="h-8 px-2.5 rounded-lg bg-blue-50 text-blue-700 text-[11px] font-semibold flex items-center gap-1"
                      >
                        <Mail size={12} /> Resend
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => navigate(`/employee/${empId}`)}
                      className="h-8 px-2.5 rounded-lg bg-emerald-50 text-emerald-700 text-[11px] font-semibold flex items-center gap-1"
                    >
                      <Eye size={13} /> View
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/employee/${empId}/edit`)}
                      className="h-8 px-2.5 rounded-lg bg-amber-50 text-amber-700 text-[11px] font-semibold flex items-center gap-1"
                    >
                      <Pencil size={12} /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => { setEmployeeToDelete(emp); setIsDeleteDialogOpen(true); }}
                      className="h-8 w-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center"
                      title="Delete Employee"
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

        <div className="hidden md:block overflow-x-auto overflow-y-auto flex-1 pf-scroll">
          <table className="w-full text-left border-collapse relative">
            <thead className="sticky top-0 z-20 bg-white shadow-[0_1px_0_0_#e2e8f0]">
              <tr>
                <th className="px-4 py-4 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={filteredEmployees.length > 0 && filteredEmployees.every(emp => selectedEmployees.has(String(emp.employee_id || emp.id)))}
                    onChange={() => {
                      const allSelected = filteredEmployees.length > 0 && filteredEmployees.every(emp => selectedEmployees.has(String(emp.employee_id || emp.id)));
                      if (allSelected) {
                        setSelectedEmployees(new Set());
                      } else {
                        setSelectedEmployees(new Set(filteredEmployees.map(emp => String(emp.employee_id || emp.id))));
                      }
                    }}
                    className="rounded border-slate-350 text-blue-600 focus:ring-blue-500/20 cursor-pointer"
                  />
                </th>
                <th className="px-4 py-3 text-[10px] font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap min-w-[200px]">Employee Name</th>
                <th className="px-4 py-3 text-[10px] font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap">Status</th>
                {selectedKeys.map(key => (
                  <th key={key} className="px-4 py-3 text-[10px] font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap">{key.replace(/_/g, ' ')}</th>
                ))}
                <th className="px-4 py-3 text-right text-[10px] font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap w-24 sticky right-0 bg-white shadow-[-8px_0_12px_-4px_rgba(0,0,0,0.08)]">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {filteredEmployees.length === 0 ? (
                <tr>
                  <td colSpan={selectedKeys.length + 5} className="py-20 text-center text-slate-400 font-medium italic">No employees matching your filters.</td>
                </tr>
              ) : (
                filteredEmployees.map((emp) => {
                  const empId = String(emp.employee_id || emp.id);
                  const isSelected = selectedEmployees.has(empId);

                  return (
                    <tr
                      key={empId}
                      className={`group transition-all cursor-default ${isSelected ? "bg-blue-50 border-l-2 border-l-blue-500" : "hover:bg-slate-50/60"}`}
                    >
                      <td className="px-6 py-4 w-10 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectEmployee(empId)}
                          className="rounded border-slate-350 text-blue-600 focus:ring-blue-500/20 cursor-pointer"
                        />
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center gap-3">
                          <div>
                            <p className="text-sm font-semibold text-slate-700 tracking-tight">{emp.name || 'Unknown'}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        {emp.accepted ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold border shadow-sm bg-emerald-50 text-emerald-600 border-emerald-100">
                            <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            Accepted
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold border shadow-sm bg-amber-50 text-amber-600 border-amber-100">
                            <div className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                            Pending
                          </span>
                        )}
                      </td>
                      {selectedKeys.map(key => {
                        const value = (emp.datas as any)?.[key] ?? (emp as any)[key];
                        const displayValue = value === undefined || value === null ? "—" :
                          typeof value === 'object' ? (Array.isArray(value) ? value.join(", ") : JSON.stringify(value)) :
                            String(value);
                        return (
                          <td key={key} className="px-6 py-4 whitespace-nowrap">
                            <p className={`text-[12px] font-semibold tracking-tight ${key === 'role' ? 'text-blue-600 bg-blue-50 w-fit px-2 py-0.5 rounded-md' : 'text-slate-650'}`}>
                              {displayValue}
                            </p>
                          </td>
                        );
                      })}
                      <td className="px-6 py-4 text-right sticky right-0 bg-white group-hover:bg-slate-50 border-l border-slate-100 z-10 shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.05)] transition-colors whitespace-nowrap">
                        <div className="flex items-center justify-end gap-2 relative">
                          <button
                            onClick={() => navigate(`/employee/${empId}`)}
                            className="text-emerald-500 hover:text-emerald-600 transition-colors p-1"
                            title="View Employee"
                          >
                            <Eye size={15} />
                          </button>
                          <button
                            onClick={() => navigate(`/employee/${empId}/edit`)}
                            className="text-amber-400 hover:text-amber-500 transition-colors p-1"
                            title="Edit Employee"
                          >
                            <Pencil size={15} />
                          </button>
                          <div className="relative">
                            <button
                              ref={activeMenuId === empId ? menuBtnRef : undefined}
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveMenuId(activeMenuId === empId ? null : empId);
                              }}
                              className="text-slate-800 hover:text-slate-900 transition-colors p-1 cursor-pointer"
                              title="More actions"
                            >
                              <MoreVertical size={15} />
                            </button>
                            <ActionMenu
                              triggerRef={menuBtnRef}
                              open={activeMenuId === empId}
                              onClose={() => setActiveMenuId(null)}
                              width={160}
                            >
                              {!emp.accepted && (
                                <ActionMenuItem
                                  icon={<Mail size={13} />}
                                  onClick={() => {
                                    setActiveMenuId(null);
                                    handleResendVerification(emp);
                                  }}
                                >
                                  Resend Invite
                                </ActionMenuItem>
                              )}
                              <ActionMenuItem
                                icon={<Trash2 size={13} />}
                                danger
                                onClick={() => {
                                  setActiveMenuId(null);
                                  setEmployeeToDelete(emp);
                                  setIsDeleteDialogOpen(true);
                                }}
                              >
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
            </tbody>
          </table>
          <div ref={!isMobile ? lastElementRef : null} className="h-4 w-full" />
        </div>

        {!listLoading && employees.length > 0 && (
          <PaginationFooter
            loadedCount={employees.length}
            totalCount={Math.max(employees.length, totalCount || empStats?.total_employees || employees.length)}
            filteredCount={filteredEmployees.length}
            isFilteredNarrowed={filteredEmployees.length !== employees.length}
            itemLabel="employees"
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
        title="Remove Employee"
        description={`Are you sure you want to remove ${employeeToDelete?.name}? This action cannot be undone.`}
        confirmText="Remove Member"
        type="danger"
      />

      <ConfirmDialog
        isOpen={isBulkDeleteDialogOpen}
        onClose={() => setIsBulkDeleteDialogOpen(false)}
        onConfirm={handleBulkDeleteConfirm}
        title="Delete Selected Employees"
        description={`Are you sure you want to delete all ${selectedEmployees.size} selected employees? This action cannot be undone.`}
        confirmText={`Delete ${selectedEmployees.size} Employees`}
        type="danger"
      />
    </div>
  );
}
