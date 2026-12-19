import { useState } from "react";
import type { AppRouteId, NavPageId, NavSubItemId } from "core/types/navigation";

function resolveParentPage(route: AppRouteId): NavPageId {
  if (route === "BROWSE" || route === "DISCOVERY") return "DISCOVER";
  if (route === "MODS" || route === "ENGINES") return "LIBRARY";
  if (route === "NEWS" || route === "EVENTS") return "COMMUNITY";
  return "DISCOVER";
}

export function useAppNavigation() {
  const [route, setRoute] = useState<AppRouteId>("DISCOVERY");
  const activePage = resolveParentPage(route);
  const activeSubItem: NavSubItemId | null = route;

  return {
    route,
    activePage,
    activeSubItem,
    navigate: setRoute,
  };
}
