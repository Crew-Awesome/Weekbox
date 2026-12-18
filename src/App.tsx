import "ui/components/styles/theme.css";
import { DebugConsoleFeature } from "features/debug/DebugConsoleFeature";
import { useDebugShortcut } from "features/debug/useDebugShortcut";
import { AppShell } from "ui/components/templates/AppShell";

function isDebugView(): boolean {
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
