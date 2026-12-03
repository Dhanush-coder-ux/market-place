import React from "react";

export interface PaginationCountPillProps {
  loadedCount: number;
  totalCount: number;
  filteredCount?: number;
  isFilteredNarrowed?: boolean;
  itemLabel?: string;
  icon?: React.ReactNode;
  className?: string;
}

export const PaginationCountPill: React.FC<PaginationCountPillProps> = ({
  loadedCount,
  totalCount,
  filteredCount,
  isFilteredNarrowed = false,
  itemLabel = "items",
  icon,
  className = "",
}) => {
  const effectiveTotal = Math.max(loadedCount, totalCount || loadedCount);
  const labelText =
    isFilteredNarrowed && filteredCount !== undefined
      ? `Showing ${filteredCount} matching (${loadedCount} of ${effectiveTotal} loaded)`
      : `Showing ${loadedCount} of ${effectiveTotal} ${itemLabel}`;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 border border-slate-200/80 text-xs font-semibold text-slate-700 tabular-nums ${className}`}
    >
      {icon}
      <span>{labelText}</span>
    </span>
  );
};

export interface PaginationFooterProps {
  loadedCount: number;
  totalCount: number;
  filteredCount?: number;
  isFilteredNarrowed?: boolean;
  itemLabel?: string;
  hasMore: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
  extraLeft?: React.ReactNode;
  extraRight?: React.ReactNode;
  className?: string;
}

export const PaginationFooter: React.FC<PaginationFooterProps> = ({
  loadedCount,
  totalCount,
  filteredCount,
  isFilteredNarrowed = false,
  itemLabel = "items",
  hasMore,
  loadingMore = false,
  onLoadMore,
  extraLeft,
  extraRight,
  className = "",
}) => {
  const effectiveTotal = Math.max(loadedCount, totalCount || loadedCount);
  const pct =
    effectiveTotal > 0
      ? Math.min(100, Math.round((loadedCount / effectiveTotal) * 100))
      : 0;

  return (
    <div
      className={`border-t border-slate-200 bg-slate-50/70 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs font-semibold text-slate-600 ${className}`}
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <span>
          {isFilteredNarrowed && filteredCount !== undefined
            ? `Showing ${filteredCount} matching (${loadedCount} of ${effectiveTotal} loaded)`
            : `Showing ${loadedCount} of ${effectiveTotal} ${itemLabel}`}
        </span>
        <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[11px] font-bold text-slate-700 tabular-nums">
          {loadedCount} / {effectiveTotal}
        </span>
        {effectiveTotal > 0 && (
          <div className="hidden sm:block w-24 h-1.5 bg-slate-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#1B5E3A] rounded-full transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
        )}
        {extraLeft}
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        {extraRight}
        {hasMore ? (
          <>
            <span className="text-[11px] font-medium text-slate-500">
              Scroll for more
            </span>
            {onLoadMore && (
              <button
                type="button"
                onClick={onLoadMore}
                disabled={loadingMore}
                className="h-7 px-3 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors disabled:opacity-60 disabled:cursor-not-allowed shadow-xs"
              >
                {loadingMore ? "Loading..." : "Load more"}
              </button>
            )}
          </>
        ) : (
          <span className="text-emerald-700 font-semibold">
            All {effectiveTotal} {itemLabel} loaded
          </span>
        )}
      </div>
    </div>
  );
};

export default PaginationFooter;
