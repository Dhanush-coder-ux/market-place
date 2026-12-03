import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { Building2, Phone, ExternalLink, Filter, ChevronRight, Eye, Pencil, Trash2, MoreVertical, Plus, FileUp, RefreshCw } from "lucide-react";
import { useInfiniteScroll } from "@/hooks/useInfiniteScroll";
import ExcelImportModal from "@/components/common/ExcelImportModal";
import { GradientButton, ReusableSelect, SearchBar, Button } from "@/components/ui";
import { useNavigate, useLocation } from "react-router-dom";
import { useApi } from "@/context/ApiContext";
import { ENDPOINTS, getShopId } from "@/services/endpoints";
import { supplierApi } from "@/services/api/supplier";
import type { SupplierRecord } from "@/types/api";
import { useHeader } from "@/context/HeaderContext";
import { useToast } from "@/context/ToastContext";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { ColumnPicker } from "@/components/common/ColumnPicker";
import { StatCard } from "@/components/common/StatsCard";
import { useQuickCreate } from "@/features/common/QuickCreate/QuickCreateContext";
import { RightSidebarFilter } from "@/components/common/RightSidebarFilter";
import SkeletonLoader from "@/components/common/SkeletonLoader";
import ActionMenu, { ActionMenuItem } from "@/components/common/ActionMenu";
import { getSupplierOutstanding } from "../type";
import { PaginationFooter, PaginationCountPill } from "@/components/common/PaginationFooter";


const COLUMN_LABELS: Record<string, string> = {
  contact_person:  "Contact Person Name",
  contact_email:   "Contact Person Email",
  contact_mobile:  "Contact Person Mobile No.",
  email:           "Supplier Email",
  mobile_number:   "Supplier Mobile No.",
  gst_no:          "GST No.",
  city:            "City",
  zipcode:         "ZIP Code",
  address:         "Street Address",
  current_outstanding: "Current Outstanding",
};

