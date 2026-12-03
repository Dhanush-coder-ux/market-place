/**
 * inventory.ts
 *
 * Frontend API service layer for Hyperlocal-Inventory-Service
 * Backend: port 8000 via gateway, root_path="/inventories"
 * Gateway prefix: /inventories (maps → http://127.0.0.1:8000)
 * Custom fields: /inventory-fields (gateway rewrites → /custom-fields on port 8000)
 *
 * ── Product + Inventory CRUD ─────────────────────────────────────────────────
 *   POST   /inventories              — Create product+inventory
 *   PUT    /inventories              — Update product+inventory
 *   DELETE /inventories/{shop_id}/{id} — Delete product+inventory
 *   GET    /inventories              — Get all (admin)
 *   GET    /inventories/by/shop/{shop_id} — Get by shop
 *   GET    /inventories/by/id/{shop_id}/{id} — Get by id
 *
 * ── Stock Reservations ───────────────────────────────────────────────────────
 *   POST   /inventories/reservations/reserve       — Reserve stock
 *   POST   /inventories/reservations/release       — Release all
 *   POST   /inventories/reservations/release-item  — Release one item
 *   POST   /inventories/reservations/commit        — Commit
 *
 * ── Custom Fields (via gateway rewrite) ──────────────────────────────────────
 *   POST   /inventory-fields              → /custom-fields       — Create field def
 *   PUT    /inventory-fields              → /custom-fields       — Update field def
 *   GET    /inventory-fields/{shop_id}   → /custom-fields/...   — All field defs
 *   GET    /inventory-fields/{shop_id}/{field_id}               — One field def
 *   DELETE /inventory-fields/{shop_id}/{field_id}               — Delete field def
 *   POST   /inventory-fields/values      → /custom-fields/values — Upsert value
 *   POST   /inventory-fields/values/bulk → /custom-fields/values/bulk — Bulk upsert
 *   GET    /inventory-fields/values/{shop_id}/{product_id}      — Get by product
 */

import { apiClient } from './apiClient';
import { validateMandatory } from './validation';
import { SCHEMAS } from './schemas';
import { ENDPOINTS, SHOP_ID, getShopId } from '../endpoints';
import type {
  CreateInventoryPayload,
  UpdateInventoryPayload,
  ReserveStockPayload,
  ReleaseReservationsPayload,
  ReleaseReservationItemPayload,
  CommitReservationsPayload,
  InventoryCustomFieldDefinition,
  InventoryCustomFieldValue,
} from '../../features/inventory/types';

export interface ProductExportPayload {
  shop_id: string;
  from_record?: number;
  to_record?: number;
  format?: "csv" | "xlsx";
  query?: string;
  from_date?: string;
  to_date?: string;
  category_id?: string;
  unit_id?: string;
  stock_status?: string;
  is_active?: boolean;
  have_tracking?: boolean;
  user_id?: string;
  product_ids?: string[];
}

const INV = ENDPOINTS.INVENTORIES;       // "/inventories"
const CF = ENDPOINTS.INVENTORY_CUSTOM_FIELDS; // "/inventory-fields"

// ─── Custom Field Interface Re-exports (for convenience) ─────────────────────

export type { InventoryCustomFieldDefinition, InventoryCustomFieldValue };

// ─── Product + Inventory CRUD ─────────────────────────────────────────────────

