import { BROWSE_FILTER_OPTIONS } from "features/browse/browseFilters";
import { SearchBar } from "components/molecules/SearchBar";
import { FilterDropdown } from "components/organisms/FilterDropdown";

interface BrowseMobileToolbarProps {
  query: string;
  selectedFilter: string | null;
  onQueryChange: (query: string) => void;
  onSelectFilter: (filterId: string) => void;
}

export function BrowseMobileToolbar({
  query,
  selectedFilter,
  onQueryChange,
  onSelectFilter,
}: BrowseMobileToolbarProps) {
  return (
    <>
      <SearchBar
        value={query}
        placeholder="Search..."
        className="flex-1 min-w-0"
        onChange={onQueryChange}
      />
      <FilterDropdown
        options={BROWSE_FILTER_OPTIONS}
        selectedId={selectedFilter}
        onSelect={(option) => onSelectFilter(option.id)}
      />
    </>
  );
}
