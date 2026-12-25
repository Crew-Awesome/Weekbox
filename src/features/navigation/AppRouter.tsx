import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { useTranslation } from "react-i18next";
import { Navigate, Route, Routes } from "react-router-dom";
import type { NavSubItemId } from "core/types/navigation";
import {
  DiscoveryView,
  extractGameBananaModId,
} from "features/browse/DiscoveryView";
import type { ModDetailsTab } from "features/browse/mod-details/ModDetailsTabs";
import { useBrowseState } from "features/browse/useBrowseState";
import { useIsMobile } from "features/display/useIsMobile";
import { useDownloadSounds } from "features/downloads/useDownloadSounds";
import { useCarouselAutoPlaySetting } from "features/settings/useCarouselAutoPlaySetting";
import type { LibraryTab } from "features/library/mods/ModsView";
import { MobileTopbarContent } from "features/navigation/MobileTopbarContent";
import {
  ROUTE_PATHS,
  useAppNavigation,
} from "features/navigation/useAppNavigation";
import { useDeepLinks } from "features/navigation/useDeepLinks";
import { AppShell } from "components/templates/AppShell";
import { FirstRunSetup } from "features/setup/FirstRunSetup";
import { UpdateNotification } from "features/updates/UpdateNotification";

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

const KEEP_ALIVE_ROUTES: ReadonlySet<NavSubItemId> = new Set([
  "HOME",
  "BROWSE",
  "MODS",
  "ENGINES",
  "DOWNLOADS",
  "NEWS",
]);

function RouteFallback() {
  const { t } = useTranslation();
  return (
    <div
      className="flex min-h-0 flex-1 items-center justify-center p-[1.5rem] text-[0.875rem] text-[var(--wb-text-muted)]"
      role="status"
    >
      {t("common.loading")}
    </div>
  );
}

function ModDetailsRoute({
  activeTab,
  onTabChange,
  onSelectMod,
}: {
  activeTab: ModDetailsTab;
  onTabChange: (tab: ModDetailsTab) => void;
  onSelectMod: (modId: number) => void;
}) {
  const { modId } = useAppNavigation();
  if (!modId) {
    return <Navigate to={ROUTE_PATHS.BROWSE} replace />;
  }
  return (
    <ModDetailsView
      modId={modId}
      activeTab={activeTab}
      onTabChange={onTabChange}
      onSelectMod={onSelectMod}
    />
  );
}

