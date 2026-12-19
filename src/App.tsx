import { useEffect } from "react";
import "./root.css";
import { debugService } from "core/native/debug/debugService";
import { useDpiScale } from "features/display/useDpiScale";
import { AppRouter } from "features/navigation/AppRouter";

export function App() {
  useDpiScale();

  useEffect(() => {
    if (!import.meta.env.DEV) return;

    window.weekboxDebug = { run: debugService.runCommand };
    return () => {
      delete window.weekboxDebug;
    };
  }, []);

  return <AppRouter />;
}

export default App;
