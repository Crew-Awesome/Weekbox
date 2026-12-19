import { useState } from "react";
import { BROWSE_FILTER_OPTIONS } from "features/browse/browseFilters";
import { useCategorySections } from "features/browse/useCategorySections";
import { useFeaturedMods } from "features/browse/useFeaturedMods";
import { useIsMobile } from "features/display/useIsMobile";
import { useBrowseSeasonalBackground } from "features/theme/useSeasonalBackground";
import type { BrowseCategorySection } from "core/native/gamebanana/gamebananaService";
import { CustomScrollArea } from "components/atoms/CustomScrollArea";
import { MediaCard } from "components/atoms/MediaCard";
import { SearchBar } from "components/molecules/SearchBar";
import { CardSectionRow } from "components/organisms/CardSectionRow";
import { FilterDropdown } from "components/organisms/FilterDropdown";
import { SquareCarousel } from "components/organisms/SquareCarousel";

interface BrowseViewProps {
  query: string;
  selectedFilter: string | null;
  onQueryChange: (query: string) => void;
  onSelectFilter: (filterId: string) => void;
}

export function BrowseView({
  query,
  selectedFilter,
  onQueryChange,
  onSelectFilter,
}: BrowseViewProps) {
  const isMobile = useIsMobile();
  const seasonal = useBrowseSeasonalBackground();
  const featuredItems = useFeaturedMods();
  const sections = useCategorySections();
  const [selectedSection, setSelectedSection] =
    useState<BrowseCategorySection | null>(null);

  return (
    <section
      style={
        seasonal ? { backgroundColor: seasonal.backgroundColor } : undefined
      }
      className="relative flex flex-1 w-full min-h-0"
      aria-label="Browse"
    >
      <CustomScrollArea viewportClassName="relative">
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
              className="pointer-events-none absolute top-0 left-0 right-0 z-0 block h-auto w-full opacity-35 contrast-75 saturate-75 select-none"
            />
          )}

          <div className="relative z-10 flex w-full flex-col items-center gap-[1.5rem]">
            {selectedSection ? (
              <section
                className="flex w-full flex-col gap-[1.25rem]"
                aria-label={selectedSection.title}
              >
                <header className="flex w-full items-center gap-[0.75rem]">
                  <button
                    type="button"
                    className="flex-none border-0 bg-transparent p-[0.375rem] text-[var(--wb-text-muted)] transition-colors hover:text-[var(--wb-accent)]"
                    aria-label="Back to Browse"
                    onClick={() => setSelectedSection(null)}
                  >
                    <svg
                      viewBox="0 0 16 16"
                      className="h-5 w-5 fill-none stroke-current"
                      aria-hidden="true"
                    >
                      <path d="m10 3-5 5 5 5" strokeWidth="1.5" />
                    </svg>
                  </button>
                  {selectedSection.icon && (
                    <img
                      src={selectedSection.icon}
                      alt=""
                      className="h-6 w-6 object-contain"
                    />
                  )}
                  <h1 className="min-w-0 flex-1 text-left text-[1.125rem] uppercase text-[var(--wb-text-topbar)]">
                    {selectedSection.title}
                  </h1>
                  <span className="flex-none text-[0.8125rem] text-[var(--wb-text-muted)]">
                    {selectedSection.items.length}
                  </span>
                </header>
                <div className="grid w-full grid-cols-1 gap-[0.875rem] sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                  {selectedSection.items.map((item) => (
                    <MediaCard
                      key={item.id}
                      item={item}
                      layout="grid"
                      onSelect={(selected) => {
                        if (selected.url) {
                          window.open(
                            selected.url,
                            "_blank",
                            "noopener,noreferrer",
                          );
                        }
                      }}
                    />
                  ))}
                </div>
              </section>
            ) : (
              <>
                {!isMobile && (
                  <div className="flex w-full flex-wrap items-center justify-between gap-[0.75rem] sm:flex-nowrap">
                    <SearchBar
                      value={query}
                      placeholder="Search mods, engines, weeks..."
                      onChange={onQueryChange}
                    />
                    <FilterDropdown
                      options={BROWSE_FILTER_OPTIONS}
                      selectedId={selectedFilter}
                      onSelect={(option) => onSelectFilter(option.id)}
                    />
                  </div>
                )}

                <SquareCarousel items={featuredItems} />

                {sections.map((section) => (
                  <CardSectionRow
                    key={section.id}
                    title={section.title}
                    icon={section.icon}
                    items={section.items}
                    onViewAll={() => setSelectedSection(section)}
                  />
                ))}
              </>
            )}
          </div>
        </div>
      </CustomScrollArea>
    </section>
  );
}