export function AppRouter() {
  const { t } = useTranslation();
  const [setupState, setSetupState] = useState<"checking" | "setup" | "ready">(
    "checking",
  );
  const [enteredFromSetup, setEnteredFromSetup] = useState(false);
  useEffect(() => {
    if (!isTauri()) {
      setSetupState("ready");
      return;
    }
    let active = true;
    void invoke<boolean>("get_setup_is_fresh")
      .then((fresh) => {
        if (active) setSetupState(fresh ? "setup" : "ready");
      })
      .catch(() => {
        if (active) setSetupState("ready");
      });
    return () => {
      active = false;
    };
  }, []);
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
  const [homeQuery, setHomeQuery] = useState("");
  const [engineSearch, setEngineSearch] = useState("");
  const [modsTab, setModsTab] = useState<LibraryTab>("Mods");
  const [modsHasFavorites, setModsHasFavorites] = useState(false);
  const [modDetailsTab, setModDetailsTab] = useState<ModDetailsTab>("overview");
  const [downloadArtwork, setDownloadArtwork] = useState<string | undefined>(
    undefined,
  );
  const [carouselAutoPlay, setCarouselAutoPlay] = useCarouselAutoPlaySetting();
  const completeSetup = useCallback(
    (carouselEnabled: boolean) => {
      setCarouselAutoPlay(carouselEnabled);
      setEnteredFromSetup(true);
      setSetupState("ready");
    },
    [setCarouselAutoPlay],
  );
  const [visited, setVisited] = useState<Set<NavSubItemId>>(() =>
    KEEP_ALIVE_ROUTES.has(route as NavSubItemId)
      ? new Set([route as NavSubItemId])
      : new Set(["HOME"]),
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

  useDeepLinks(openModDetails);

  const handleHomeSearchChange = useCallback(
    (value: string) => {
      const linkedModId = extractGameBananaModId(value);
      if (linkedModId) {
        setHomeQuery("");
        openModDetails(linkedModId);
        return;
      }
      setHomeQuery(value);
    },
    [openModDetails],
  );

  const mobileToolbar = isMobile ? (
    <MobileTopbarContent
      route={route}
      homeQuery={homeQuery}
      onHomeQueryChange={handleHomeSearchChange}
      browseQuery={browseState.query}
      browseFilter={browseState.selectedFilter}
      browseSort={browseState.sort}
      onBrowseQueryChange={browseState.setQuery}
      onBrowseFilterChange={browseState.setSelectedFilter}
      onBrowseSortChange={browseState.setSort}
      modsTab={modsTab}
      modsHasFavorites={modsHasFavorites}
      onModsTabChange={setModsTab}
      engineSearch={engineSearch}
      onEngineSearchChange={setEngineSearch}
      modDetailsTab={modDetailsTab}
      onModDetailsTabChange={setModDetailsTab}
    />
  ) : undefined;

  const mobileBackgroundImage =
    isMobile && route === "DOWNLOADS" ? downloadArtwork : undefined;

  const paneClass = (id: NavSubItemId) =>
    route === id ? "flex min-h-0 flex-1 flex-col" : "hidden";

  if (setupState === "checking") {
    return (
      <div
        className="grid h-full place-items-center text-sm text-[var(--wb-text-muted)]"
        role="status"
      >
        {t("common.loading")}
      </div>
    );
  }
  if (setupState === "setup")
    return <FirstRunSetup onComplete={completeSetup} />;

  return (
    <div className={enteredFromSetup ? "h-full wb-app-after-setup" : "h-full"}>
      <AppShell
        activePage={activePage}
        activeSubItem={activeSubItem}
        mobileToolbar={mobileToolbar}
        mobileBackgroundImage={mobileBackgroundImage}
        onNavigate={navigate}
        canGoBack={canGoBack}
        canGoForward={canGoForward}
        onGoBack={goBack}
        onGoForward={goForward}
        carouselAutoPlay={carouselAutoPlay}
        onToggleCarouselAutoPlay={setCarouselAutoPlay}
      >
        <Suspense fallback={<RouteFallback />}>
          {visited.has("HOME") && (
            <div data-route-pane="HOME" className={paneClass("HOME")} aria-hidden={route !== "HOME"}>
              <DiscoveryView
                query={homeQuery}
                onQueryChange={setHomeQuery}
                carouselAutoPlay={carouselAutoPlay && route === "HOME"}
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
            <div
              data-route-pane="BROWSE"
              className={paneClass("BROWSE")}
              aria-hidden={route !== "BROWSE"}
            >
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
            <div data-route-pane="MODS" className={paneClass("MODS")} aria-hidden={route !== "MODS"}>
              <ModsView
                activeTab={modsTab}
                onTabChange={setModsTab}
                onHasFavoritesChange={setModsHasFavorites}
                onOpenEngines={() => navigate("ENGINES")}
                onOpenDiscover={() => navigate("HOME")}
                onSelectMod={openModDetails}
              />
            </div>
          )}
          {visited.has("ENGINES") && (
            <div
              data-route-pane="ENGINES"
              className={paneClass("ENGINES")}
              aria-hidden={route !== "ENGINES"}
            >
              <EnginesView
                search={engineSearch}
                onSearchChange={setEngineSearch}
              />
            </div>
          )}
          {visited.has("DOWNLOADS") && (
            <div
              data-route-pane="DOWNLOADS"
              className={paneClass("DOWNLOADS")}
              aria-hidden={route !== "DOWNLOADS"}
            >
              <DownloadsView onActiveArtworkChange={setDownloadArtwork} />
            </div>
          )}
          {visited.has("NEWS") && (
            <div data-route-pane="NEWS" className={paneClass("NEWS")} aria-hidden={route !== "NEWS"}>
              <NewsView />
            </div>
          )}
          <Routes>
            <Route
              path={ROUTE_PATHS.MOD_DETAILS}
              element={
                <div data-route-pane="MOD_DETAILS" className="flex min-h-0 flex-1 flex-col">
                <ModDetailsRoute
                  activeTab={modDetailsTab}
                  onTabChange={setModDetailsTab}
                  onSelectMod={openModDetails}
                />
                </div>
              }
            />
            <Route path={ROUTE_PATHS.HOME} element={null} />
            <Route path={ROUTE_PATHS.BROWSE} element={null} />
            <Route path={ROUTE_PATHS.MODS} element={null} />
            <Route path={ROUTE_PATHS.ENGINES} element={null} />
            <Route path={ROUTE_PATHS.DOWNLOADS} element={null} />
            <Route path={ROUTE_PATHS.NEWS} element={null} />
            <Route
              path={ROUTE_PATHS.EVENTS}
              element={<Navigate to={ROUTE_PATHS.HOME} replace />}
            />
            <Route
              path="*"
              element={<Navigate to={ROUTE_PATHS.HOME} replace />}
            />
          </Routes>
        </Suspense>
        <UpdateNotification />
      </AppShell>
    </div>
  );
}
