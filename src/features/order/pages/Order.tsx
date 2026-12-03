import { useState, useEffect, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  LayoutGrid, List, X, Inbox, RotateCcw, RefreshCw, Trash2, ShoppingBag
} from "lucide-react";
import { useInfiniteScroll } from "@/hooks/useInfiniteScroll";
import { PaginationFooter, PaginationCountPill } from "@/components/common/PaginationFooter";
import { useHeader } from "@/context/HeaderContext";
import OrdersHeader from "../components/OrdersHeader";
import OrdersCard from "../components/OrdersCard";
import Drawer from "@/components/common/Drawer";
import OrderDetailView, { type OrderDetailType } from "../components/OrdersDetailView";
import { DateFilter } from "../components/DateFilter";
import SkeletonLoader from "@/components/common/SkeletonLoader";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { useApi } from "@/context/ApiContext";
import { ENDPOINTS, getShopId, SHOP_ID } from "@/services/endpoints";
import { orderApi } from "@/services/api/order";
import { inventoryApi } from "@/services/api/inventory";
import { customerApi } from "@/services/api/customer";
import type { OrderRecord } from "@/types/api";
import { useToast } from "@/context/ToastContext";
import { VerifyDeliveryModal } from "../components/VerifyDeliveryModal";
import { ReturnRequestCard } from "../components/ReturnRequestCard";
import { CreateReturnRequestModal } from "../components/CreateReturnRequestModal";
import {
  AcceptOrderSerialModal,
  type SerialAssignmentItemInput,
  type SerialAssignmentPayloadItem,
} from "../components/AcceptOrderSerialModal";
import type { ReturnRequestRecord } from "../types";
import { toCardShape, parseOrderForDetail, isReturnDisallowedStatus } from "../utils/orderDetailParser";
import { buildSerialAssignmentItems } from "../utils/orderSerialHelper";

