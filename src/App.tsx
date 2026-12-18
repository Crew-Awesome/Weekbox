import { useEffect, useState } from "react";
import "./root.css";
import type { AppRouteId, NavPageId } from "core/types/navigation";
import { debugService } from "core/native/debug/debugService";
import { BrowseView } from "features/browse/BrowseView";
import { EventsView } from "features/community/events/EventsView";
import { NewsView } from "features/community/news/NewsView";
import { useDpiScale } from "features/display/useDpiScale";
import { EnginesView } from "features/library/engines/EnginesView";
import { ModsView } from "features/library/mods/ModsView";
import { AppShell } from "components/templates/AppShell";

function resolveParentPage(route: AppRouteId): NavPageId {
  if (route === "MODS" || route === "ENGINES") return "LIBRARY";
  if (route === "NEWS" || route === "EVENTS") return "COMMUNITY";
  return "BROWSE";
}

function renderRoute(route: AppRouteId) {
  if (route === "MODS") return <ModsView />;
  if (route === "ENGINES") return <EnginesView />;
  if (route === "NEWS") return <NewsView />;
  if (route === "EVENTS") return <EventsView />;
  return <BrowseView />;
}

export function App() {
  useDpiScale();
  const [route, setRoute] = useState<AppRouteId>("BROWSE");

  useEffect(() => {
    if (!import.meta.env.DEV) return;

    window.weekboxDebug = { run: debugService.runCommand };
    return () => {
      delete window.weekboxDebug;
    };
  }, []);

  const activePage = resolveParentPage(route);
  const activeSubItem = route === "BROWSE" ? null : route;

  return (
    <AppShell
      activePage={activePage}
      activeSubItem={activeSubItem}
      onNavigate={setRoute}
    >
      {renderRoute(route)}
    </AppShell>
  );
}

export default App;
