import { BrowseMobileToolbar } from "features/browse/BrowseMobileToolbar";
import { BrowseAllView } from "features/browse/BrowseAllView";
import { BrowseView } from "features/browse/BrowseView";
import { useBrowseState } from "features/browse/useBrowseState";
import { EventsView } from "features/community/events/EventsView";
import { NewsView } from "features/community/news/NewsView";
import { useIsMobile } from "features/display/useIsMobile";
import { EnginesView } from "features/library/engines/EnginesView";
import { ModsView } from "features/library/mods/ModsView";
import { useAppNavigation } from "features/navigation/useAppNavigation";
import { AppShell } from "components/templates/AppShell";

export function AppRouter() {
  const isMobile = useIsMobile();
  const { route, activePage, activeSubItem, navigate } = useAppNavigation();
  const browseState = useBrowseState();

  const mobileToolbar =
    isMobile && (route === "BROWSE" || route === "DISCOVERY") ? (
      <BrowseMobileToolbar
        query={browseState.query}
        selectedFilter={browseState.selectedFilter}
        onQueryChange={browseState.setQuery}
        onSelectFilter={browseState.setSelectedFilter}
      />
    ) : undefined;

  return (
    <AppShell
      activePage={activePage}
      activeSubItem={activeSubItem}
      mobileToolbar={mobileToolbar}
      onNavigate={navigate}
    >
      {route === "BROWSE" ? (
        <BrowseAllView
          query={browseState.query}
          onQueryChange={browseState.setQuery}
        />
      ) : route === "MODS" ? (
        <ModsView />
      ) : route === "ENGINES" ? (
        <EnginesView />
      ) : route === "NEWS" ? (
        <NewsView />
      ) : route === "EVENTS" ? (
        <EventsView />
      ) : route === "DISCOVERY" ? (
        <BrowseView
          query={browseState.query}
          selectedFilter={browseState.selectedFilter}
          onQueryChange={browseState.setQuery}
          onSelectFilter={browseState.setSelectedFilter}
        />
      ) : (
        <BrowseView
          query={browseState.query}
          selectedFilter={browseState.selectedFilter}
          onQueryChange={browseState.setQuery}
          onSelectFilter={browseState.setSelectedFilter}
        />
      )}
    </AppShell>
  );
}