export const inventoryApi = {

  /**
   * Create a new product with inventory.
   * Backend: POST /inventories
   * Payload: CreateProdInvSchema — requires shop_id, category_id, unit_id,
   *          name, description, type_infos, have_tracking.
   *          Optional: barcode, buy_price, sell_price, gst, reorder_point,
   *                    storage_location, variant_infos, custom_fields.
   */
  createInventory: async (data: CreateInventoryPayload) => {
    validateMandatory(data as any, SCHEMAS.inventory_create);
    console.log('Create Inventory Payload:', data);
    return await apiClient.post(INV, data);
  },

  /**
   * Update an existing product+inventory.
   * Backend: PUT /inventories
   * Payload: UpdateProdInvSchema — requires id + shop_id; all others optional.
   */
  updateInventory: async (data: UpdateInventoryPayload) => {
    validateMandatory(data as any, SCHEMAS.inventory_update);
    console.log('Update Inventory Payload:', data);
    return await apiClient.put(INV, data);
  },

  /**
   * Delete a product+inventory.
   * Backend: DELETE /inventories/{shop_id}/{id}
   */
  deleteInventory: async (shopId: string, id: string) => {
    console.log('Delete Inventory:', shopId, id);
    return await apiClient.delete(`${INV}/${shopId}/${id}`);
  },

  // ── Read / Search ─────────────────────────────────────────────────────────

  /**
   * Get all inventories (admin, not shop-scoped).
   * Backend: GET /inventories
   * Params: query, limit, offset, active, include_serialno
   */
  getAllInventories: async (params?: {
    query?: string;
    limit?: string;
    offset?: string;
    active?: string;
    include_serialno?: string;
  }) => {
    return await apiClient.get(INV, params);
  },

  /**
   * Get all product names for a shop to check for duplicates.
   * Backend: GET /inventories/names/{shop_id}
   */
  getProductNames: async (shopId: string) => {
    const resolvedShopId = shopId || getShopId() || (typeof window !== "undefined" ? localStorage.getItem("shop_id") : "") || SHOP_ID;
    return await apiClient.get(`${INV}/names/${resolvedShopId}`);
  },

  /**
   * Check if a product name is allowed or duplicate/similar in a shop.
   * Backend: POST /inventories/check-name
   */
  checkProductName: async (shopId: string, name: string) => {
    const resolvedShopId = shopId || getShopId() || (typeof window !== "undefined" ? localStorage.getItem("shop_id") : "") || SHOP_ID;
    return await apiClient.post(`${INV}/check-name`, { shop_id: resolvedShopId, name });
  },

  /**
   * Get inventories for a specific shop — main list endpoint.
   * Backend: GET /inventories/by/shop/{shop_id}
   * Params: query, limit, offset, active, include_serialno, include_meta, exclude_non_tracking
   */
  getInventoriesByShop: async (shopId: string, params?: {
    query?: string;
    q?: string;
    limit?: string;
    offset?: string;
    active?: string;
    include_serialno?: string;
    include_meta?: string;
    exclude_non_tracking?: string;
    from_date?: string;
    to_date?: string;
    stock_status?: string;
    exclude_outofstock?: string;
    exclude_lowstock?: string;
    exclude_stock?: string;
  }) => {
    const resolvedShopId = shopId || getShopId() || (typeof window !== "undefined" ? localStorage.getItem("shop_id") : "") || SHOP_ID;
    return await apiClient.get(`${INV}/by/shop/${resolvedShopId}`, params);
  },

  /**
   * Get a single product+inventory by id.
   * Backend: GET /inventories/by/id/{shop_id}/{id}
   * Params: include_serialno, active
   */
  getInventoryById: async (shopId: string, id: string, params?: {
    include_serialno?: string;
    active?: string;
  }) => {
    const resolvedShopId = shopId || getShopId() || (typeof window !== "undefined" ? localStorage.getItem("shop_id") : "") || SHOP_ID;
    return await apiClient.get(`${INV}/by/id/${resolvedShopId}/${id}`, params);
  },

  /**
   * Batch fetch product+inventory records by IDs.
   * Backend: POST /inventories/by/ids
   */
  getInventoriesByIds: async (shopId: string, ids: string[], includeSerialno = false) => {
    return await apiClient.post(`${INV}/by/ids`, {
      shop_id: shopId,
      id: ids,
      include_serialno: includeSerialno,
    });
  },

  /**
   * Search inventories for autocomplete / SearchSelect components.
   * API response shape: { detail: { msg, status_code, success }, data: [ ...items ] }
   * Returns a normalized list with {id, name, stocks, sell_price, buy_price, barcode, unit}.
   */
  searchInventories: async (query: string, isActive?: boolean, excludeNonTracking?: boolean): Promise<any[]> => {
    try {
      const params: Record<string, string> = { limit: '200', offset: '1' };
      if (query) params.q = query;
      if (isActive !== undefined) params.active = isActive ? 'true' : 'false';
      if (excludeNonTracking) params.exclude_non_tracking = 'true';

      const resolvedShopId = getShopId() || (typeof window !== "undefined" ? localStorage.getItem("shop_id") : "") || SHOP_ID;
      const response = await apiClient.get(`${INV}/by/shop/${resolvedShopId}`, params);

      // Response: { detail: {...}, data: [...] } OR { detail: {...}, data: { inventories: [...] } } OR raw array
      const items: any[] = Array.isArray(response)
        ? response
        : Array.isArray(response?.data)
          ? response.data
          : (response?.data?.inventories ?? response?.data?.datas ?? response?.datas ?? response?.inventories ?? []);

      return items.map((i: any) => {
        const priceInfos  = i.pricing_infos  || i.price_infos  || {};
        const stockInfos  = i.stock_infos    || i.stocks_infos || {};
        const typeInfos   = i.type_infos     || {};

        // Resolve stock using the same comprehensive fallback chain as the rest of the codebase.
        // i.stocks can be 0 (and ?? won't fall through on 0), so we use || to also catch 0.
        const resolvedStocks = 
          stockInfos.available_stocks ??
          stockInfos.physical_stocks ??
          i.stocks_infos?.stocks ??
          i.stock_infos?.stocks ??
          i.stocks ??
          0;

        return {
          ...i,
          id:         i.id   || i._id,
          name:       i.name || 'Unknown Product',
          sell_price: i.sell_price  ?? priceInfos.sell_price  ?? priceInfos.online_sell_price ?? 0,
          buy_price:  i.buy_price   ?? priceInfos.buy_price   ?? 0,
          stocks:     resolvedStocks,
          barcode:    i.barcode     ?? '',
          unit:       i.unit || i.unit_infos?.name || 'pc',
          gst:        i.gst  || priceInfos.gst || '0%',
          has_variant:  typeInfos.has_variant  ?? false,
          has_batch:    typeInfos.has_batch    ?? false,
          has_serialno: typeInfos.has_serialno ?? false,
        };
      });
    } catch (err) {
      console.error('[searchInventories] error:', err);
      return [];
    }
  },


  // ── Stock Reservations ────────────────────────────────────────────────────
  // Used by StockAdjMov cart workflow to lock inventory during adjustments.
  // Flow: reserve → (commit | release); release-item removes a single product.

  /**
   * Reserve stock for a product (called internally during cart workflow).
   * Backend: POST /inventories/reservations/reserve
   */
  reserveStock: async (data: ReserveStockPayload) => {
    return await apiClient.post(`${INV}/reservations/reserve`, data);
  },

  /**
   * Release ALL reservations for a session.
   * Backend: POST /inventories/reservations/release
   */
  releaseReservations: async (data: ReleaseReservationsPayload) => {
    return await apiClient.post(`${INV}/reservations/release`, data);
  },

  /**
   * Release a single item's reservation from a session.
   * Backend: POST /inventories/reservations/release-item
   */
  releaseReservationItem: async (data: ReleaseReservationItemPayload) => {
    return await apiClient.post(`${INV}/reservations/release-item`, data);
  },

  /**
   * Commit all reservations for a session (finalizes stock changes).
   * Backend: POST /inventories/reservations/commit
   */
  commitReservations: async (data: CommitReservationsPayload) => {
    return await apiClient.post(`${INV}/reservations/commit`, data);
  },

  // ── Legacy wrappers kept for backward compatibility ───────────────────────

  createStockAdjustment: async (data: Record<string, any>) => {
    validateMandatory(data, SCHEMAS.stock_adjustment_create);
    return await apiClient.post(ENDPOINTS.S_ADJUSTMENTS, data);
  },

  createPurchase: async (data: Record<string, any>) => {
    if (!data.id) {
      validateMandatory(data, SCHEMAS.purchase_create);
      return await apiClient.post(ENDPOINTS.PURCHASES, { datas: data });
    } else {
      validateMandatory(data, SCHEMAS.purchase_update);
      return await apiClient.put(`${ENDPOINTS.PURCHASES}/${data.id}`, { datas: data });
    }
  },

  exchangeOrder: async (data: any) => {
    return await apiClient.post(ENDPOINTS.EXCHANGE, data);
  },

  bulkExchangeOrder: async (data: any) => {
    return await apiClient.post(ENDPOINTS.EXCHANGE, data);
  },

  returnOrderItem: async (data: { order_id: string; item_id: string }) => {
    return await apiClient.post(ENDPOINTS.RETURN, data);
  },

  bulkReturnOrder: async (data: any) => {
    return await apiClient.post(ENDPOINTS.RETURN, data);
  },

  // ── Product Export (Backend-Generated) ───────────────────────────────────

  /**
   * Schedule product export job on backend (Worker / Redis).
   * Backend: POST /inventories/export
   */
  exportProducts: async (data: ProductExportPayload) => {
    return await apiClient.post(`${INV}/export`, data);
  },

  /**
   * Check status of product export job.
   * Backend: GET /inventories/export/status/{job_id}
   */
  getExportStatus: async (jobId: string) => {
    return await apiClient.get(`${INV}/export/status/${jobId}`);
  },

  /**
   * Download exported products directly as a binary blob (Excel / CSV).
   * Backend: POST /inventories/export/download
   */
  downloadProductExport: async (data: ProductExportPayload): Promise<{ blob: Blob; filename: string }> => {
    return await apiClient.downloadBlob(`${INV}/export/download`, data);
  },
};

