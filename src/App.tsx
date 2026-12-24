import { useEffect } from "react";
import { HashRouter } from "react-router-dom";
import "./root.css";
import { debugService } from "core/native/debug/debugService";
import { useDpiScale } from "features/display/useDpiScale";
import { AppRouter } from "features/navigation/AppRouter";
import "core/i18n";

export function App() {
  useDpiScale();

  useEffect(() => {
    if (!import.meta.env.DEV) return;

    window.weekboxDebug = { run: debugService.runCommand };
    return () => {
      delete window.weekboxDebug;
    };
  }, []);

  return (
    <HashRouter>
      <AppRouter />
    </HashRouter>
  );
}

export default App;
