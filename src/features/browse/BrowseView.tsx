import { BROWSE_FILTER_OPTIONS } from "features/browse/browseFilters";
import { useCategorySections } from "features/browse/useCategorySections";
import { useFeaturedMods } from "features/browse/useFeaturedMods";
import { useIsMobile } from "features/display/useIsMobile";
import { useBrowseSeasonalBackground } from "features/theme/useSeasonalBackground";
import { CustomScrollArea } from "components/atoms/CustomScrollArea";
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

  return (
    <section
      style={
        seasonal ? { backgroundColor: seasonal.backgroundColor } : undefined
      }
      className="relative flex flex-1 w-full min-h-0"
      aria-label="Browse"
    >
      <CustomScrollArea viewportClassName="relative">
        <div className="relative flex min-h-full w-full flex-col gap-[1.25rem] p-[clamp(1rem,2.5vw,1.75rem)] pr-[2.5rem]">
          {seasonal && (
            <>
              <img
                src={seasonal.image}
                alt=""
                draggable={false}
                aria-hidden="true"
                className="pointer-events-none absolute top-0 left-0 right-0 z-0 block h-auto w-full opacity-45 contrast-75 saturate-75 select-none"
              />
              <div
                className={`pointer-events-none absolute inset-0 z-[1] ${seasonal.overlayClass}`}
                aria-hidden="true"
              />
            </>
          )}

          <div className="relative z-10 flex w-full flex-col gap-[1.5rem]">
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
              />
            ))}
          </div>
        </div>
      </CustomScrollArea>
    </section>
  );
}
