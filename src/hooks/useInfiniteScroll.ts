import { useState, useEffect, useCallback, useRef } from "react";

interface UseInfiniteScrollProps<T, F> {
  fetchPage: (limit: number, offset: number, filters: F) => Promise<{ items: T[], hasMore: boolean, total?: number, stats?: any }>;
  filters: F;
  limit?: number;
}

function getItemKey(item: unknown): string | null {
  if (!item || typeof item !== "object") return null;
  const record = item as Record<string, unknown>;
  const raw = record.id ?? record._id;
  if (raw === undefined || raw === null || raw === "") return null;
  return String(raw);
}

function deduplicateItems<T>(incoming: T[], existing: T[] = []): T[] {
  const seen = new Set<string>();
  for (const item of existing) {
    const key = getItemKey(item);
    if (key !== null) seen.add(key);
  }
  const unique: T[] = [];
  for (const item of incoming) {
    const key = getItemKey(item);
    if (key === null) {
      unique.push(item);
    } else if (!seen.has(key)) {
      seen.add(key);
      unique.push(item);
    }
  }
  return unique;
}

export function useInfiniteScroll<T, F>({ fetchPage, filters, limit = 50 }: UseInfiniteScrollProps<T, F>) {
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [stats, setStats] = useState<any>(null);

  // Synchronous refs prevent concurrent loadMore() triggers and stale filter responses.
  const requestIdRef = useRef(0);
  const isLoadingInitialRef = useRef(false);
  const isLoadingMoreRef = useRef(false);
  const hasMoreRef = useRef(true);
  const offsetRef = useRef(1);
  const totalCountRef = useRef(0);
  const itemsRef = useRef<T[]>([]);

  const fetchPageRef = useRef(fetchPage);
  useEffect(() => {
    fetchPageRef.current = fetchPage;
  }, [fetchPage]);

  // Deep comparison of filters using JSON stringify to avoid infinite loops if the consumer passes a new object every render.
  const filtersStr = JSON.stringify(filters);
  const filtersRef = useRef<F>(filters);
  useEffect(() => {
    filtersRef.current = filters;
  }, [filters]);

  const loadInitial = useCallback(async () => {
    const reqId = ++requestIdRef.current;
    isLoadingInitialRef.current = true;
    isLoadingMoreRef.current = false;
    offsetRef.current = 1;
    hasMoreRef.current = true;

    setLoading(true);
    setLoadingMore(false);

    try {
      const res = await fetchPageRef.current(limit, 1, filtersRef.current);
      if (reqId !== requestIdRef.current) return;

      const uniqueItems = deduplicateItems(res.items || []);
      const nextTotal = res.total;
      const nextHasMore = Boolean(
        res.hasMore &&
        (nextTotal === undefined || nextTotal === 0 || uniqueItems.length < nextTotal)
      );

      itemsRef.current = uniqueItems;
      setItems(uniqueItems);
      hasMoreRef.current = nextHasMore;
      setHasMore(nextHasMore);

      const resolvedTotal = nextTotal ?? 0;
      totalCountRef.current = resolvedTotal;
      setTotalCount(resolvedTotal);

      setStats(res.stats !== undefined ? res.stats : null);
    } catch (e) {
      if (reqId !== requestIdRef.current) return;
      console.error("Infinite scroll initial load error:", e);
      itemsRef.current = [];
      setItems([]);
      hasMoreRef.current = false;
      setHasMore(false);
    } finally {
      if (reqId === requestIdRef.current) {
        isLoadingInitialRef.current = false;
        setLoading(false);
      }
    }
  }, [limit]);

  const loadMore = useCallback(async () => {
    if (isLoadingInitialRef.current || isLoadingMoreRef.current || !hasMoreRef.current) return;

    isLoadingMoreRef.current = true;
    setLoadingMore(true);

    const reqId = requestIdRef.current;
    const nextOffset = offsetRef.current + 1;

    try {
      const res = await fetchPageRef.current(limit, nextOffset, filtersRef.current);
      if (reqId !== requestIdRef.current) return;

      const incoming = res.items || [];
      const resolvedTotal = res.total !== undefined && res.total > 0 ? res.total : totalCountRef.current;
      if (res.total !== undefined && res.total > 0) {
        totalCountRef.current = res.total;
        setTotalCount(res.total);
      }
      if (res.stats !== undefined && res.stats !== null) {
        setStats(res.stats);
      }

      const newUniqueItems = deduplicateItems(incoming, itemsRef.current);
      const nextItems = newUniqueItems.length > 0 ? [...itemsRef.current, ...newUniqueItems] : itemsRef.current;
      const nextLength = nextItems.length;

      if (newUniqueItems.length > 0) {
        itemsRef.current = nextItems;
        setItems(nextItems);
        offsetRef.current = nextOffset;
      }

      const reachedEnd =
        incoming.length === 0 ||
        incoming.length < limit ||
        newUniqueItems.length === 0 ||
        (resolvedTotal > 0 && nextLength >= resolvedTotal) ||
        !res.hasMore;

      const nextHasMore = !reachedEnd;
      hasMoreRef.current = nextHasMore;
      setHasMore(nextHasMore);
    } catch (e) {
      if (reqId !== requestIdRef.current) return;
      console.error("Infinite scroll load more error:", e);
      hasMoreRef.current = false;
      setHasMore(false); // Stop trying if error
    } finally {
      if (reqId === requestIdRef.current) {
        isLoadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [limit]);

  // When filters or limit change, reload from page 1
  useEffect(() => {
    loadInitial();
  }, [loadInitial, filtersStr]);

  // The ref callback to attach to the last element in the list
  const observerRef = useRef<IntersectionObserver | null>(null);
  const scrollCleanupRef = useRef<(() => void) | null>(null);

  const lastElementRef = useCallback((node: HTMLElement | null) => {
    if (observerRef.current) {
      observerRef.current.disconnect();
      observerRef.current = null;
    }
    if (scrollCleanupRef.current) {
      scrollCleanupRef.current();
      scrollCleanupRef.current = null;
    }

    if (!node || isLoadingInitialRef.current || isLoadingMoreRef.current || !hasMoreRef.current) return;

    const scrollContainer = node.closest('.overflow-y-auto, [class*="overflow-y"]') as HTMLElement | null;

    observerRef.current = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting && hasMoreRef.current && !isLoadingInitialRef.current && !isLoadingMoreRef.current) {
        loadMore();
      }
    }, {
      root: scrollContainer || null,
      rootMargin: "200px" // Start loading slightly before reaching the bottom
    });

    observerRef.current.observe(node);

    const handleScroll = () => {
      if (isLoadingInitialRef.current || isLoadingMoreRef.current || !hasMoreRef.current) return;
      if (scrollContainer) {
        const { scrollTop, scrollHeight, clientHeight } = scrollContainer;
        if (scrollHeight - scrollTop - clientHeight < 350) {
          loadMore();
        }
      } else {
        const docElem = document.documentElement;
        if (docElem.scrollHeight - docElem.scrollTop - docElem.clientHeight < 350) {
          loadMore();
        }
      }
    };

    const targetListener: EventTarget = scrollContainer || window;
    targetListener.addEventListener("scroll", handleScroll as EventListener, { passive: true });
    scrollCleanupRef.current = () => {
      targetListener.removeEventListener("scroll", handleScroll as EventListener);
    };
  }, [loading, loadingMore, hasMore, loadMore]);

  useEffect(() => {
    return () => {
      if (observerRef.current) {
        observerRef.current.disconnect();
      }
      if (scrollCleanupRef.current) {
        scrollCleanupRef.current();
      }
    };
  }, []);

  return {
    items,
    loading,
    loadingMore,
    hasMore,
    totalCount,
    stats,
    lastElementRef,
    loadMore,
    reload: loadInitial
  };
}
