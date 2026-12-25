import { useCallback, useEffect, useState } from "react";
import { useLocation, useMatch, useNavigate } from "react-router-dom";
import type {
  AppRouteId,
  NavPageId,
  NavSubItemId,
} from "core/types/navigation";

export const ROUTE_PATHS = {
  HOME: "/home",
  BROWSE: "/browse",
  MODS: "/mods",
  ENGINES: "/engines",
  DOWNLOADS: "/downloads",
  NEWS: "/news",
  EVENTS: "/events",
  MOD_DETAILS: "/mods/:modId",
} as const satisfies Record<AppRouteId, string>;

const STATIC_PATH_TO_ROUTE = new Map<string, AppRouteId>([
  [ROUTE_PATHS.HOME, "HOME"],
  [ROUTE_PATHS.BROWSE, "BROWSE"],
  [ROUTE_PATHS.MODS, "MODS"],
  [ROUTE_PATHS.ENGINES, "ENGINES"],
  [ROUTE_PATHS.DOWNLOADS, "DOWNLOADS"],
  [ROUTE_PATHS.NEWS, "NEWS"],
  [ROUTE_PATHS.EVENTS, "EVENTS"],
]);

function resolveRouteFromPath(
  pathname: string,
  hasModMatch: boolean,
): AppRouteId {
  if (hasModMatch) return "MOD_DETAILS";
  const normalized = pathname !== "/" ? pathname.replace(/\/+$/, "") : pathname;
  return STATIC_PATH_TO_ROUTE.get(normalized) ?? "HOME";
}

function resolveParentPage(route: AppRouteId): NavPageId {
  if (route === "BROWSE" || route === "HOME" || route === "MOD_DETAILS")
    return "DISCOVER";
  if (route === "MODS" || route === "ENGINES" || route === "DOWNLOADS")
    return "LIBRARY";
  if (route === "NEWS" || route === "EVENTS") return "COMMUNITY";
  return "DISCOVER";
}

function getHistoryIndex(): number {
  const idx: unknown = window.history.state?.idx;
  return typeof idx === "number" ? idx : 0;
}

function scrollRouteToTop(route: AppRouteId): void {
  const pane = document.querySelector<HTMLElement>(
    `[data-route-pane="${route}"]`,
  );
  if (!pane) return;

  const scrollables = [pane, ...pane.querySelectorAll<HTMLElement>("*")].filter(
    (element) => {
      const style = window.getComputedStyle(element);
      return (
        element.scrollHeight > element.clientHeight + 1 &&
        /(auto|scroll|overlay)/.test(style.overflowY)
      );
    },
  );
  for (const element of scrollables) element.scrollTo({ top: 0 });
}

export function useAppNavigation() {
  const location = useLocation();
  const routerNavigate = useNavigate();
  const modMatch = useMatch(ROUTE_PATHS.MOD_DETAILS);
  const [maxHistoryIndex, setMaxHistoryIndex] = useState(getHistoryIndex);

  const historyIndex = getHistoryIndex();
  useEffect(() => {
    setMaxHistoryIndex((current) =>
      historyIndex > current ? historyIndex : current,
    );
  }, [location.key, historyIndex]);

  const parsedModId = modMatch?.params.modId
    ? Number(modMatch.params.modId)
    : undefined;
  const modId =
    parsedModId && Number.isSafeInteger(parsedModId) && parsedModId > 0
      ? parsedModId
      : undefined;

  const route = resolveRouteFromPath(location.pathname, Boolean(modId));
  const activePage = resolveParentPage(route);
  const activeSubItem: NavSubItemId | null =
    route === "MOD_DETAILS" ? "BROWSE" : route;

  const navigate = useCallback(
    (nextRoute: AppRouteId, nextModId?: number) => {
      if (
        nextRoute === route &&
        (nextRoute !== "MOD_DETAILS" || nextModId === modId)
      ) {
        scrollRouteToTop(route);
        return;
      }
      if (nextRoute === "MOD_DETAILS" && nextModId) {
        routerNavigate(`/mods/${nextModId}`);
        return;
      }
      routerNavigate(ROUTE_PATHS[nextRoute]);
    },
    [modId, route, routerNavigate],
  );

  const goBack = useCallback(() => {
    if (getHistoryIndex() > 0) routerNavigate(-1);
  }, [routerNavigate]);

  const goForward = useCallback(() => {
    if (getHistoryIndex() < maxHistoryIndex) routerNavigate(1);
  }, [maxHistoryIndex, routerNavigate]);

  return {
    route,
    modId,
    activePage,
    activeSubItem,
    canGoBack: historyIndex > 0,
    canGoForward: historyIndex < maxHistoryIndex,
    navigate,
    goBack,
    goForward,
  };
}
