import { useCallback, useState } from "react";
import type { AppRouteId, NavPageId, NavSubItemId } from "core/types/navigation";

interface RouteEntry {
  route: AppRouteId;
  modId?: number;
}

interface NavigationHistory {
  entries: RouteEntry[];
  index: number;
}

function resolveParentPage(route: AppRouteId): NavPageId {
  if (route === "BROWSE" || route === "DISCOVERY" || route === "MOD_DETAILS") return "DISCOVER";
  if (route === "MODS" || route === "ENGINES" || route === "DOWNLOADS") return "LIBRARY";
  if (route === "NEWS" || route === "EVENTS") return "COMMUNITY";
  return "DISCOVER";
}

export function useAppNavigation() {
  const [history, setHistory] = useState<NavigationHistory>({
    entries: [{ route: "DISCOVERY" }],
    index: 0,
  });
  const currentEntry = history.entries[history.index];
  const route = currentEntry.route;
  const activePage = resolveParentPage(route);
  const activeSubItem: NavSubItemId | null = route === "MOD_DETAILS" ? "BROWSE" : route;

  const navigate = useCallback((nextRoute: AppRouteId, modId?: number) => {
    setHistory((current) => {
      const currentEntry = current.entries[current.index];
      if (currentEntry.route === nextRoute && currentEntry.modId === modId) return current;
      const entries = current.entries.slice(0, current.index + 1);
      entries.push({ route: nextRoute, modId });
      return { entries, index: entries.length - 1 };
    });
  }, []);

  const goBack = useCallback(() => {
    setHistory((current) => ({ ...current, index: Math.max(0, current.index - 1) }));
  }, []);

  const goForward = useCallback(() => {
    setHistory((current) => ({ ...current, index: Math.min(current.entries.length - 1, current.index + 1) }));
  }, []);

  return {
    route,
    modId: currentEntry.modId,
    activePage,
    activeSubItem,
    canGoBack: history.index > 0,
    canGoForward: history.index < history.entries.length - 1,
    navigate,
    goBack,
    goForward,
  };
}
