import type { GameBananaSort } from "core/native/gamebanana/gamebananaService";
import { buildBrowseFilterOptions } from "features/browse/browseFilters";
import { SearchBar } from "components/molecules/SearchBar";
import { FilterDropdown } from "components/organisms/FilterDropdown";
import { useTranslation } from "react-i18next";

interface BrowseMobileToolbarProps {
  query: string;
  selectedFilter: string | null;
  sort: GameBananaSort;
  onQueryChange: (query: string) => void;
  onSelectFilter: (filterId: string) => void;
  onSortChange: (sort: GameBananaSort) => void;
}

export function BrowseMobileToolbar({
  query,
  selectedFilter,
  sort,
  onQueryChange,
  onSelectFilter,
  onSortChange,
}: BrowseMobileToolbarProps) {
  const { t } = useTranslation();
  const browseFilterOptions = buildBrowseFilterOptions(sort, true, t);

  return (
    <div className="flex w-full min-w-0 items-center gap-[0.5rem]">
      <SearchBar
        value={query}
        placeholder={t("search.modsEnginesWeeks")}
        className="flex-1 min-w-0"
        onChange={onQueryChange}
      />
      <FilterDropdown
        options={browseFilterOptions}
        selectedId={null}
        selectedIds={[selectedFilter || "all", `sort:${sort}`]}
        iconOnly
        className="flex-none"
        onSelect={(option) => {
          if (option.id.startsWith("sort:")) {
            onSortChange(option.id.slice("sort:".length) as GameBananaSort);
          } else {
            onSelectFilter(option.id === "all" ? "" : option.id);
          }
        }}
      />
    </div>
  );
}
