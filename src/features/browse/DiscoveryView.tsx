import { useEffect, useRef, useState } from "react";
import type { GameBananaSort } from "core/native/gamebanana/gamebananaService";
import type { CarouselCardItem } from "core/types/carousel";
import { buildBrowseFilterOptions } from "features/browse/browseFilters";
import { useFeaturedMods } from "features/browse/useFeaturedMods";
import { useGameBananaMods } from "features/browse/useGameBananaMods";
import { useIsMobile } from "features/display/useIsMobile";
import { useBrowseSeasonalBackground } from "features/theme/useSeasonalBackground";
import { CustomScrollArea } from "components/atoms/CustomScrollArea";
import { MediaCard } from "components/atoms/MediaCard";
import { BoxedSearchBar } from "components/molecules/BoxedSearchBar";
import { FilterDropdown } from "components/organisms/FilterDropdown";
import { SquareCarousel } from "components/organisms/SquareCarousel";
import { useTranslation } from "react-i18next";

const GAMEBANANA_MOD_URL_PATTERN =
  /(?:https?:\/\/)?(?:www\.|m\.)?gamebanana\.com\/mods\/(?:download\/)?(\d+)/i;

export function extractGameBananaModId(value: string): number | null {
  const match = value.trim().match(GAMEBANANA_MOD_URL_PATTERN);
  if (!match) return null;
  const modId = Number(match[1]);
  return Number.isSafeInteger(modId) && modId > 0 ? modId : null;
}

interface DiscoveryViewProps {
  query?: string;
  onQueryChange?: (query: string) => void;
  onNavigateBrowse?: (categoryId?: number) => void;
  onSelectMod: (modId: number) => void;
  carouselAutoPlay?: boolean;
}

export function DiscoveryView({
  query: controlledQuery,
  onQueryChange,
  onSelectMod,
  carouselAutoPlay = true,
}: DiscoveryViewProps) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const seasonal = useBrowseSeasonalBackground();
  const featuredItems = useFeaturedMods();
  const [localQuery, setLocalQuery] = useState("");
  const query = controlledQuery ?? localQuery;
  const setQuery = onQueryChange ?? setLocalQuery;
  const [selectedFilter, setSelectedFilter] = useState<string | null>(null);
  const [sort, setSort] = useState<GameBananaSort>("ripe");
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

  const openModDetails = (item: CarouselCardItem) =>
    onSelectMod(Number(item.id));

  const handleSearchChange = (value: string) => {
    const linkedModId = extractGameBananaModId(value);
    if (linkedModId) {
      setQuery("");
      onSelectMod(linkedModId);
      return;
    }
    setQuery(value);
  };

  const normalizedQuery = query.trim().toLocaleLowerCase();
  const visibleItems = items.filter((item) =>
    item.title.toLocaleLowerCase().includes(normalizedQuery),
  );

  return (
    <section
      style={
        seasonal ? { backgroundColor: seasonal.backgroundColor } : undefined
      }
      className="relative flex flex-1 w-full min-h-0"
      aria-label={t("nav.home")}
    >
      {seasonal && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[1]"
          style={{ backgroundColor: "var(--wb-bg-stage)", opacity: 0.65 }}
        />
      )}
      <CustomScrollArea
        viewportClassName="relative"
        onViewportReady={setScrollRoot}
      >
        <div
          className={`relative flex min-h-full w-full flex-col items-center gap-[1.25rem] p-[clamp(1rem,2.5vw,1.75rem)] ${
            isMobile ? "px-[1rem] text-center" : "pr-[2.5rem]"
          }`}
        >
          {seasonal && (
            <img
              src={seasonal.image}
              alt=""
              draggable={false}
              aria-hidden="true"
              className="pointer-events-none absolute top-0 left-0 right-0 z-0 block h-auto w-full select-none"
            />
          )}

          <div className="relative z-10 flex w-full flex-col items-center gap-[1.5rem]">
            <div className="flex w-full flex-col items-center gap-[0.5rem]">
              {!isMobile && (
                <BoxedSearchBar
                  value={query}
                  placeholder={t("search.modsAndLink")}
                  className="mx-auto w-full md:w-1/2 max-w-[40rem]"
                  onChange={handleSearchChange}
                />
              )}

              {!normalizedQuery && (
                <SquareCarousel
                  items={featuredItems}
                  onSelect={openModDetails}
                  autoPlay={carouselAutoPlay}
                />
              )}
            </div>

            <div className="mx-auto flex w-full max-w-[100rem] items-center justify-start">
              <FilterDropdown
                options={browseFilterOptions}
                selectedId={null}
                selectedIds={[selectedFilter || "all", `sort:${sort}`]}
                menuAlign="start"
                className="ml-0"
                onSelect={(option) => {
                  if (option.id.startsWith("sort:")) {
                    setSort(option.id.slice("sort:".length) as GameBananaSort);
                  } else {
                    setSelectedFilter(option.id === "all" ? null : option.id);
                  }
                }}
              />
            </div>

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
                  <div className="mx-auto mb-[2.5rem] grid w-full max-w-[100rem] grid-cols-1 gap-[0.875rem] sm:grid-cols-2 lg:grid-cols-4">
                    {visibleItems.map((item) => (
                      <MediaCard
                        key={item.id}
                        item={item}
                        layout="grid"
                        onSelect={openModDetails}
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
            ) : (
              <p className="py-[2rem] text-[0.9375rem] text-[var(--wb-text-muted)]">
                {t("browse.noMods")}
              </p>
            )}
          </div>
        </div>
      </CustomScrollArea>
    </section>
  );
}
