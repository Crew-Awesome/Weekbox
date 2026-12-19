import { useState } from "react";
import type { AppRouteId, NavPageId, NavSubItemId } from "core/types/navigation";

function resolveParentPage(route: AppRouteId): NavPageId {
  if (route === "MODS" || route === "ENGINES") return "LIBRARY";
  if (route === "NEWS" || route === "EVENTS") return "COMMUNITY";
  return "BROWSE";
}

export function useAppNavigation() {
  const [route, setRoute] = useState<AppRouteId>("BROWSE");
  const activePage = resolveParentPage(route);
  const activeSubItem: NavSubItemId | null = route === "BROWSE" ? null : route;

  return {
    route,
    activePage,
    activeSubItem,
    navigate: setRoute,
  };
}
