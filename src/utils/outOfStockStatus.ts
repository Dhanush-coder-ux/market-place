export const OUT_OF_STOCK_INACTIVATION_DAYS = 90;

const MS_PER_DAY = 1000 * 60 * 60 * 24;

export interface OutOfStockInactivationInfo {
  isTracked: boolean;
  isInactive: boolean;
  isAutoInactivated: boolean;
  outOfStockSince: string | null;
  autoInactivatedAt: string | null;
  daysOut: number | null;
  daysRemaining: number | null;
  isExpiringSoon: boolean;
  shortBadgeLabel: string | null;
  tooltipText: string | null;
}

/**
 * Format an ISO/date string into a concise human-readable local date (e.g. "04 Dec 2026").
 */
export function formatOutOfStockDate(value?: string | null): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/**
 * Compute status and countdown metadata for the 90-day out-of-stock auto-inactivation policy.
 */
export function getOutOfStockInactivationInfo(
  product: any,
  isOutOfStock?: boolean
): OutOfStockInactivationInfo {
  const isTracked =
    Boolean(product) &&
    product?.have_tracking !== false &&
    product?.track_stock !== false &&
    product?.is_stock_tracked !== false &&
    product?.type !== "service";

  const isInactive = product?.is_active === false;
  const outOfStockSince: string | null = product?.out_of_stock_since ?? null;
  const autoInactivatedAt: string | null = product?.auto_inactivated_at ?? null;

  const isAutoInactivated =
    isInactive &&
    (product?.inactivated_reason === "OUT_OF_STOCK_90_DAYS" || Boolean(autoInactivatedAt));

  let daysOut: number | null = null;
  if (outOfStockSince) {
    const parsedTime = new Date(outOfStockSince).getTime();
    if (!Number.isNaN(parsedTime)) {
      daysOut = Math.max(0, Math.floor((Date.now() - parsedTime) / MS_PER_DAY));
    }
  }

  const daysRemaining =
    daysOut !== null ? Math.max(0, OUT_OF_STOCK_INACTIVATION_DAYS - daysOut) : null;

  const isExpiringSoon =
    !isInactive &&
    isTracked &&
    Boolean(isOutOfStock) &&
    daysRemaining !== null &&
    daysRemaining <= 15;

  let shortBadgeLabel: string | null = null;
  if (isAutoInactivated) {
    shortBadgeLabel = "Auto-Inactive (90d Out of Stock)";
  } else if (isTracked && isOutOfStock && !isInactive) {
    if (daysRemaining !== null) {
      shortBadgeLabel =
        daysOut !== null && daysOut > 0
          ? `Out ${daysOut}d · Inactive in ${daysRemaining}d`
          : `Inactive in ${daysRemaining}d`;
    } else {
      shortBadgeLabel = "Inactive after 90d out";
    }
  }

  let tooltipText: string | null = null;
  if (isAutoInactivated) {
    const dateStr = formatOutOfStockDate(autoInactivatedAt);
    tooltipText = `Automatically marked Inactive${dateStr ? ` on ${dateStr}` : ""} after ${OUT_OF_STOCK_INACTIVATION_DAYS} days out of stock. Restock via Purchase or Stock Adjustment to reactivate.`;
  } else if (isInactive) {
    tooltipText = "Product is manually marked Inactive.";
  } else if (isTracked && isOutOfStock) {
    const sinceStr = formatOutOfStockDate(outOfStockSince);
    if (daysOut !== null && daysRemaining !== null) {
      tooltipText = `Out of stock${sinceStr ? ` since ${sinceStr}` : ""} (${daysOut}d). Automatically becomes Inactive in ${daysRemaining} day(s) after ${OUT_OF_STOCK_INACTIVATION_DAYS} days without restock.`;
    } else {
      tooltipText = `Out of stock. Tracked products automatically become Inactive after ${OUT_OF_STOCK_INACTIVATION_DAYS} days without restock.`;
    }
  }

  return {
    isTracked,
    isInactive,
    isAutoInactivated,
    outOfStockSince,
    autoInactivatedAt,
    daysOut,
    daysRemaining,
    isExpiringSoon,
    shortBadgeLabel,
    tooltipText,
  };
}

/**
 * Return shared Tailwind badge color classes based on countdown urgency or auto-inactivation state.
 */
export function getOutOfStockBadgeClass(info: OutOfStockInactivationInfo): string {
  if (info.isAutoInactivated) {
    return "bg-rose-50 text-rose-700 border-rose-200";
  }
  if (info.isInactive) {
    return "bg-slate-100 text-slate-500 border-slate-200";
  }
  if (info.daysRemaining !== null && info.daysRemaining <= 10) {
    return "bg-rose-50 text-rose-700 border-rose-200";
  }
  if (info.daysRemaining !== null && info.daysRemaining <= 30) {
    return "bg-amber-50 text-amber-700 border-amber-200";
  }
  return "bg-slate-100 text-slate-600 border-slate-200";
}
