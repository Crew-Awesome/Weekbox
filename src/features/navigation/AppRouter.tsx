import { BrowseMobileToolbar } from "features/browse/BrowseMobileToolbar";
import { BrowseAllView } from "features/browse/BrowseAllView";
import { BrowseView } from "features/browse/BrowseView";
import { ModDetailsView } from "features/browse/ModDetailsView";
import { useBrowseState } from "features/browse/useBrowseState";
import { EventsView } from "features/community/events/EventsView";
import { NewsView } from "features/community/news/NewsView";
import { useIsMobile } from "features/display/useIsMobile";
import { EnginesView } from "features/library/engines/EnginesView";
import { DownloadsView } from "features/downloads/DownloadsView";
import { useDownloadSounds } from "features/downloads/useDownloadSounds";
import { ModsView } from "features/library/mods/ModsView";
import { useAppNavigation } from "features/navigation/useAppNavigation";
import { AppShell } from "components/templates/AppShell";

export function AppRouter() {
  useDownloadSounds();
  const isMobile = useIsMobile();
  const {
    route,
    modId,
    activePage,
    activeSubItem,
    navigate,
    canGoBack,
    canGoForward,
    goBack,
    goForward,
  } = useAppNavigation();
  const browseState = useBrowseState();

  const mobileToolbar =
    isMobile && route === "BROWSE" ? (
      <BrowseMobileToolbar
        query={browseState.query}
        onQueryChange={browseState.setQuery}
      />
    ) : undefined;

  return (
    <AppShell
      activePage={activePage}
      activeSubItem={activeSubItem}
      mobileToolbar={mobileToolbar}
      onNavigate={navigate}
      canGoBack={canGoBack}
      canGoForward={canGoForward}
      onGoBack={goBack}
      onGoForward={goForward}
    >
      {route === "BROWSE" ? (
        <BrowseAllView
          query={browseState.query}
          selectedFilter={browseState.selectedFilter}
          onQueryChange={browseState.setQuery}
          onSelectFilter={browseState.setSelectedFilter}
          onSelectMod={(modId) => {
            if (!Number.isSafeInteger(modId) || modId <= 0) return;
            navigate("MOD_DETAILS", modId);
          }}
        />
      ) : route === "MODS" ? (
        <ModsView onOpenEngines={() => navigate("ENGINES")} />
      ) : route === "ENGINES" ? (
        <EnginesView />
      ) : route === "DOWNLOADS" ? (
        <DownloadsView />
      ) : route === "NEWS" ? (
        <NewsView />
      ) : route === "EVENTS" ? (
        <EventsView onSelectMod={(selectedModId) => navigate("MOD_DETAILS", selectedModId)} />
      ) : route === "DISCOVERY" ? (
        <BrowseView
          onNavigateBrowse={() => navigate("BROWSE")}
          onSelectMod={(modId) => {
            if (!Number.isSafeInteger(modId) || modId <= 0) return;
            navigate("MOD_DETAILS", modId);
          }}
        />
      ) : route === "MOD_DETAILS" && modId ? (
        <ModDetailsView modId={modId} onSelectMod={(nextModId) => navigate("MOD_DETAILS", nextModId)} />
      ) : null}
    </AppShell>
  );
}
