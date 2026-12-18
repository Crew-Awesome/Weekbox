import { useEffect } from "react";
import "components/styles/theme.css";
import { debugService } from "core/native/debug/debugService";
import { AppShell } from "components/templates/AppShell";

export function App() {
  useEffect(() => {
    if (!import.meta.env.DEV) return;

    window.weekboxDebug = { run: debugService.runCommand };
    return () => {
      delete window.weekboxDebug;
    };
  }, []);

  return <AppShell />;
}

export default App;
