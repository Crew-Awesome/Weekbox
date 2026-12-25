import type { GameBananaSort } from "core/native/gamebanana/gamebananaService";
import type { AppRouteId } from "core/types/navigation";
import { BrowseMobileToolbar } from "features/browse/BrowseMobileToolbar";
import {
  ModDetailsTabs,
  type ModDetailsTab,
} from "features/browse/mod-details/ModDetailsTabs";
import type { LibraryTab } from "features/library/mods/ModsView";
import { UiIcon } from "components/atoms/UiIcon";
import { BoxedSearchBar } from "components/molecules/BoxedSearchBar";
import { useTranslation } from "react-i18next";

interface MobileTopbarContentProps {
  route: AppRouteId;
  homeQuery: string;
  onHomeQueryChange: (value: string) => void;
  browseQuery: string;
  browseFilter: string | null;
  browseSort: GameBananaSort;
  onBrowseQueryChange: (value: string) => void;
  onBrowseFilterChange: (filterId: string) => void;
  onBrowseSortChange: (sort: GameBananaSort) => void;
  modsTab: LibraryTab;
  modsHasFavorites: boolean;
  onModsTabChange: (tab: LibraryTab) => void;
  engineSearch: string;
  onEngineSearchChange: (value: string) => void;
  modDetailsTab: ModDetailsTab;
  onModDetailsTabChange: (tab: ModDetailsTab) => void;
}

export function MobileTopbarContent({
  route,
  homeQuery,
  onHomeQueryChange,
  browseQuery,
  browseFilter,
  browseSort,
  onBrowseQueryChange,
  onBrowseFilterChange,
  onBrowseSortChange,
  modsTab,
  modsHasFavorites,
  onModsTabChange,
  engineSearch,
  onEngineSearchChange,
  modDetailsTab,
  onModDetailsTabChange,
}: MobileTopbarContentProps) {
  const { t } = useTranslation();
  if (route === "HOME") {
    return (
      <BoxedSearchBar
        value={homeQuery}
        placeholder={t("search.modsAndLink")}
        className="w-full"
        onChange={onHomeQueryChange}
      />
    );
  }

  if (route === "BROWSE") {
    return (
      <BrowseMobileToolbar
        query={browseQuery}
        selectedFilter={browseFilter}
        sort={browseSort}
        onQueryChange={onBrowseQueryChange}
        onSelectFilter={onBrowseFilterChange}
        onSortChange={onBrowseSortChange}
      />
    );
  }

  if (route === "MODS") {
    const visibleTabs: LibraryTab[] = modsHasFavorites
      ? ["Mods", "Favorites", "Collections"]
      : ["Mods", "Collections"];

    return (
      <div
        className="flex min-w-0 flex-1 items-center justify-end gap-[0.25rem]"
        role="tablist"
        aria-label={t("nav.librarySections")}
      >
        {visibleTabs.map((tab) => {
          const selected = modsTab === tab;
          return (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => onModsTabChange(tab)}
              className={`inline-flex items-center gap-[0.3rem] border-0 border-b-2 bg-transparent px-[0.5rem] py-[0.35rem] text-[0.75rem] leading-none tracking-[0.04em] whitespace-nowrap transition-colors ${
                selected
                  ? "border-[var(--wb-accent)] text-[var(--wb-accent)]"
                  : "border-transparent text-[var(--wb-text-muted)]"
              }`}
            >
              <UiIcon
                name={tab.toLowerCase() as "mods" | "favorites" | "collections"}
                className="h-[0.875rem] w-[0.875rem]"
              />
              {t(`library.${tab.toLowerCase()}Tab`)}
            </button>
          );
        })}
      </div>
    );
  }

  if (route === "ENGINES") {
    return (
      <BoxedSearchBar
        value={engineSearch}
        placeholder={t("search.engines")}
        className="w-full"
        onChange={onEngineSearchChange}
      />
    );
  }

  if (route === "DOWNLOADS") {
    return (
      <div className="flex flex-1 items-center justify-end gap-[0.75rem] text-[0.6875rem] uppercase tracking-[0.04em] text-[var(--wb-text-topbar)]">
        <span className="inline-flex items-center">
          <i className="mr-[0.25rem] inline-block h-[0.4375rem] w-[0.4375rem] rounded-full bg-[var(--wb-accent)]" />
          {t("downloads.network")}
        </span>
        <span className="inline-flex items-center">
          <i className="mr-[0.25rem] inline-block h-[0.4375rem] w-[0.4375rem] rounded-full bg-[var(--wb-accent-muted)]" />
          {t("downloads.storage")}
        </span>
      </div>
    );
  }

  if (route === "MOD_DETAILS") {
    return (
      <ModDetailsTabs
        activeTab={modDetailsTab}
        onTabChange={onModDetailsTabChange}
        compact
      />
    );
  }

  return null;
}
