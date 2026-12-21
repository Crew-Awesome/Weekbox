import { useCallback, useEffect, useRef, useState } from "react";
import type { CarouselCardItem } from "core/types/carousel";
import {
  gamebananaService,
  type GameBananaSort,
} from "core/native/gamebanana/gamebananaService";

const PAGE_SIZE = 50;

export function useGameBananaMods(
  sort: GameBananaSort,
  categoryId: number | null,
  query: string,
) {
  const [items, setItems] = useState<CarouselCardItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);
  const loadingMoreRef = useRef(false);
  const [debouncedQuery, setDebouncedQuery] = useState(query.trim());

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [query]);

  useEffect(() => {
    const currentRequest = ++requestId.current;
    setItems([]);
    setTotalCount(0);
    setPage(1);
    setLoading(true);
    setLoadingMore(false);
    loadingMoreRef.current = false;
    setError(null);

    gamebananaService
      .getGameMods(1, sort, categoryId, debouncedQuery)
      .then((result) => {
        if (currentRequest !== requestId.current) return;
        setItems(result.mods);
        setTotalCount(result.totalCount);
      })
      .catch((reason: unknown) => {
        if (currentRequest === requestId.current) {
          setError(
            reason instanceof Error
              ? reason.message
              : typeof reason === "string"
                ? reason
                : "The GameBanana request failed. Check your connection and try again.",
          );
        }
      })
      .finally(() => {
        if (currentRequest === requestId.current) setLoading(false);
      });

    return () => {
      requestId.current += 1;
    };
  }, [sort, categoryId, debouncedQuery]);

  const loadMore = useCallback(async () => {
    if (
      loading ||
      loadingMore ||
      loadingMoreRef.current ||
      page * PAGE_SIZE >= totalCount
    )
      return;
    const currentRequest = requestId.current;
    const nextPage = page + 1;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setError(null);
    try {
      const result = await gamebananaService.getGameMods(
        nextPage,
        sort,
        categoryId,
        debouncedQuery,
      );
      if (currentRequest !== requestId.current) return;
      setItems((current) => {
        const existingIds = new Set(current.map(({ id }) => id));
        return [
          ...current,
          ...result.mods.filter(({ id }) => !existingIds.has(id)),
        ];
      });
      setPage(nextPage);
      setTotalCount(result.totalCount);
    } catch (reason) {
      if (currentRequest === requestId.current) {
        setError(
          reason instanceof Error
            ? reason.message
            : "The GameBanana request failed.",
        );
      }
    } finally {
      if (currentRequest === requestId.current) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [
    categoryId,
    debouncedQuery,
    loading,
    loadingMore,
    page,
    sort,
    totalCount,
  ]);

  return {
    items,
    totalCount,
    loading,
    loadingMore,
    error,
    hasMore: page * PAGE_SIZE < totalCount,
    loadMore,
  };
}
