import { Suspense, lazy, useCallback } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { BrowseMobileToolbar } from "features/browse/BrowseMobileToolbar";
import { DiscoveryView } from "features/browse/DiscoveryView";
import { useBrowseState } from "features/browse/useBrowseState";
import { useIsMobile } from "features/display/useIsMobile";
import { useDownloadSounds } from "features/downloads/useDownloadSounds";
import {
  ROUTE_PATHS,
  useAppNavigation,
} from "features/navigation/useAppNavigation";
import { AppShell } from "components/templates/AppShell";

const BrowseView = lazy(() =>
  import("features/browse/BrowseView").then((module) => ({
    default: module.BrowseView,
  })),
);
const ModDetailsView = lazy(() =>
  import("features/browse/mod-details/ModDetailsView").then((module) => ({
    default: module.ModDetailsView,
  })),
);
const EventsView = lazy(() =>
  import("features/community/events/EventsView").then((module) => ({
    default: module.EventsView,
  })),
);
const NewsView = lazy(() =>
  import("features/community/news/NewsView").then((module) => ({
    default: module.NewsView,
  })),
);
const DownloadsView = lazy(() =>
  import("features/downloads/DownloadsView").then((module) => ({
    default: module.DownloadsView,
  })),
);
const EnginesView = lazy(() =>
  import("features/library/engines/EnginesView").then((module) => ({
    default: module.EnginesView,
  })),
);
const ModsView = lazy(() =>
  import("features/library/mods/ModsView").then((module) => ({
    default: module.ModsView,
  })),
);

function RouteFallback() {
  return (
    <div
      className="flex min-h-0 flex-1 items-center justify-center p-[1.5rem] text-[0.875rem] text-[var(--wb-text-muted)]"
      role="status"
    >
      Loading…
    </div>
  );
}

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

  const openModDetails = useCallback(
    (nextModId: number) => {
      if (!Number.isSafeInteger(nextModId) || nextModId <= 0) return;
      navigate("MOD_DETAILS", nextModId);
    },
    [navigate],
  );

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
      <Suspense fallback={<RouteFallback />}>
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
      </Suspense>
    </AppShell>
  );
}