const Order = () => {
  const navigate = useNavigate();
  const { setActions, setBottomActions } = useHeader();
  const { showToast } = useToast();
  const { loading, error, clearError, postData, getLastError } = useApi();
  const rawId = getShopId() || localStorage.getItem("shop_id") || SHOP_ID || "";
  const currentShopId = rawId && rawId !== "string" ? rawId : "";
  const [customerMap, setCustomerMap] = useState<Record<string, { name: string, phone: string }>>({});

  const [status, setStatus] = useState("ALL");
  const [isOpen, setIsOpen] = useState(false);
  const [open, setOpen] = useState(false);
  const [dateRange, setDateRange] = useState<{ startDate: Date | null; endDate: Date | null } | null>(null);
  const [viewMode, setViewMode] = useState<"grid" | "list">("list");
  const [selectedOrder, setSelectedOrder] = useState<OrderDetailType | null>(null);
  const [selectedOrders, setSelectedOrders] = useState<Set<string>>(new Set());
  const [showBulkDeleteDialog, setShowBulkDeleteDialog] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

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

  // Return Requests state
  const [returnRequests, setReturnRequests] = useState<ReturnRequestRecord[]>([]);
  const [returnRequestsLoading, setReturnRequestsLoading] = useState(false);
  const [requestReturnModalOrder, setRequestReturnModalOrder] = useState<any | null>(null);

  // Serial Assignment on Accept state
  const [statusError, setStatusError] = useState<string | null>(null);
  const [acceptSubmitting, setAcceptSubmitting] = useState(false);
  const [acceptError, setAcceptError] = useState<string | null>(null);
  const [acceptModalData, setAcceptModalData] = useState<{
    originalOrder: any;
    targetShopId: string;
    orderLabel: string;
    customerName?: string;
    items: SerialAssignmentItemInput[];
  } | null>(null);

  const [statusCounts, setStatusCounts] = useState<{
    ALL: number;
    PENDING: number;
    ACCEPTED: number;
    OUT_FOR_DELIVERY: number;
    DELIVERED: number;
    CANCELED: number;
    RETURN_REQUESTS?: number;
  }>({
    ALL: 0,
    PENDING: 0,
    ACCEPTED: 0,
    OUT_FOR_DELIVERY: 0,
    DELIVERED: 0,
    CANCELED: 0,
    RETURN_REQUESTS: 0,
  });

  // Verify delivery state
  const [verifyingOrder, setVerifyingOrder] = useState<{ id: string; shopId?: string; billNo: string; customerName: string } | null>(null);

  useEffect(() => {
    if (!currentShopId || currentShopId === "string") return;
    customerApi.getCustomersByShopId(currentShopId, { limit: "100", offset: "1" })
      .then((res: any) => {
        if (res?.data) {
          const m: Record<string, { name: string, phone: string }> = {};
          const custList = Array.isArray(res.data) ? res.data : (res.data.datas ?? []);
          custList.forEach((c: any) => {
            m[c.id] = {
              name: c.name || "Unknown",
              phone: c.contact_infos?.mobile_number || c.mobile_number || "—"
            };
          });
          setCustomerMap(m);
        }
      })
      .catch(console.error);
  }, [currentShopId]);

  // Fetch overall counts across all statuses (independent of active status tab filter)
  useEffect(() => {
    if (!currentShopId || currentShopId === "string") return;
    const countParams: any = {
      limit: "100",
      offset: "1",
      origin: "ONLINE",
      online_only: true,
      exclude_offline: true,
    };
    if (dateRange?.startDate) {
      countParams.from_date = dateRange.startDate.toISOString().split("T")[0];
    }
    if (dateRange?.endDate) {
      countParams.to_date = dateRange.endDate.toISOString().split("T")[0];
    }

    orderApi.getOrdersByShop(currentShopId, countParams).then((res: any) => {
      if (res?.data) {
        let list: OrderRecord[] = [];
        if (Array.isArray(res.data)) {
          list = res.data;
        } else if (Array.isArray(res.data.datas)) {
          list = res.data.datas;
        } else if (Array.isArray(res.data.orders)) {
          list = res.data.orders;
        } else if (typeof res.data === "object") {
          list = [res.data];
        }

        const online = list.filter((o) => {
          const origin = (o.origin || "").toUpperCase();
          return origin === "ONLINE" || Boolean((o as any).online_details) || Boolean((o as any).delivery_code) || Boolean((o as any).user_id) || !o.origin;
        });

        const isCanceled = (s: string) => s === "CANCELED" || s === "CANCELLED";

        setStatusCounts(prev => ({
          ALL: online.length,
          PENDING: online.filter((o) => (o.status || "").toUpperCase() === "PENDING").length,
          ACCEPTED: online.filter((o) => (o.status || "").toUpperCase() === "ACCEPTED").length,
          OUT_FOR_DELIVERY: online.filter((o) => (o.status || "").toUpperCase() === "OUT_FOR_DELIVERY").length,
          DELIVERED: online.filter((o) => (o.status || "").toUpperCase() === "DELIVERED").length,
          CANCELED: online.filter((o) => isCanceled((o.status || "").toUpperCase())).length,
          RETURN_REQUESTS: prev.RETURN_REQUESTS ?? 0,
        }));
      }
    }).catch(console.error);
  }, [refreshKey, dateRange, currentShopId]);

  // Fetch return requests
  useEffect(() => {
    if (!currentShopId || currentShopId === "string") return;
    setReturnRequestsLoading(true);
    orderApi.getReturnRequests(currentShopId, { status: "ALL" })
      .then((res: any) => {
        const list = Array.isArray(res?.data) ? res.data : (Array.isArray(res?.data?.datas) ? res.data.datas : []);
        setReturnRequests(list);
        const pendingCount = list.filter((r: any) => (r.status || "").toUpperCase() === "PENDING").length;
        setStatusCounts(prev => ({
          ...prev,
          RETURN_REQUESTS: pendingCount
        }));
      })
      .catch((err) => {
        console.error("Failed to fetch return requests", err);
      })
      .finally(() => {
        setReturnRequestsLoading(false);
      });
  }, [refreshKey, currentShopId]);

  const handleReturnRequestStatusChange = async (requestId: string, newStatus: "ACCEPTED" | "REJECTED", notes?: string) => {
    try {
      await orderApi.updateReturnRequestStatus(requestId, { status: newStatus, admin_notes: notes });
      setReturnRequests(prev => prev.map(r => r.id === requestId ? { ...r, status: newStatus, admin_notes: notes } : r));
      setRefreshKey(k => k + 1);
      if (newStatus === "ACCEPTED") {
        showToast(
          "Return request accepted! Please go to Sales to execute the return for this product.",
          "warning"
        );
      }
    } catch (e) {
      console.error("Failed to update return request status", e);
    }
  };

  const handleOpenDetailsById = async (orderId: string) => {
    try {
      const res = await orderApi.getOrderById(currentShopId, orderId);
      if (res?.data) {
        const fullOrder = Array.isArray(res.data) 
            ? res.data[0] 
            : (Array.isArray(res.data.datas) ? res.data.datas[0] : res.data);

        setSelectedOrder(parseOrderForDetail(fullOrder, fullOrder, customerMap));
        setIsOpen(true);
        return;
      }
    } catch (e) {
      console.error("Failed to open order details for id", orderId, e);
    }
  };

  // Fetch orders according to the currently active status tab & filters with 100-per-page infinite scroll
  const fetchPage = useCallback(async (limit: number, offset: number, filters: any) => {
    if (!filters.shopId || filters.shopId === "string" || filters.status === "RETURN_REQUESTS") {
      return { items: [], hasMore: false, total: 0 };
    }
    const params: any = {
      limit: limit.toString(),
      offset: offset.toString(),
      origin: "ONLINE",
      online_only: true,
      exclude_offline: true,
      include_meta: true,
    };
    if (filters.status && filters.status !== "ALL") params.status = filters.status;
    if (filters.fromDate) params.from_date = filters.fromDate;
    if (filters.toDate) params.to_date = filters.toDate;

    const res: any = await orderApi.getOrdersByShop(filters.shopId, params);
    let orderList: OrderRecord[] = [];
    let total = 0;
    if (res?.data) {
      if (Array.isArray(res.data)) {
        orderList = res.data;
      } else if (Array.isArray(res.data.datas)) {
        orderList = res.data.datas;
      } else if (Array.isArray(res.data.orders)) {
        orderList = res.data.orders;
      } else if (typeof res.data === "object") {
        orderList = [res.data];
      }
      total = res.data.total_count ?? res.data.total ?? 0;
    }

    return {
      items: orderList,
      hasMore: total > 0 ? orderList.length === limit && (offset * limit) < total : orderList.length === limit,
      total,
    };
  }, []);

  const orderFilters = useMemo(() => ({
    shopId: currentShopId,
    status,
    fromDate: dateRange?.startDate ? dateRange.startDate.toISOString().split("T")[0] : "",
    toDate: dateRange?.endDate ? dateRange.endDate.toISOString().split("T")[0] : "",
    refreshKey,
  }), [currentShopId, status, dateRange, refreshKey]);

  const {
    items: orders,
    loading: ordersLoading,
    loadingMore,
    hasMore,
    loadMore,
    totalCount,
    lastElementRef,
  } = useInfiniteScroll<OrderRecord, typeof orderFilters>({
    fetchPage,
    filters: orderFilters,
    limit: 100,
  });

  const extractApiError = (err: any, fallback: string) => {
    const detail = err?.response?.data?.detail ?? err?.data?.detail ?? err?.detail;
    if (typeof detail === "string" && detail.trim()) return detail;
    if (detail && typeof detail === "object") {
      return detail.msg || detail.description || fallback;
    }
    return err?.message || fallback;
  };

  const executeStatusUpdate = async (
    targetShopId: string,
    originalOrder: OrderRecord,
    newStatus: string,
    serialAssignments?: SerialAssignmentPayloadItem[]
  ) => {
    const existingAdd = (originalOrder as any).additional_infos || {};
    const isCanceling = ["CANCELED", "CANCELLED"].includes(String(newStatus || "").toUpperCase());
    const mergedAddInfos = {
      ...existingAdd,
      ...(isCanceling
        ? {
            cancelled_by_source: "INVENTQ",
            cancelled_by: "InventQ",
            cancelled_by_label: "Cancelled manually by InventQ",
          }
        : {}),
    };
    const payload: Record<string, any> = {
      id: originalOrder.id,
      shop_id: targetShopId,
      session_id: (originalOrder as any).session_id || "",
      customer_id: (originalOrder as any).customer_id || "",
      status: newStatus,
      origin: (originalOrder as any).origin || "ONLINE",
      type: (originalOrder as any).type || "",
      calculation_infos: (originalOrder as any).calculation_infos || {},
      charges_infos: (originalOrder as any).charges_infos || {},
      payment_infos: Array.isArray((originalOrder as any).payment_infos) ? {} : ((originalOrder as any).payment_infos || {}),
      additional_infos: mergedAddInfos,
      ...(serialAssignments && serialAssignments.length > 0
        ? { serial_assignments: serialAssignments }
        : {}),
    };

    const res = await orderApi.updateOrderStatus(payload);
    if (res) {
      setRefreshKey((k) => k + 1);
      if (isOpen && selectedOrder?.id === originalOrder.id) {
        await handleOpenDetails(originalOrder);
      }
    }
  };

  const handleStatusChange = async (newStatus: string, originalOrder: OrderRecord) => {
    setStatusError(null);
    const targetShopId = (originalOrder as any).shop_id || currentShopId;
    const isAcceptingPending =
      String(newStatus || "").toUpperCase() === "ACCEPTED" &&
      String(originalOrder.status || "").toUpperCase() === "PENDING";

    if (isAcceptingPending) {
      try {
        let fullOrder: any = originalOrder;
        try {
          const orderRes = await orderApi.getOrderById(targetShopId, originalOrder.id);
          if (orderRes?.data) {
            fullOrder = Array.isArray(orderRes.data)
              ? orderRes.data[0]
              : Array.isArray(orderRes.data.datas)
                ? orderRes.data.datas[0]
                : orderRes.data;
          }
        } catch {
          fullOrder = originalOrder;
        }

        const rawItems: any[] = Array.isArray(fullOrder?.items) ? fullOrder.items : [];
        const productIds = Array.from(
          new Set(rawItems.map((i) => i?.product_id).filter(Boolean).map(String))
        );

        const productsById: Record<string, any> = {};
        if (productIds.length > 0) {
          const invRes = await inventoryApi.getInventoriesByIds(targetShopId, productIds, true);
          const invList = Array.isArray(invRes)
            ? invRes
            : Array.isArray(invRes?.data)
              ? invRes.data
              : Array.isArray(invRes?.datas)
                ? invRes.datas
                : [];
          for (const prod of invList) {
            if (prod?.id) productsById[String(prod.id)] = prod;
          }
        }

        const serialItems = buildSerialAssignmentItems(rawItems, productsById);
        if (serialItems.length > 0) {
          const custInfo = customerMap[(originalOrder as any).customer_id];
          const customerName =
            fullOrder?.online_details?.customer_name ||
            fullOrder?.customer_name ||
            custInfo?.name ||
            undefined;
          setAcceptError(null);
          setAcceptModalData({
            originalOrder: fullOrder,
            targetShopId,
            orderLabel: String(fullOrder?.ui_id || originalOrder.ui_id || originalOrder.id),
            customerName,
            items: serialItems,
          });
          return;
        }

        await executeStatusUpdate(targetShopId, fullOrder, newStatus);
        return;
      } catch (e: any) {
        console.error("Failed to accept order", e);
        setStatusError(extractApiError(e, "Failed to accept order. Please try again."));
        return;
      }
    }

    try {
      await executeStatusUpdate(targetShopId, originalOrder, newStatus);
    } catch (e: any) {
      console.error("Failed to update status", e);
      setStatusError(extractApiError(e, "Failed to update order status."));
    }
  };

  const handleConfirmSerialAccept = async (assignments: SerialAssignmentPayloadItem[]) => {
    if (!acceptModalData) return;
    setAcceptSubmitting(true);
    setAcceptError(null);
    try {
      await executeStatusUpdate(
        acceptModalData.targetShopId,
        acceptModalData.originalOrder,
        "ACCEPTED",
        assignments
      );
      setAcceptModalData(null);
    } catch (e: any) {
      console.error("Failed to accept order with serials", e);
      setAcceptError(extractApiError(e, "Failed to assign serial numbers and accept order."));
    } finally {
      setAcceptSubmitting(false);
    }
  };

  const handleOpenDetails = async (order: OrderRecord) => {
    try {
      const targetShopId = (order as any).shop_id || currentShopId;
      const res = await orderApi.getOrderById(targetShopId, order.id);
      if (res?.data) {
        const fullOrder = Array.isArray(res.data) 
            ? res.data[0] 
            : (Array.isArray(res.data.datas) ? res.data.datas[0] : res.data);

        setSelectedOrder(parseOrderForDetail(fullOrder, order, customerMap));
        setIsOpen(true);
        return;
      }
    } catch (e) {
      console.error("Failed to fetch full order details", e);
    }
    
    // Fallback if fetch fails
    setSelectedOrder(parseOrderForDetail(order, order, customerMap));
    setIsOpen(true);
  };

  const onlineOrders = orders.filter((o) => {
    const origin = (o.origin || "").toUpperCase();
    return origin === "ONLINE" || Boolean((o as any).online_details) || Boolean((o as any).delivery_code) || Boolean((o as any).user_id) || !o.origin;
  });
  const filteredOrders = onlineOrders;

  const toggleSelectOrder = useCallback((id: string) => {
    setSelectedOrders(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleSelectAllOrders = useCallback(() => {
    const allSelected = filteredOrders.length > 0 && filteredOrders.every(o => selectedOrders.has(o.id));
    if (allSelected) {
      setSelectedOrders(new Set());
    } else {
      setSelectedOrders(new Set(filteredOrders.map(o => o.id)));
    }
  }, [filteredOrders, selectedOrders]);

  useEffect(() => {
    if (status === "RETURN_REQUESTS" && selectedOrders.size > 0) {
      setSelectedOrders(new Set());
    }
  }, [status, selectedOrders.size]);

  const handleBulkDelete = useCallback(() => {
    if (selectedOrders.size === 0) return;
    setShowBulkDeleteDialog(true);
  }, [selectedOrders.size]);

  const performBulkDelete = useCallback(async () => {
    if (selectedOrders.size === 0) return;
    const ids = Array.from(selectedOrders);
    const targetShopId = getShopId() || currentShopId;
    setBulkDeleting(true);
    try {
      const res: any = await postData(`${ENDPOINTS.ORDERS}/${targetShopId}/bulk-delete`, { ids });
      if (!res) {
        showToast(getLastError() || "Failed to delete selected orders.", "error");
        return;
      }
      const resData = res?.data || res;
      const deletedCount = resData?.deleted_count ?? ids.length;
      const failedCount = resData?.failed_count ?? 0;
      const total = resData?.total ?? ids.length;

      if (failedCount === 0) {
        showToast(`Successfully deleted ${deletedCount} order${deletedCount === 1 ? "" : "s"}.`, "success");
      } else if (deletedCount > 0) {
        showToast(`Deleted ${deletedCount} of ${total} orders. ${failedCount} could not be deleted.`, "warning");
      } else {
        showToast(`Could not delete selected orders (${failedCount} failed).`, "error");
      }

      setShowBulkDeleteDialog(false);
      setSelectedOrders(new Set());
      window.dispatchEvent(new CustomEvent('clear-api-cache'));
      setRefreshKey(k => k + 1);
    } finally {
      setBulkDeleting(false);
    }
  }, [selectedOrders, currentShopId, postData, getLastError, showToast]);

  useEffect(() => {
    if (status !== "RETURN_REQUESTS" && selectedOrders.size >= 1) {
      setBottomActions(
        <div className="flex flex-wrap items-center justify-between gap-2 w-full animate-in fade-in slide-in-from-right-4 duration-300">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className="w-7 h-7 rounded-md bg-blue-500 text-white flex items-center justify-center text-[10px] font-black shrink-0">
              <ShoppingBag size={14} />
            </div>
            <div>
              <p className="text-[12px] font-bold text-slate-800 leading-tight">
                Selected {selectedOrders.size} Order{selectedOrders.size === 1 ? "" : "s"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedOrders(new Set())}
              className="h-8 px-3 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 font-semibold text-[11px] transition-colors"
            >
              Deselect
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
  }, [selectedOrders, status, setBottomActions, handleBulkDelete]);

  return (
    <div className="h-full overflow-y-auto bg-slate-50/60 font-sans pb-10">
      <div className="space-y-4">



        {(error || statusError) && (
          <div className="flex items-center justify-between gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">
            <span>{statusError || error}</span>
            <button
              onClick={() => {
                clearError();
                setStatusError(null);
              }}
              className="shrink-0 text-red-400 hover:text-red-600"
            >
              <X size={14} />
            </button>
          </div>
        )}

        <OrdersHeader
          status={status}
          setStatus={setStatus}
          setIsDateFilterOpen={setOpen}
          orderType=""
          setOrderType={() => { }}
          orderTypeOptions={[]}
          counts={statusCounts}
        />

        <div className="flex items-center justify-between pt-2 gap-3 flex-wrap">
          <div className="flex items-center gap-3 flex-wrap">
            {status !== "RETURN_REQUESTS" && filteredOrders.length > 0 && (
              <label className="inline-flex items-center gap-2 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer select-none shadow-2xs hover:bg-slate-50 transition-colors">
                <input
                  type="checkbox"
                  checked={filteredOrders.length > 0 && filteredOrders.every(o => selectedOrders.has(o.id))}
                  onChange={toggleSelectAllOrders}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500/20 cursor-pointer w-4 h-4"
                />
                <span>Select All</span>
              </label>
            )}
            {status !== "RETURN_REQUESTS" ? (
              <div className="flex items-center gap-2 flex-wrap">
                <PaginationCountPill
                  loadedCount={orders.length}
                  totalCount={Math.max(orders.length, totalCount || orders.length)}
                  filteredCount={filteredOrders.length}
                  isFilteredNarrowed={filteredOrders.length !== orders.length}
                  itemLabel="orders"
                  icon={<ShoppingBag size={13} className="text-slate-500 shrink-0" />}
                />
                {dateRange?.startDate && dateRange?.endDate && (
                  <span className="text-xs text-blue-600 font-normal">
                    (Filtered by Date)
                    <button
                      onClick={() => setDateRange(null)}
                      className="ml-1 text-slate-400 hover:text-red-500 font-bold underline"
                    >
                      Clear
                    </button>
                  </span>
                )}
              </div>
            ) : (
              <p className="text-sm text-slate-500 font-medium">
                Showing <span className="font-bold text-slate-800">{returnRequests.length}</span> return requests
              </p>
            )}
          </div>

          <div className="flex items-center bg-white border border-slate-200 rounded-lg p-1 shadow-sm">
            <button
              onClick={() => setViewMode("list")}
              className={`p-1.5 rounded-md transition-all ${viewMode === "list" ? "bg-blue-50 text-blue-600 shadow-sm" : "text-slate-400 hover:text-slate-600 hover:bg-slate-50"}`}
            >
              <List size={16} strokeWidth={2.5} />
            </button>
            <button
              onClick={() => setViewMode("grid")}
              className={`p-1.5 rounded-md transition-all ${viewMode === "grid" ? "bg-blue-50 text-blue-600 shadow-sm" : "text-slate-400 hover:text-slate-600 hover:bg-slate-50"}`}
            >
              <LayoutGrid size={16} strokeWidth={2.5} />
            </button>
          </div>
        </div>

        {status === "RETURN_REQUESTS" ? (
          <div>
            <div className="mb-4 p-3.5 bg-amber-50/80 border border-amber-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 text-xs font-bold text-amber-900">
                <RotateCcw size={16} className="text-amber-700 shrink-0" />
                <span>Customer Return Requests</span>
              </div>
              <button
                type="button"
                onClick={() => navigate("/orders/returns")}
                className="w-full sm:w-auto px-3 py-2 sm:py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold transition-all shadow-xs text-center"
              >
                Open Return Management Dashboard →
              </button>
            </div>
            {returnRequestsLoading ? (
              <div className="p-3">
                <SkeletonLoader variant="card" rows={4} />
              </div>
            ) : returnRequests.length > 0 ? (
              <div className={viewMode === "grid" ? "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4" : "flex flex-col gap-3"}>
                {returnRequests.map((req) => (
                  <ReturnRequestCard
                    key={req.id}
                    request={req}
                    onStatusChange={handleReturnRequestStatusChange}
                    onViewOrder={handleOpenDetailsById}
                    viewMode={viewMode}
                  />
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center bg-white rounded-lg border border-slate-200 shadow-sm py-20 gap-3">
                <div className="w-14 h-14 rounded-lg bg-slate-50 flex items-center justify-center text-slate-300">
                  <RotateCcw size={28} strokeWidth={2} />
                </div>
                <p className="text-sm font-bold text-slate-600">No return requests found</p>
              </div>
            )}
          </div>
        ) : (loading || ordersLoading) && orders.length === 0 ? (
          <div className="p-3">
            <SkeletonLoader variant="card" rows={6} />
          </div>
        ) : filteredOrders.length > 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            <div className="p-3">
              <div className={viewMode === "grid" ? "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4" : "flex flex-col gap-3"}>
                {filteredOrders.map((order) => {
                  const cardData = toCardShape(order, customerMap);
                  const allowReturn = !isReturnDisallowedStatus(cardData.status);
                  const isSelected = selectedOrders.has(order.id);
                  if (viewMode === "grid") {
                    return (
                      <div
                        key={order.id}
                        className={`flex flex-col rounded-lg transition-all ${isSelected ? "ring-2 ring-blue-500 bg-blue-50/20" : ""}`}
                      >
                        <div
                          onClick={(e) => { e.stopPropagation(); toggleSelectOrder(order.id); }}
                          className="flex items-center justify-between px-3.5 py-2 bg-slate-50/90 border border-b-0 border-slate-200 rounded-t-lg cursor-pointer select-none"
                        >
                          <label
                            className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleSelectOrder(order.id)}
                              onClick={(e) => e.stopPropagation()}
                              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500/20 cursor-pointer w-4 h-4"
                            />
                            <span>Select Order</span>
                          </label>
                          <span className="text-[11px] font-mono text-slate-400">{cardData.billNo}</span>
                        </div>
                        <OrdersCard
                          order={cardData}
                          setIsOpen={() => handleOpenDetails(order)}
                          viewMode={viewMode}
                          onStatusChange={(newStatus) => handleStatusChange(newStatus, order)}
                          onRequestReturn={allowReturn ? () => setRequestReturnModalOrder(order) : undefined}
                          onVerifyDelivery={() => setVerifyingOrder({ id: order.id, shopId: (order as any).shop_id || currentShopId, billNo: cardData.billNo, customerName: cardData.customerName })}
                        />
                      </div>
                    );
                  }
                  return (
                    <div
                      key={order.id}
                      className={`flex items-center gap-2.5 rounded-lg transition-all ${isSelected ? "ring-2 ring-blue-500 bg-blue-50/20 p-1 -m-1" : ""}`}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectOrder(order.id)}
                        onClick={(e) => e.stopPropagation()}
                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-500/20 cursor-pointer w-4 h-4 shrink-0 ml-1"
                      />
                      <div className="flex-1 min-w-0">
                        <OrdersCard
                          order={cardData}
                          setIsOpen={() => handleOpenDetails(order)}
                          viewMode={viewMode}
                          onStatusChange={(newStatus) => handleStatusChange(newStatus, order)}
                          onRequestReturn={allowReturn ? () => setRequestReturnModalOrder(order) : undefined}
                          onVerifyDelivery={() => setVerifyingOrder({ id: order.id, shopId: (order as any).shop_id || currentShopId, billNo: cardData.billNo, customerName: cardData.customerName })}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div ref={lastElementRef} className="h-4 w-full" />
            </div>
            <PaginationFooter
              loadedCount={orders.length}
              totalCount={Math.max(orders.length, totalCount || orders.length)}
              filteredCount={filteredOrders.length}
              isFilteredNarrowed={filteredOrders.length !== orders.length}
              itemLabel="orders"
              hasMore={hasMore}
              loadingMore={loadingMore}
              onLoadMore={loadMore}
            />
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center bg-white rounded-lg border border-slate-200 shadow-sm py-20 gap-3">
            <div className="w-14 h-14 rounded-lg bg-slate-50 flex items-center justify-center text-slate-300">
              <Inbox size={28} strokeWidth={2} />
            </div>
            <p className="text-sm font-bold text-slate-600">No orders found</p>
          </div>
        )}
      </div>

      <Drawer isOpen={isOpen} onClose={() => setIsOpen(false)} title="Order Details">
        {selectedOrder && (
          <OrderDetailView
            order={selectedOrder}
            onRequestReturn={
              !isReturnDisallowedStatus(selectedOrder.status)
                ? () => {
                    const orig = orders.find(o => o.id === selectedOrder.id) || selectedOrder;
                    setRequestReturnModalOrder(orig);
                  }
                : undefined
            }
            onUpdateReturnStatus={handleReturnRequestStatusChange}
          />
        )}
      </Drawer>

      <DateFilter
        isOpen={open}
        onClose={() => setOpen(false)}
        onApply={(range) => {
          setDateRange(range);
          setOpen(false);
        }}
      />

      {/* Verify Delivery Modal */}
      <VerifyDeliveryModal
        isOpen={!!verifyingOrder}
        onClose={() => setVerifyingOrder(null)}
        orderId={verifyingOrder?.id || ""}
        shopId={verifyingOrder?.shopId || currentShopId}
        billNo={verifyingOrder?.billNo || ""}
        customerName={verifyingOrder?.customerName || ""}
        onVerified={() => {
          setVerifyingOrder(null);
          setRefreshKey(k => k + 1);
        }}
      />

      {/* Create Return Request Modal */}
      <CreateReturnRequestModal
        isOpen={!!requestReturnModalOrder}
        onClose={() => setRequestReturnModalOrder(null)}
        order={requestReturnModalOrder}
        shopId={currentShopId}
        onSubmitted={() => {
          setRefreshKey(k => k + 1);
        }}
      />

      {/* Serial Number Assignment Modal on Accept */}
      <AcceptOrderSerialModal
        isOpen={!!acceptModalData}
        onClose={() => {
          if (!acceptSubmitting) {
            setAcceptModalData(null);
            setAcceptError(null);
          }
        }}
        orderLabel={acceptModalData?.orderLabel || ""}
        customerName={acceptModalData?.customerName}
        items={acceptModalData?.items || []}
        submitting={acceptSubmitting}
        errorMsg={acceptError}
        onConfirm={handleConfirmSerialAccept}
      />

      <ConfirmDialog
        isOpen={showBulkDeleteDialog}
        onClose={() => !bulkDeleting && setShowBulkDeleteDialog(false)}
        onConfirm={performBulkDelete}
        title="Delete Selected Orders"
        description={`Are you sure you want to delete ${selectedOrders.size} selected order${selectedOrders.size === 1 ? "" : "s"}? This action cannot be undone.`}
        confirmText={`Delete ${selectedOrders.size} Order${selectedOrders.size === 1 ? "" : "s"}`}
        loading={bulkDeleting}
        type="danger"
      />
    </div>
  );
};

export default Order;
