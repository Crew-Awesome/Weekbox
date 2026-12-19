import { useEffect, useState } from "react";
import "./root.css";
import { mobile } from "core/native/display/device";
import { debugService } from "core/native/debug/debugService";
import type { AppRouteId, NavPageId } from "core/types/navigation";
import { BROWSE_FILTER_OPTIONS } from "features/browse/browseFilters";
import { BrowseView } from "features/browse/BrowseView";
import { EventsView } from "features/community/events/EventsView";
import { NewsView } from "features/community/news/NewsView";
import { useDpiScale } from "features/display/useDpiScale";
import { EnginesView } from "features/library/engines/EnginesView";
import { ModsView } from "features/library/mods/ModsView";
import { SearchBar } from "components/molecules/SearchBar";
import { FilterDropdown } from "components/organisms/FilterDropdown";
import { AppShell } from "components/templates/AppShell";

function resolveParentPage(route: AppRouteId): NavPageId {
  if (route === "MODS" || route === "ENGINES") return "LIBRARY";
  if (route === "NEWS" || route === "EVENTS") return "COMMUNITY";
  return "BROWSE";
}

export function App() {
  useDpiScale();
  const [route, setRoute] = useState<AppRouteId>("BROWSE");
  const [browseQuery, setBrowseQuery] = useState("");
  const [browseFilter, setBrowseFilter] = useState<string | null>(null);

  useEffect(() => {
    if (!import.meta.env.DEV) return;

    window.weekboxDebug = { run: debugService.runCommand };
    return () => {
      delete window.weekboxDebug;
    };
  }, []);

  const activePage = resolveParentPage(route);
  const activeSubItem = route === "BROWSE" ? null : route;

  const mobileBrowseToolbar = mobile ? (
    <>
      <SearchBar
        value={browseQuery}
        placeholder="Search..."
        className="flex-1 min-w-0 max-sm:h-[2.5rem] max-sm:px-[0.75rem]"
        onChange={setBrowseQuery}
      />
      <FilterDropdown
        options={BROWSE_FILTER_OPTIONS}
        selectedId={browseFilter}
        onSelect={(option) => setBrowseFilter(option.id)}
      />
    </>
  ) : undefined;

  return (
    <AppShell
      activePage={activePage}
      activeSubItem={activeSubItem}
      mobileToolbar={mobileBrowseToolbar}
      onNavigate={setRoute}
    >
      {route === "MODS" ? (
        <ModsView />
      ) : route === "ENGINES" ? (
        <EnginesView />
      ) : route === "NEWS" ? (
        <NewsView />
      ) : route === "EVENTS" ? (
        <EventsView />
      ) : (
        <BrowseView
          query={browseQuery}
          selectedFilter={browseFilter}
          onQueryChange={setBrowseQuery}
          onSelectFilter={setBrowseFilter}
        />
      )}
    </AppShell>
  );
}

export default App;
