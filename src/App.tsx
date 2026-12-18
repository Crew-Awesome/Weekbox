import "ui/components/styles/theme.css";
import { DebugConsoleFeature } from "features/debug/DebugConsoleFeature";
import { useDebugShortcut } from "features/debug/useDebugShortcut";
import { AppShell } from "ui/components/templates/AppShell";

function isDebugView(): boolean {
  const flagged = (window as unknown as { __WEEKBOX_VIEW__?: string }).__WEEKBOX_VIEW__;
  if (flagged === "debug") return true;
  const params = new URLSearchParams(window.location.search);
  return params.get("view") === "debug";
}

function MainShell() {
  useDebugShortcut();
  return <AppShell />;
}

export function App() {
  return isDebugView() ? <DebugConsoleFeature /> : <MainShell />;
}

export default App;
