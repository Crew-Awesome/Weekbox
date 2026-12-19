import placeholderImg from "assets/img/placeholder.jpg";
import type { CarouselCardItem } from "core/types/carousel";
import { BROWSE_FILTER_OPTIONS } from "features/browse/browseFilters";
import { useIsMobile } from "features/display/useIsMobile";
import { useBrowseSeasonalBackground } from "features/theme/useSeasonalBackground";
import { SearchBar } from "components/molecules/SearchBar";
import { CardSectionRow } from "components/organisms/CardSectionRow";
import { FilterDropdown } from "components/organisms/FilterDropdown";
import { SquareCarousel } from "components/organisms/SquareCarousel";

const CAROUSEL_ITEMS: CarouselCardItem[] = [
  { id: "item-1", title: "Title", author: "Anonymous", image: placeholderImg },
  { id: "item-2", title: "Title", author: "Anonymous", image: placeholderImg },
  { id: "item-3", title: "Title", author: "Anonymous", image: placeholderImg },
];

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

  return (
    <section
      style={
        seasonal ? { backgroundColor: seasonal.backgroundColor } : undefined
      }
      className="flex-1 w-full min-h-0 overflow-x-hidden overflow-y-auto"
      aria-label="Browse"
    >
      <div className="relative flex flex-col gap-[1.25rem] w-full min-h-full p-[clamp(1rem,2.5vw,1.75rem)]">
        {seasonal && (
          <>
            <img
              src={seasonal.image}
              alt=""
              draggable={false}
              aria-hidden="true"
              className="pointer-events-none absolute top-0 left-0 right-0 z-0 block w-full h-auto opacity-90 contrast-100 saturate-75 select-none"
            />
            <div
              className={`pointer-events-none absolute inset-0 z-[1] ${seasonal.overlayClass}`}
              aria-hidden="true"
            />
          </>
        )}

        <div className="relative z-10 flex flex-col gap-[1.25rem] w-full">
          {!isMobile && (
            <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-[0.75rem] w-full">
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

          <SquareCarousel items={CAROUSEL_ITEMS} />
          <CardSectionRow title="section" items={CAROUSEL_ITEMS} />
          <CardSectionRow title="section" items={CAROUSEL_ITEMS} />
          <CardSectionRow title="section" items={CAROUSEL_ITEMS} />
          <CardSectionRow title="section" items={CAROUSEL_ITEMS} />
          <CardSectionRow title="section" items={CAROUSEL_ITEMS} />
          <CardSectionRow title="section" items={CAROUSEL_ITEMS} />
          <CardSectionRow title="section" items={CAROUSEL_ITEMS} />
        </div>
      </div>
    </section>
  );
}
