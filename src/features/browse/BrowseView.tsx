import placeholderImg from "assets/img/placeholder.jpg";
import type { CarouselCardItem } from "core/types/carousel";
import { BROWSE_FILTER_OPTIONS } from "features/browse/browseFilters";
import { useIsMobile } from "features/display/useIsMobile";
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

  return (
    <section
      className="flex flex-col flex-1 gap-[1.25rem] w-full min-h-0 overflow-x-hidden overflow-y-auto p-[clamp(1rem,2.5vw,1.75rem)]"
      aria-label="Browse"
    >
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
    </section>
  );
}