// ─── Inventory Custom Fields API ──────────────────────────────────────────────
// Routes via gateway path rewrite: /inventory-fields/* → /custom-fields/* on port 8000

export interface CreateInventoryCustomFieldPayload {
  shop_id: string;
  field_infos: Array<{
    field_name: string;
    label_name: string;
    type: string;          // 'text' | 'number' | 'date' | 'boolean' | 'select' | 'dropdown'
    category_id?: string | null;
    required?: boolean;
    visible_online?: boolean;
    has_values?: boolean;
    options?: string[] | string | null;
    default_value?: string | null;
  }>;
}

export interface UpdateInventoryCustomFieldPayload {
  field_id: string;
  shop_id: string;
  category_id?: string | null;
  label_name?: string | null;
  type?: string | null;
  required?: boolean | null;
  visible_online?: boolean | null;
  options?: string[] | string | null;
  default_value?: string | null;
}

export interface UpsertInventoryFieldValuePayload {
  shop_id: string;
  product_id: string;
  field_id: string;
  value: string;
}

export interface BulkUpsertInventoryFieldValuesPayload {
  shop_id: string;
  product_id: string;
  values: Array<{ field_id: string; value: string }>;
}

export const inventoryCustomFieldsApi = {

  /** POST /inventory-fields — Create a new field definition */
  createField: async (data: CreateInventoryCustomFieldPayload) => {
    return await apiClient.post(CF, data);
  },

  /** PUT /inventory-fields — Update an existing field definition */
  updateField: async (data: UpdateInventoryCustomFieldPayload) => {
    return await apiClient.put(CF, data);
  },

  /** GET /inventory-fields/{shop_id} — All field definitions for a shop */
  getAllFields: async (
    shopId: string,
    paramsOrCategory?: string | { search?: string; category_id?: string; field_type?: string; page?: number; limit?: number }
  ): Promise<InventoryCustomFieldDefinition[]> => {
    try {
      let query = "";
      if (typeof paramsOrCategory === "string") {
        query = `?category_id=${encodeURIComponent(paramsOrCategory)}&limit=100`;
      } else if (paramsOrCategory) {
        const q = new URLSearchParams();
        if (paramsOrCategory.category_id && paramsOrCategory.category_id !== "ALL") q.append("category_id", paramsOrCategory.category_id);
        if (paramsOrCategory.search) q.append("search", paramsOrCategory.search);
        if (paramsOrCategory.field_type && paramsOrCategory.field_type !== "ALL") q.append("field_type", paramsOrCategory.field_type);
        if (paramsOrCategory.page) q.append("page", String(paramsOrCategory.page));
        if (paramsOrCategory.limit) q.append("limit", String(paramsOrCategory.limit));
        query = q.toString() ? `?${q.toString()}` : "";
      }
      const res = await apiClient.get(`${CF}/${shopId}${query}`);
      const raw = res?.data ?? res;
      if (Array.isArray(raw)) return raw;
      if (Array.isArray(raw?.items)) return raw.items;
      return [];
    } catch {
      return [];
    }
  },

  /** GET /inventory-fields/{shop_id} — Paginated, filtered field definitions for a shop */
  getPaginatedFields: async (
    shopId: string,
    params?: { search?: string; category_id?: string; field_type?: string; page?: number; limit?: number }
  ): Promise<{ items: InventoryCustomFieldDefinition[]; total: number; page: number; limit: number; total_pages: number }> => {
    try {
      const q = new URLSearchParams();
      if (params?.category_id && params.category_id !== "ALL") q.append("category_id", params.category_id);
      if (params?.search) q.append("search", params.search);
      if (params?.field_type && params.field_type !== "ALL") q.append("field_type", params.field_type);
      if (params?.page) q.append("page", String(params.page));
      if (params?.limit) q.append("limit", String(params.limit));
      const queryString = q.toString() ? `?${q.toString()}` : "";
      const res = await apiClient.get(`${CF}/${shopId}${queryString}`);
      const raw = res?.data ?? res;
      if (raw && typeof raw === "object" && Array.isArray(raw.items)) {
        return {
          items: raw.items,
          total: raw.total ?? raw.items.length,
          page: raw.page ?? params?.page ?? 1,
          limit: raw.limit ?? params?.limit ?? 10,
          total_pages: raw.total_pages ?? Math.ceil((raw.total ?? raw.items.length) / (raw.limit ?? 10)),
        };
      }
      if (Array.isArray(raw)) {
        return {
          items: raw,
          total: raw.length,
          page: params?.page ?? 1,
          limit: params?.limit ?? 10,
          total_pages: Math.ceil(raw.length / (params?.limit ?? 10)) || 1,
        };
      }
      return { items: [], total: 0, page: 1, limit: 10, total_pages: 0 };
    } catch {
      return { items: [], total: 0, page: 1, limit: 10, total_pages: 0 };
    }
  },

  /** GET /inventory-fields/{shop_id}/{field_id} — Single field definition */
  getField: async (shopId: string, fieldId: string): Promise<InventoryCustomFieldDefinition | null> => {
    try {
      const res = await apiClient.get(`${CF}/${shopId}/${fieldId}`);
      return res?.data ?? null;
    } catch {
      return null;
    }
  },

  /** DELETE /inventory-fields/{shop_id}/{field_id} — Delete a field definition */
  deleteField: async (shopId: string, fieldId: string) => {
    return await apiClient.delete(`${CF}/${shopId}/${fieldId}`);
  },

  /** POST /inventory-fields/values — Upsert a single field value for a product */
  upsertValue: async (data: UpsertInventoryFieldValuePayload) => {
    return await apiClient.post(`${CF}/values`, data);
  },

  /** POST /inventory-fields/values/bulk — Bulk upsert field values */
  bulkUpsertValues: async (data: BulkUpsertInventoryFieldValuesPayload) => {
    const payload = {
      shop_id: data.shop_id,
      product_id: data.product_id,
      value_infos: data.values,
      values: data.values,
    };
    return await apiClient.post(`${CF}/values/bulk`, payload);
  },

  /** GET /inventory-fields/values/{shop_id}/{product_id} — All values for a product */
  getValuesByProduct: async (
    shopId: string,
    productId: string
  ): Promise<InventoryCustomFieldValue[]> => {
    try {
      const res = await apiClient.get(`${CF}/values/${shopId}/${productId}`);
      const raw = res?.data ?? res;
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  },
};
