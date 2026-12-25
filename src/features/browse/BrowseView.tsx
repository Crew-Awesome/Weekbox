import { useEffect, useRef, useState } from "react";
import type { GameBananaSort } from "core/native/gamebanana/gamebananaService";
import { buildBrowseFilterOptions } from "features/browse/browseFilters";
import { useGameBananaMods } from "features/browse/useGameBananaMods";
import { useIsMobile } from "features/display/useIsMobile";
import { CustomScrollArea } from "components/atoms/CustomScrollArea";
import { MediaCard } from "components/atoms/MediaCard";
import { SearchBar } from "components/molecules/SearchBar";
import { FilterDropdown } from "components/organisms/FilterDropdown";
import { useTranslation } from "react-i18next";

interface BrowseViewProps {
  query: string;
  selectedFilter: string | null;
  sort: GameBananaSort;
  onQueryChange: (query: string) => void;
  onSelectFilter: (filterId: string) => void;
  onSortChange: (sort: GameBananaSort) => void;
  onSelectMod: (modId: number) => void;
}

export function BrowseView({
  query,
  selectedFilter,
  sort,
  onQueryChange,
  onSelectFilter,
  onSortChange,
  onSelectMod,
}: BrowseViewProps) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const [scrollRoot, setScrollRoot] = useState<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const categoryId = selectedFilter ? Number(selectedFilter) : null;
  const browseFilterOptions = buildBrowseFilterOptions(sort, isMobile, t);
  const { items, loading, loadingMore, error, hasMore, loadMore } =
    useGameBananaMods(sort, categoryId, query);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (
      !scrollRoot ||
      !sentinel ||
      !hasMore ||
      loading ||
      loadingMore ||
      error
    ) {
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) void loadMore();
      },
      { root: scrollRoot, rootMargin: "900px 0px", threshold: 0 },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [error, hasMore, loadMore, loading, loadingMore, scrollRoot]);

  const normalizedQuery = query.trim().toLocaleLowerCase();
  const visibleItems = items.filter((item) =>
    item.title.toLocaleLowerCase().includes(normalizedQuery),
  );

  return (
    <section
      className="flex min-h-0 w-full flex-1"
      aria-label={t("browse.title")}
    >
      <CustomScrollArea onViewportReady={setScrollRoot}>
        <div className="mx-auto flex min-h-full w-full max-w-[100rem] flex-col items-center gap-[1.5rem] p-[clamp(1rem,2.5vw,1.75rem)] text-center">
          {!isMobile && (
            <div className="flex w-full flex-wrap items-center justify-between gap-[0.75rem] sm:flex-nowrap">
              <SearchBar
                value={query}
                placeholder={t("search.modsEnginesWeeks")}
                onChange={onQueryChange}
              />
              <FilterDropdown
                options={browseFilterOptions}
                selectedId={null}
                selectedIds={[selectedFilter || "all", `sort:${sort}`]}
                onSelect={(option) => {
                  if (option.id.startsWith("sort:")) {
                    onSortChange(
                      option.id.slice("sort:".length) as GameBananaSort,
                    );
                  } else {
                    onSelectFilter(option.id === "all" ? "" : option.id);
                  }
                }}
              />
            </div>
          )}

          {loading ? (
            <p className="py-[2rem] text-[0.9375rem] text-[var(--wb-text-muted)]">
              {t("browse.loading")}
            </p>
          ) : error && items.length === 0 ? (
            <p className="py-[2rem] text-[0.9375rem] text-[var(--wb-text-muted)]">
              {t("browse.loadFailed", { error })}
            </p>
          ) : items.length > 0 ? (
            <>
              {visibleItems.length > 0 ? (
                <div className="mx-auto grid w-full grid-cols-1 gap-[0.875rem] sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                  {visibleItems.map((item) => (
                    <MediaCard
                      key={item.id}
                      item={item}
                      layout="grid"
                      onSelect={(selected) => onSelectMod(Number(selected.id))}
                    />
                  ))}
                </div>
              ) : (
                <p className="py-[2rem] text-[0.9375rem] text-[var(--wb-text-muted)]">
                  {t("browse.noMods")}
                </p>
              )}
              {error ? (
                <div className="flex flex-col items-center gap-[0.5rem] py-[1rem] text-[0.875rem] text-[var(--wb-text-muted)]">
                  <span>{t("browse.loadMoreFailed", { error })}</span>
                  <button
                    type="button"
                    className="rounded-[0.375rem] border-0 bg-[var(--wb-bg-control)] px-[0.875rem] py-[0.5rem] text-[var(--wb-text-topbar)] transition-colors hover:text-[var(--wb-accent)]"
                    onClick={loadMore}
                  >
                    {t("common.retry")}
                  </button>
                </div>
              ) : hasMore ? (
                <div ref={sentinelRef} className="min-h-[1rem] w-full">
                  <span className="sr-only" role="status" aria-live="polite">
                    {loadingMore ? t("browse.loadingMore") : ""}
                  </span>
                </div>
              ) : null}
            </>
          ) : error ? (
            <p className="py-[2rem] text-[0.9375rem] text-[var(--wb-text-muted)]">
              {t("browse.loadMoreFailed", { error })}
            </p>
          ) : (
            <p className="py-[2rem] text-[0.9375rem] text-[var(--wb-text-muted)]">
              {t("browse.noMods")}
            </p>
          )}
        </div>
      </CustomScrollArea>
    </section>
  );
}
