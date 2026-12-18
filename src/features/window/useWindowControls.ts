import { useEffect, useState } from "react";
import type { WindowAction, WindowControlSpec } from "core/types/window";
import { windowService } from "core/native/window/windowService";

export function useWindowControls() {
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    let mounted = true;
    void windowService.isMaximized().then((maximized) => {
      if (mounted) setIsMaximized(maximized);
    });

    return () => {
      mounted = false;
    };
  }, []);

  const triggerControl = async (action: WindowAction) => {
    await windowService.runAction(action);
    if (action === "maximize") {
      setIsMaximized(await windowService.isMaximized());
    }
  };

  const controls: WindowControlSpec[] = [
    { action: "minimize", label: "Minimize" },
    {
      action: "maximize",
      label: isMaximized ? "Restore" : "Maximize",
      isMaximized,
    },
    { action: "close", label: "Close" },
  ];

  return {
    controls,
    triggerControl,
  };
}
