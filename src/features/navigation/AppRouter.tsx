import { Navigate, Route, Routes } from "react-router-dom";
import { BrowseMobileToolbar } from "features/browse/BrowseMobileToolbar";
import { BrowseView } from "features/browse/BrowseView";
import { DiscoveryView } from "features/browse/DiscoveryView";
import { ModDetailsView } from "features/browse/mod-details/ModDetailsView";
import { useBrowseState } from "features/browse/useBrowseState";
import { EventsView } from "features/community/events/EventsView";
import { NewsView } from "features/community/news/NewsView";
import { useIsMobile } from "features/display/useIsMobile";
import { DownloadsView } from "features/downloads/DownloadsView";
import { useDownloadSounds } from "features/downloads/useDownloadSounds";
import { EnginesView } from "features/library/engines/EnginesView";
import { ModsView } from "features/library/mods/ModsView";
import {
  ROUTE_PATHS,
  useAppNavigation,
} from "features/navigation/useAppNavigation";
import { AppShell } from "components/templates/AppShell";

function ModDetailsRoute({
  onSelectMod,
}: {
  onSelectMod: (modId: number) => void;
}) {
  const { modId } = useAppNavigation();
  if (!modId) {
    return <Navigate to={ROUTE_PATHS.BROWSE} replace />;
  }
  return <ModDetailsView modId={modId} onSelectMod={onSelectMod} />;
}

export function AppRouter() {
  useDownloadSounds();
  const isMobile = useIsMobile();
  const {
    route,
    activePage,
    activeSubItem,
    navigate,
    canGoBack,
    canGoForward,
    goBack,
    goForward,
  } = useAppNavigation();
  const browseState = useBrowseState();

  const openModDetails = (nextModId: number) => {
    if (!Number.isSafeInteger(nextModId) || nextModId <= 0) return;
    navigate("MOD_DETAILS", nextModId);
  };

  const mobileToolbar =
    isMobile && route === "BROWSE" ? (
      <BrowseMobileToolbar
        query={browseState.query}
        selectedFilter={browseState.selectedFilter}
        sort={browseState.sort}
        onQueryChange={browseState.setQuery}
        onSelectFilter={browseState.setSelectedFilter}
        onSortChange={browseState.setSort}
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
      <Routes>
        <Route
          path={ROUTE_PATHS.DISCOVERY}
          element={
            <DiscoveryView
              onNavigateBrowse={(categoryId) => {
                browseState.setSelectedFilter(
                  categoryId !== undefined ? String(categoryId) : null,
                );
                navigate("BROWSE");
              }}
              onSelectMod={openModDetails}
            />
          }
        />
        <Route
          path={ROUTE_PATHS.BROWSE}
          element={
            <BrowseView
              query={browseState.query}
              selectedFilter={browseState.selectedFilter}
              sort={browseState.sort}
              onQueryChange={browseState.setQuery}
              onSelectFilter={browseState.setSelectedFilter}
              onSortChange={browseState.setSort}
              onSelectMod={openModDetails}
            />
          }
        />
        <Route
          path={ROUTE_PATHS.MODS}
          element={
            <ModsView
              onOpenEngines={() => navigate("ENGINES")}
              onOpenDiscover={() => navigate("DISCOVERY")}
              onSelectMod={openModDetails}
            />
          }
        />
        <Route path={ROUTE_PATHS.ENGINES} element={<EnginesView />} />
        <Route path={ROUTE_PATHS.DOWNLOADS} element={<DownloadsView />} />
        <Route path={ROUTE_PATHS.NEWS} element={<NewsView />} />
        <Route
          path={ROUTE_PATHS.EVENTS}
          element={<EventsView onSelectMod={openModDetails} />}
        />
        <Route
          path={ROUTE_PATHS.MOD_DETAILS}
          element={<ModDetailsRoute onSelectMod={openModDetails} />}
        />
        <Route
          path="*"
          element={<Navigate to={ROUTE_PATHS.DISCOVERY} replace />}
        />
      </Routes>
    </AppShell>
  );
}
