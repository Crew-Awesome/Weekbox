import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import type { NavSubItemId } from "core/types/navigation";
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

/*
  Esto nos va a funcionar de maravilla para optimizar el uso de memoria
  y que de esa manera no se recargen vistas ni vuelvan a hacer peticiones
  inecesarias una vez cargadas en la API de los servicios
*/
const KEEP_ALIVE_ROUTES: ReadonlySet<NavSubItemId> = new Set([
  "DISCOVERY",
  "BROWSE",
  "MODS",
  "ENGINES",
  "DOWNLOADS",
  "NEWS",
  "EVENTS",
]);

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
  const [visited, setVisited] = useState<Set<NavSubItemId>>(() =>
    KEEP_ALIVE_ROUTES.has(route as NavSubItemId)
      ? new Set([route as NavSubItemId])
      : new Set(["DISCOVERY"]),
  );

  useEffect(() => {
    if (!KEEP_ALIVE_ROUTES.has(route as NavSubItemId)) return;
    const key = route as NavSubItemId;
    setVisited((prev) => {
      if (prev.has(key)) return prev;
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  }, [route]);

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

  const paneClass = (id: NavSubItemId) =>
    route === id ? "flex min-h-0 flex-1 flex-col" : "hidden";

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
        {visited.has("DISCOVERY") && (
          <div className={paneClass("DISCOVERY")} aria-hidden={route !== "DISCOVERY"}>
            <DiscoveryView
              onNavigateBrowse={(categoryId) => {
                browseState.setSelectedFilter(
                  categoryId !== undefined ? String(categoryId) : null,
                );
                navigate("BROWSE");
              }}
              onSelectMod={openModDetails}
            />
          </div>
        )}
        {visited.has("BROWSE") && (
          <div className={paneClass("BROWSE")} aria-hidden={route !== "BROWSE"}>
            <BrowseView
              query={browseState.query}
              selectedFilter={browseState.selectedFilter}
              sort={browseState.sort}
              onQueryChange={browseState.setQuery}
              onSelectFilter={browseState.setSelectedFilter}
              onSortChange={browseState.setSort}
              onSelectMod={openModDetails}
            />
          </div>
        )}
        {visited.has("MODS") && (
          <div className={paneClass("MODS")} aria-hidden={route !== "MODS"}>
            <ModsView
              onOpenEngines={() => navigate("ENGINES")}
              onOpenDiscover={() => navigate("DISCOVERY")}
              onSelectMod={openModDetails}
            />
          </div>
        )}
        {visited.has("ENGINES") && (
          <div className={paneClass("ENGINES")} aria-hidden={route !== "ENGINES"}>
            <EnginesView />
          </div>
        )}
        {visited.has("DOWNLOADS") && (
          <div className={paneClass("DOWNLOADS")} aria-hidden={route !== "DOWNLOADS"}>
            <DownloadsView />
          </div>
        )}
        {visited.has("NEWS") && (
          <div className={paneClass("NEWS")} aria-hidden={route !== "NEWS"}>
            <NewsView />
          </div>
        )}
        {visited.has("EVENTS") && (
          <div className={paneClass("EVENTS")} aria-hidden={route !== "EVENTS"}>
            <EventsView onSelectMod={openModDetails} />
          </div>
        )}
        <Routes>
          <Route
            path={ROUTE_PATHS.MOD_DETAILS}
            element={<ModDetailsRoute onSelectMod={openModDetails} />}
          />
          <Route path={ROUTE_PATHS.DISCOVERY} element={null} />
          <Route path={ROUTE_PATHS.BROWSE} element={null} />
          <Route path={ROUTE_PATHS.MODS} element={null} />
          <Route path={ROUTE_PATHS.ENGINES} element={null} />
          <Route path={ROUTE_PATHS.DOWNLOADS} element={null} />
          <Route path={ROUTE_PATHS.NEWS} element={null} />
          <Route path={ROUTE_PATHS.EVENTS} element={null} />
          <Route
            path="*"
            element={<Navigate to={ROUTE_PATHS.DISCOVERY} replace />}
          />
        </Routes>
      </Suspense>
    </AppShell>
  );
}