const SupplierRow = ({ sup, isSelected, isChecked, onToggleCheck, onSelect, onEdit, onView, onDelete, selectedKeys }: any) => {
  const navigate = useNavigate();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);

  return (
    <tr
      className={`group transition-all cursor-pointer ${isChecked || isSelected ? "bg-blue-50 border-l-2 border-l-blue-500" : "md:hover:bg-blue-50/30"}`}
      onClick={() => onSelect(sup)}
    >
      <td className="px-4 py-4 w-10 text-center" onClick={(e) => e.stopPropagation()}>
        <input
          type="checkbox"
          checked={isChecked}
          onChange={() => onToggleCheck(sup.id)}
          className="rounded border-slate-350 text-blue-600 focus:ring-blue-500/20 cursor-pointer"
        />
      </td>
      <td className="px-6 py-4 whitespace-nowrap">
        <span className="text-[11px] font-mono font-semibold text-slate-700">{sup.ui_id || sup.id?.slice(0, 8)}</span>
      </td>
      <td className="px-6 py-4 whitespace-nowrap">
        <div className="flex items-center gap-3">
          <div>
            <p className="text-sm font-semibold text-slate-700 tracking-tight">{String(sup.name)}</p>
          </div>
        </div>
      </td>

      {selectedKeys.map((key: string) => {
        let val: any = "—";
        if (key === "email") val = sup.contact_infos?.email ?? sup.email;
        else if (key === "mobile_number") val = sup.contact_infos?.mobile_number ?? sup.mobile_number;
        else if (key === "contact_person") val = sup.contact_person_infos?.name ?? sup.contact_info?.name;
        else if (key === "contact_email") val = sup.contact_person_infos?.email ?? sup.contact_info?.email;
        else if (key === "contact_mobile") val = sup.contact_person_infos?.mobile_number ?? sup.contact_info?.mobile_number;
        else if (key === "city") val = sup.location_infos?.city ?? sup.additional_infos?.city ?? sup.datas?.address?.city;
        else if (key === "zipcode") val = sup.location_infos?.zipcode ?? sup.datas?.address?.zipcode;
        else if (key === "address") val = sup.location_infos?.full_address ?? sup.datas?.address?.full_address;
        else if (key === "current_outstanding") {
          const amount = getSupplierOutstanding(sup);
          val = `₹${amount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        }
        else {
          val = (sup as any)[key] ?? (sup.contact_person_infos as any)?.[key] ?? (sup.contact_info as any)?.[key] ?? (sup.additional_infos as any)?.[key] ?? (sup.datas as any)?.[key] ?? "—";
        }
        const displayVal = (val === null || val === undefined) ? "—" : (typeof val === 'object' ? JSON.stringify(val) : String(val));
        return (
          <td key={key} className="px-6 py-4 whitespace-nowrap">
            <p className={`text-[12px] font-semibold tracking-tight ${key === 'current_outstanding' && getSupplierOutstanding(sup) > 0 ? 'text-rose-600' : 'text-slate-600'}`}>
              {displayVal}
            </p>
          </td>
        );
      })}

      <td className="px-6 py-4 text-right sticky right-0 bg-white group-hover:bg-slate-50 border-l border-slate-100 z-10 shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.05)] transition-colors whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-end gap-2 relative">
          <button onClick={() => onView(sup.id)} className="text-emerald-500 hover:text-emerald-600 transition-colors p-1" title="View Supplier">
            <Eye size={15} />
          </button>
          <button onClick={() => onEdit(sup.id)} className="text-amber-400 hover:text-amber-500 transition-colors p-1" title="Edit Supplier">
            <Pencil size={15} />
          </button>
          <div className="relative">
            <button ref={menuTriggerRef} onClick={(e) => { e.stopPropagation(); setIsMenuOpen(!isMenuOpen); }} className="text-slate-800 hover:text-slate-900 transition-colors p-1" title="More actions">
              <MoreVertical size={15} />
            </button>
            <ActionMenu
              triggerRef={menuTriggerRef}
              open={isMenuOpen}
              onClose={() => setIsMenuOpen(false)}
              width={160}
            >
              <ActionMenuItem icon={<Plus size={13} />} onClick={() => { setIsMenuOpen(false); navigate(`/purchase/add`, { state: { supplier: sup } }); }}>
                Add Purchase
              </ActionMenuItem>
              <ActionMenuItem icon={<Trash2 size={13} />} onClick={() => { setIsMenuOpen(false); onDelete(sup); }}>
                Delete Supplier
              </ActionMenuItem>
            </ActionMenu>
          </div>
        </div>
      </td>
    </tr>
  );
};

const Supplier = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const isCleanMode = new URLSearchParams(location.search).get("mode") === "clean";

  const { getData, postData, getLastError, clearError } = useApi();
  const { setActions, setBottomActions } = useHeader();
  const { showToast } = useToast();
  const { openQuickCreate } = useQuickCreate();

  const handleOpenNewTab = () => {
    window.open(`${window.location.pathname}?mode=clean`, "_blank", "noopener,noreferrer");
  };

  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filters, setFilters] = useState({
    status: "All",
    type: "All",
    city: "All",
    state: "All"
  });

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchTerm), 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const [refreshKey, setRefreshKey] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isBulkDeleteDialogOpen, setIsBulkDeleteDialogOpen] = useState(false);
  const [supplierToDelete, setSupplierToDelete] = useState<SupplierRecord | null>(null);
  const [selectedSupplier, setSelectedSupplier] = useState<SupplierRecord | null>(null);
  const [selectedSuppliers, setSelectedSuppliers] = useState<Set<string>>(new Set());
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);

  const fetchPage = useCallback(async (limit: number, offset: number, filtersState: any) => {
    const params: Record<string, string> = {
      limit: limit.toString(),
      offset: offset.toString(),
      include_meta: "true",
    };
    if (filtersState.search) params.q = filtersState.search;
    if (filtersState.fromDate) params.from_date = filtersState.fromDate;
    if (filtersState.toDate) params.to_date = filtersState.toDate;
    if (filtersState.status === "Outstanding") params.exclude_non_outstanding = "true";
    if (filtersState.status === "Cleared") params.exclude_outstanding = "true";
    if (filtersState.type && filtersState.type !== "All") params.type = filtersState.type;
    if (filtersState.city && filtersState.city !== "All") params.city = filtersState.city;
    if (filtersState.state && filtersState.state !== "All") params.state = filtersState.state;

    const currentShopId = getShopId();
    const res = await getData(`${ENDPOINTS.SUPPLIERS}/by/shop/${currentShopId}`, params);
    let data: SupplierRecord[] = [];
    let total = 0;
    if (res) {
      const rawData = res.data;
      data = Array.isArray(rawData) ? rawData : (rawData?.suppliers ?? rawData?.datas ?? []);
      total = res.data?.total_count ?? res.data?.total ?? (res as any)?.total_count ?? (res as any)?.total ?? 0;
    }
    return {
      items: data,
      hasMore: total > 0 ? data.length === limit && (offset * limit) < total : data.length === limit,
      total
    };
  }, [getData]);

  const infiniteFilters = useMemo(() => ({
    search: debouncedSearch,
    fromDate,
    toDate,
    status: filters.status,
    type: filters.type,
    city: filters.city,
    state: filters.state,
    refreshKey
  }), [debouncedSearch, fromDate, toDate, filters.status, filters.type, filters.city, filters.state, refreshKey]);

  const { items: suppliers, loading, loadingMore, hasMore, loadMore, totalCount, lastElementRef } = useInfiniteScroll<SupplierRecord, typeof infiniteFilters>({
    fetchPage,
    filters: infiniteFilters,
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

  const handleRefresh = useCallback(() => {
    setIsRefreshing(true);
    window.dispatchEvent(new CustomEvent('clear-api-cache'));
    setRefreshKey(prev => prev + 1);
    setTimeout(() => setIsRefreshing(false), 800);
  }, []);
  
  const availableTypes = useMemo(() => {
    const standard = ["Vendor", "Manufacturer", "Distributor", "Service Provider"];
    const set = new Set<string>(standard);
    (suppliers || []).forEach((sup: any) => {
      const type = sup.additional_infos?.type || sup.contact_infos?.type || sup.contact_person_infos?.type || sup.type || sup.datas?.type;
      if (type && typeof type === 'string') {
        const trimmed = type.trim();
        if (trimmed) set.add(trimmed);
      }
    });
    return Array.from(set);
  }, [suppliers]);

  const availableCities = useMemo(() => {
    const set = new Set<string>();
    (suppliers || []).forEach((sup: any) => {
      const city = sup.additional_infos?.city || sup.datas?.address?.city || sup.location_infos?.city;
      if (city && typeof city === 'string') set.add(city.trim());
    });
    return Array.from(set).sort();
  }, [suppliers]);

  const availableStates = useMemo(() => {
    const set = new Set<string>();
    (suppliers || []).forEach((sup: any) => {
      const state = sup.location_infos?.state || sup.datas?.address?.state;
      if (state && typeof state === 'string') set.add(state.trim());
    });
    return Array.from(set).sort();
  }, [suppliers]);

  const activeFilters = useMemo(() => {
    let count = 0;
    if (fromDate) count++;
    if (toDate) count++;
    if (filters.status !== "All") count++;
    if (filters.type !== "All") count++;
    if (filters.city !== "All") count++;
    if (filters.state !== "All") count++;
    return count;
  }, [fromDate, toDate, filters]);

  const resetFilters = () => {
    setFromDate("");
    setToDate("");
    setSearchTerm("");
    setFilters({
      status: "All",
      type: "All",
      city: "All",
      state: "All"
    });
  };

  // Dynamic Column State
  const [availableKeys, setAvailableKeys] = useState<string[]>([]);
  const [selectedKeys, setSelectedKeys] = useState<string[]>(() => {
    const saved = localStorage.getItem('supplier_table_columns');
    const defaultCols = ["contact_person", "contact_email", "contact_mobile", "email", "mobile_number", "city", "current_outstanding"];
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && !parsed.includes("current_outstanding") && !localStorage.getItem("supplier_outstanding_added")) {
          parsed.push("current_outstanding");
          localStorage.setItem("supplier_outstanding_added", "true");
          localStorage.setItem('supplier_table_columns', JSON.stringify(parsed));
          return parsed;
        }
        return parsed;
      } catch (e) {
        return defaultCols;
      }
    }
    return defaultCols;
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
            className="h-8 w-8 flex items-center justify-center rounded-lg border border-slate-200 text-slate-650 bg-white hover:bg-slate-50 active:scale-95 transition-all shadow-sm shrink-0"
            title="Open in New Tab"
          >
            <ExternalLink size={13} />
          </button>
        )}
        <button
          onClick={() => setIsImportOpen(true)}
          className="h-8 px-3 rounded-lg border border-slate-200 text-slate-650 font-medium text-[12px] bg-white hover:bg-slate-50 transition-colors flex items-center gap-1.5"
        >
          <FileUp size={13} />
          Import
        </button>

        <GradientButton
          onClick={() => navigate("/supplier/add")}
          className="h-8 flex items-center px-4 text-[12px] rounded-lg"
        >
          + Add Supplier
        </GradientButton>
      </div>
    );
    return () => setActions(null);
  }, [setActions, navigate, openQuickCreate, isCleanMode, isRefreshing, handleRefresh]);

  const toggleSelectSupplier = useCallback((id: string) => {
    setSelectedSuppliers(prev => {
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
    if (selectedSuppliers.size === 0) return;
    setIsBulkDeleteDialogOpen(true);
  };

  const handleBulkDeleteConfirm = async () => {
    if (selectedSuppliers.size === 0) return;
    setIsBulkDeleteDialogOpen(false);
    const currentShopId = getShopId();
    if (!currentShopId) {
      showToast("Shop ID not found", "error");
      return;
    }
    try {
      const res: any = await postData(
        `${ENDPOINTS.SUPPLIERS}/${currentShopId}/bulk-delete`,
        { ids: Array.from(selectedSuppliers) }
      );
      if (!res) {
        const errMsg = getLastError();
        clearError();
        showToast(errMsg || "You are not authorized or failed to delete selected suppliers.", "error");
        return;
      }
      const resData = res?.data || res;
      const deletedCount = resData?.deleted_count ?? 0;
      const failedCount = resData?.failed_count ?? 0;
      const total = resData?.total ?? selectedSuppliers.size;

      if (failedCount === 0) {
        showToast(`Successfully deleted all ${deletedCount} selected suppliers.`, "success");
      } else if (deletedCount > 0) {
        showToast(`Deleted ${deletedCount} of ${total} suppliers. ${failedCount} could not be deleted.`, "warning");
      } else {
        showToast(`Could not delete selected suppliers (${failedCount} failed).`, "error");
      }
      if (selectedSupplier && selectedSuppliers.has(selectedSupplier.id)) {
        setSelectedSupplier(null);
      }
      setSelectedSuppliers(new Set());
      setRefreshKey(prev => prev + 1);
    } catch (e: any) {
      showToast(e?.message || "Failed to bulk delete suppliers", "error");
    }
  };

  useEffect(() => {
    if (selectedSuppliers.size >= 1) {
      setBottomActions(
        <div className="flex flex-wrap items-center justify-between gap-2 w-full animate-in fade-in slide-in-from-right-4 duration-300">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-7 h-7 rounded-md bg-blue-500 text-white flex items-center justify-center text-[10px] font-black shrink-0">
              S
            </div>
            <div>
              <p className="text-[12px] font-bold text-slate-800 leading-tight">
                Selected {selectedSuppliers.size} {selectedSuppliers.size === 1 ? "Supplier" : "Suppliers"}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              onClick={() => setSelectedSuppliers(new Set())}
              className="h-8 px-3 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-500 font-semibold text-[11px] transition-colors"
            >
              Clear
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
    } else if (selectedSupplier) {
      setBottomActions(
        <div className="flex flex-wrap items-center justify-between gap-2 w-full animate-in fade-in slide-in-from-right-4 duration-300">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-7 h-7 rounded-md bg-blue-500 text-white flex items-center justify-center text-[10px] font-black shrink-0">
              {(String(selectedSupplier.name || 'S')).charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="text-[12px] font-bold text-slate-800 leading-tight truncate">{String(selectedSupplier.name)}</p>
              <p className="text-[10px] font-semibold text-slate-400 font-mono">ID: {selectedSupplier.ui_id || selectedSupplier.id?.slice(0, 8)}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              onClick={() => setSelectedSupplier(null)}
              className="h-8 px-3 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-500 font-semibold text-[11px] transition-colors"
            >
              Deselect
            </button>
            <button
              onClick={() => { setSupplierToDelete(selectedSupplier); setIsDeleteDialogOpen(true); }}
              className="h-8 px-3 rounded-md border border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 text-slate-700 font-semibold text-[11px] transition-colors"
            >
              Delete
            </button>
            <button
              onClick={() => navigate(`/supplier/${selectedSupplier.id}/edit`)}
              className="h-8 px-3 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-[11px] transition-colors"
            >
              Edit
            </button>
            <button
              onClick={() => navigate(`/supplier/${selectedSupplier.id}`)}
              className="h-8 px-4 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-semibold text-[11px] transition-colors flex items-center gap-1.5"
            >
              <ChevronRight size={13} />
              View Details
            </button>
          </div>
        </div>
      );
    } else {
      setBottomActions(null);
    }
    return () => setBottomActions(null);
  }, [selectedSuppliers, selectedSupplier, setBottomActions, navigate]);

  const [analyticsStats, setAnalyticsStats] = useState<any>(null);

  useEffect(() => {
    const currentShopId = getShopId();
    if (!currentShopId) return;
    getData(ENDPOINTS.ANALYTICS_SUPPLIER_OVERALL, { shop_id: currentShopId })
      .then((res) => {
        const data = res?.data ?? res;
        if (data) {
          setAnalyticsStats({ overview: { supplier: data } });
        }
      })
      .catch(() => {});
  }, [getData, refreshKey]);

  useEffect(() => {
    const keys = new Set<string>();
    suppliers.forEach((s: any) => {
      if (!s) return;
      const standardKeys = ["email", "mobile_number", "gst_no", "current_outstanding"];
      standardKeys.forEach(k => keys.add(k));

      if (s.contact_person_infos?.name || s.contact_info?.name) keys.add("contact_person");
      if (s.contact_person_infos?.email || s.contact_info?.email) keys.add("contact_email");
      if (s.contact_person_infos?.mobile_number || s.contact_info?.mobile_number) keys.add("contact_mobile");

      if (s.location_infos) {
        if (s.location_infos.city || s.datas?.address?.city || s.additional_infos?.city) keys.add("city");
        if (s.location_infos.zipcode) keys.add("zipcode");
        if (s.location_infos.full_address) keys.add("address");
      } else if (s.datas?.address) {
        if (s.datas.address.city) keys.add("city");
        if (s.datas.address.zipcode) keys.add("zipcode");
        if (s.datas.address.full_address) keys.add("address");
      }

      if (s.additional_infos || s.datas) {
        const dataObj = s.additional_infos || s.datas || {};
        Object.keys(dataObj).forEach(k => {
          if (k !== "address" && k !== "internal_notes") keys.add(k);
        });
      }
    });
    const sortedKeys = Array.from(keys).sort();
    setAvailableKeys(sortedKeys);
  }, [suppliers]);

  const filteredSuppliers = useMemo(() => {
    let result = suppliers;



    if (debouncedSearch) {
      const lower = debouncedSearch.toLowerCase();
      result = result.filter((sup: any) => {
        const name = sup.name?.toLowerCase() || "";
        const id = sup.ui_id?.toLowerCase() || "";
        const email = (sup.contact_infos?.email || sup.email || "")?.toLowerCase() || "";
        const mobile = (sup.contact_infos?.mobile_number || sup.mobile_number || "")?.toLowerCase() || "";
        const contactName = (sup.contact_person_infos?.name || "")?.toLowerCase() || "";
        const gst = (sup.gst_no || "")?.toLowerCase() || "";

        return (
          name.includes(lower) ||
          id.includes(lower) ||
          email.includes(lower) ||
          mobile.includes(lower) ||
          contactName.includes(lower) ||
          gst.includes(lower)
        );
      });
    }

    if (filters.status !== "All") {
      result = result.filter((sup: any) => {
        const outstanding = getSupplierOutstanding(sup);
        if (filters.status === "Outstanding") return outstanding > 0;
        if (filters.status === "Cleared") return outstanding <= 0;
        return true;
      });
    }

    if (filters.type !== "All") {
      result = result.filter((sup: any) => {
        const type = sup.additional_infos?.type || sup.contact_infos?.type || sup.contact_person_infos?.type || sup.type || sup.datas?.type;
        return (type || "").toString().toLowerCase() === filters.type.toLowerCase();
      });
    }

    if (filters.city !== "All") {
      result = result.filter((sup: any) => {
        const city = sup.additional_infos?.city || sup.datas?.address?.city || sup.location_infos?.city;
        return city === filters.city;
      });
    }

    if (filters.state !== "All") {
      result = result.filter((sup: any) => {
        const state = sup.location_infos?.state || sup.datas?.address?.state;
        return state === filters.state;
      });
    }
    
    if (fromDate) {
      const from = new Date(fromDate).getTime();
      result = result.filter((sup: any) => {
        if (!sup.created_at) return true;
        return new Date(sup.created_at).getTime() >= from;
      });
    }
    
    if (toDate) {
      const to = new Date(toDate).getTime() + 86400000;
      result = result.filter((sup: any) => {
        if (!sup.created_at) return true;
        return new Date(sup.created_at).getTime() <= to;
      });
    }

    return result;
  }, [suppliers, debouncedSearch, filters, fromDate, toDate]);

  const toggleSelectAllSuppliers = useCallback(() => {
    const allSelected =
      filteredSuppliers.length > 0 &&
      filteredSuppliers.every((sup: any) => selectedSuppliers.has(sup.id));
    if (allSelected) {
      setSelectedSuppliers(new Set());
    } else {
      setSelectedSuppliers(new Set(filteredSuppliers.map((sup: any) => sup.id)));
    }
  }, [filteredSuppliers, selectedSuppliers]);

  const handleDelete = async () => {
    if (!supplierToDelete) return;
    try {
      const currentShopId = getShopId();
      if (!currentShopId) {
        showToast("Shop ID not found", "error");
        return;
      }
      await supplierApi.deleteSupplier(currentShopId, supplierToDelete.id);
      showToast("Supplier deleted successfully", "success");
      setSelectedSuppliers(prev => {
        const next = new Set(prev);
        next.delete(supplierToDelete.id);
        return next;
      });
      setRefreshKey(prev => prev + 1);
      setSelectedSupplier(null);
    } catch (e: any) {
      showToast(e?.message || "Failed to delete supplier", "error");
    } finally {
      setIsDeleteDialogOpen(false);
      setSupplierToDelete(null);
    }
  };

  if (loading && suppliers.length === 0 && !searchTerm && !debouncedSearch) {
    return (
      <div className="flex-1 p-6">
        <SkeletonLoader variant="list" rows={8} showStats={true} />
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 font-sans w-full overflow-hidden relative">

      {/* Stats Section */}
      {!isCleanMode && (
        <div className="flex gap-3 overflow-x-auto pb-1 scrollbar-none">
          <StatCard
            icon={Building2}
            label="All Suppliers"
            value={(analyticsStats?.overview?.supplier?.total_suppliers ?? suppliers.length).toString()}
            iconBg="bg-blue-50 text-blue-600"
            onClick={() => setFilters(prev => ({ ...prev, status: "All" }))}
            className={filters.status === "All" ? "ring-2 ring-blue-400 border-transparent shadow-sm" : ""}
          />
          <StatCard
            icon={Phone}
            label="Outstanding Due"
            value={String(analyticsStats?.overview?.supplier?.total_outstanding_suppliers ?? analyticsStats?.overview?.supplier?.outstanding_count ?? suppliers.filter((s: any) => getSupplierOutstanding(s) > 0).length)}
            iconBg="bg-rose-50 text-rose-600"
            onClick={() => setFilters(prev => ({ ...prev, status: prev.status === "Outstanding" ? "All" : "Outstanding" }))}
            className={filters.status === "Outstanding" ? "ring-2 ring-rose-400 border-transparent shadow-sm" : ""}
          />
        </div>
      )}

      {/* Toolbar */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-2.5 px-3 sm:px-3.5 flex flex-wrap items-center gap-2 shadow-xs mt-2">
        <SearchBar
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          onClear={() => setSearchTerm("")}
          placeholder="Search supplier…"
          size="sm"
          className="w-full sm:w-72 md:w-80 shrink-0"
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

        <ColumnPicker
          availableKeys={availableKeys}
          selectedKeys={selectedKeys}
          onApply={setSelectedKeys}
          storageKey="supplier_table_columns"
          labelMap={COLUMN_LABELS}
          className="h-8 px-3 rounded-md border border-slate-200 text-slate-650 bg-white hover:bg-slate-50 active:scale-95 transition-all text-xs font-semibold shadow-sm shrink-0 flex items-center justify-center gap-1.5"
        />

        {(!loading || suppliers.length > 0) && (
          <div className="ml-auto shrink-0">
            <PaginationCountPill
              loadedCount={suppliers.length}
              totalCount={Math.max(suppliers.length, totalCount || suppliers.length)}
              filteredCount={filteredSuppliers.length}
              isFilteredNarrowed={filteredSuppliers.length !== suppliers.length}
              itemLabel="suppliers"
              icon={<Building2 size={13} className="text-slate-500 shrink-0" />}
            />
          </div>
        )}
      </div>

      {/* Filter Sidebar */}
      <RightSidebarFilter
        isOpen={isFilterOpen}
        onClose={() => setIsFilterOpen(false)}
        onApply={() => setIsFilterOpen(false)}
        onClear={resetFilters}
        title="Supplier Filters"
      >
        <div className="space-y-4">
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
                  className="w-full h-9 px-3 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-750 focus:outline-none focus:border-slate-300 focus:bg-white transition-colors"
                />
              </div>
            </div>
          </div>

          {/* Supplier Status */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Status</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: "All", value: "All" },
                { label: "Active", value: "Active" },
                { label: "Inactive", value: "Inactive" }
              ].map(opt => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setFilters(prev => ({ ...prev, status: opt.value }))}
                  className={`h-9 px-2 rounded-md text-xs font-semibold border transition-all ${filters.status === opt.value ? "border-blue-600 bg-blue-50 text-blue-700 font-bold" : "border-slate-200 text-slate-600 bg-slate-50 hover:bg-slate-100"}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Supplier Type */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Supplier Type</label>
            <ReusableSelect
              value={filters.type}
              onValueChange={val => setFilters(prev => ({ ...prev, type: val }))}
              options={[
                { label: "All Types", value: "All" },
                ...availableTypes.map(t => ({ label: t, value: t }))
              ]}
              placeholder="All Types"
              className="h-9 py-2 px-3 text-xs bg-slate-50 border-slate-200 rounded-lg font-semibold text-slate-750 hover:bg-white focus:bg-white shadow-none transition-colors"
            />
          </div>

          {/* City */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">City</label>
            <ReusableSelect
              value={filters.city}
              onValueChange={val => setFilters(prev => ({ ...prev, city: val }))}
              options={[
                { label: "All Cities", value: "All" },
                ...availableCities.map(c => ({ label: c, value: c }))
              ]}
              placeholder="All Cities"
              className="h-9 py-2 px-3 text-xs bg-slate-50 border-slate-200 rounded-lg font-semibold text-slate-750 hover:bg-white focus:bg-white shadow-none transition-colors"
            />
          </div>

          {/* State */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">State</label>
            <ReusableSelect
              value={filters.state}
              onValueChange={val => setFilters(prev => ({ ...prev, state: val }))}
              options={[
                { label: "All States", value: "All" },
                ...availableStates.map(s => ({ label: s, value: s }))
              ]}
              placeholder="All States"
              className="h-9 py-2 px-3 text-xs bg-slate-50 border-slate-200 rounded-lg font-semibold text-slate-750 hover:bg-white focus:bg-white shadow-none transition-colors"
            />
          </div>
        </div>
      </RightSidebarFilter>

      {/* Table Section */}
      <div className="bg-white rounded-lg shadow-sm border border-slate-100 min-w-0 overflow-hidden flex flex-col flex-1 min-h-0 mt-2">
        {/* Mobile Card View */}
        <div className="md:hidden flex-1 overflow-y-auto p-2.5 space-y-2.5">
          {filteredSuppliers.length === 0 ? (
            <div className="py-16 text-center text-slate-400 font-medium italic text-sm">No suppliers matching your filters.</div>
          ) : (
            filteredSuppliers.map((sup: any) => {
              if (!sup) return null;
              const isSelected = selectedSupplier?.id === sup.id;
              const isChecked = selectedSuppliers.has(sup.id);
              const outstanding = getSupplierOutstanding(sup);
              const phone = sup.contact_infos?.mobile_number || sup.mobile_number || sup.contact_person_infos?.mobile_number;
              const email = sup.contact_infos?.email || sup.email || sup.contact_person_infos?.email;
              const city = sup.location_infos?.city || sup.datas?.address?.city || sup.additional_infos?.city;
              const gst = sup.gst_no;

              return (
                <div
                  key={`mob-sup-${sup.id}`}
                  onClick={() => navigate(`/supplier/${sup.id}`)}
                  className={`rounded-xl border p-3 transition-all active:scale-[0.99] cursor-pointer ${
                    isChecked || isSelected ? "border-blue-400 bg-blue-50/30" : "border-slate-200 bg-white shadow-xs"
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleSelectSupplier(sup.id)}
                      onClick={(e) => e.stopPropagation()}
                      className="mt-1 rounded border-slate-300 text-blue-600 focus:ring-blue-500/20 w-4 h-4 shrink-0"
                    />
                    <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-100 flex items-center justify-center font-bold text-sm shrink-0">
                      {String(sup.name || "S").charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[13px] font-bold text-slate-900 truncate">{sup.name || "Unnamed Supplier"}</p>
                          <p className="text-[10px] font-mono text-slate-400">{sup.ui_id || sup.id?.slice(0, 8)}{city ? ` · ${city}` : ""}</p>
                        </div>
                        <span className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          outstanding > 0 ? "bg-rose-50 text-rose-700 border-rose-200" : "bg-emerald-50 text-emerald-700 border-emerald-200"
                        }`}>
                          {outstanding > 0 ? `Due ₹${outstanding.toLocaleString("en-IN")}` : "Cleared"}
                        </span>
                      </div>
                      {(phone || email || gst) && (
                        <div className="mt-1 text-[11px] text-slate-500 space-y-0.5">
                          {phone && <p className="font-medium text-slate-600">{phone}</p>}
                          {email && <p className="truncate text-slate-400">{email}</p>}
                          {gst && <p className="text-[10px] font-mono text-slate-500">GST: {gst}</p>}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => navigate(`/supplier/${sup.id}`)}
                      className="h-8 px-2.5 rounded-lg bg-emerald-50 text-emerald-700 text-[11px] font-semibold flex items-center gap-1"
                    >
                      <Eye size={13} /> View
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/supplier/${sup.id}/edit`)}
                      className="h-8 px-2.5 rounded-lg bg-amber-50 text-amber-700 text-[11px] font-semibold flex items-center gap-1"
                    >
                      <Pencil size={12} /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => { setSupplierToDelete(sup); setIsDeleteDialogOpen(true); }}
                      className="h-8 w-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center"
                      title="Delete Supplier"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
          {loadingMore && <div className="py-4 text-center text-xs text-slate-500">Loading more...</div>}
          <div ref={isMobile ? lastElementRef : null} className="h-4 w-full" />
        </div>

        <div className="hidden md:block overflow-x-auto overflow-y-auto flex-1 pf-scroll">
          <table className="w-full text-left border-collapse relative">
            <thead className="sticky top-0 z-20 bg-white shadow-[0_1px_0_0_#e2e8f0]">
              <tr>
                <th className="px-4 py-4 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={filteredSuppliers.length > 0 && filteredSuppliers.every((sup: any) => selectedSuppliers.has(sup.id))}
                    onChange={toggleSelectAllSuppliers}
                    className="rounded border-slate-350 text-blue-600 focus:ring-blue-500/20 cursor-pointer"
                  />
                </th>
                <th className="px-6 py-4 text-[10px] font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap">ID</th>
                <th className="px-6 py-4 text-[10px] font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap min-w-[200px]">Supplier Details</th>
                {selectedKeys.map(key => (
                  <th key={key} className="px-6 py-4 text-[10px] font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                    {COLUMN_LABELS[key] ?? key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())}
                  </th>
                ))}
                <th className="px-6 py-4 text-right text-[10px] font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap w-24 sticky right-0 bg-white shadow-[-8px_0_12px_-4px_rgba(0,0,0,0.08)]">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {filteredSuppliers.length === 0 ? (
                <tr>
                  <td colSpan={selectedKeys.length + 4} className="py-20 text-center text-slate-400 font-medium italic">No suppliers matching your filters.</td>
                </tr>
              ) : (
                filteredSuppliers.map((sup: any) => {
                  if (!sup) return null;
                  const isSelected = selectedSupplier?.id === sup.id;
                  return (
                    <SupplierRow
                      key={sup.id}
                      sup={sup}
                      isSelected={isSelected}
                      isChecked={selectedSuppliers.has(sup.id)}
                      onToggleCheck={toggleSelectSupplier}
                      onSelect={(s: any) => setSelectedSupplier(prev => prev?.id === s.id ? null : s)}
                      onEdit={(id: string) => navigate(`/supplier/${id}/edit`)}
                      onView={(id: string) => navigate(`/supplier/${id}`)}
                      onDelete={(s: any) => { setSupplierToDelete(s); setIsDeleteDialogOpen(true); }}
                      selectedKeys={selectedKeys}
                    />
                  );
                })
              )}
            </tbody>
          </table>
          <div ref={!isMobile ? lastElementRef : null} className="h-4 w-full" />
          {loadingMore && <div className="py-4 text-center text-xs text-slate-500">Loading more...</div>}
        </div>

        {/* Footer */}
        {!loading && suppliers.length > 0 && (
          <PaginationFooter
            loadedCount={suppliers.length}
            totalCount={Math.max(suppliers.length, totalCount || suppliers.length)}
            filteredCount={filteredSuppliers.length}
            isFilteredNarrowed={filteredSuppliers.length !== suppliers.length}
            itemLabel="suppliers"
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
        title="Remove Supplier"
        description={`Are you sure you want to remove ${supplierToDelete?.name || 'this supplier'}? This action cannot be undone.`}
        confirmText="Remove Partner"
        type="danger"
      />

      <ConfirmDialog
        isOpen={isBulkDeleteDialogOpen}
        onClose={() => setIsBulkDeleteDialogOpen(false)}
        onConfirm={handleBulkDeleteConfirm}
        title="Delete Selected Suppliers"
        description={`Are you sure you want to delete all ${selectedSuppliers.size} selected suppliers? This action cannot be undone.`}
        confirmText={`Delete ${selectedSuppliers.size} Suppliers`}
        type="danger"
      />

      {/* ── Excel Import Modal ── */}
      <ExcelImportModal
        open={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        onSuccess={() => { setIsImportOpen(false); setRefreshKey(prev => prev + 1); }}
        entityType="supplier"
      />
    </div>
  );
};

export default Supplier;
