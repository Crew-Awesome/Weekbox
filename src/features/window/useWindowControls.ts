import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { WindowAction, WindowControlSpec } from "core/types/window";
import { windowService } from "core/native/window/windowService";
import { useTranslation } from "react-i18next";

export function useWindowControls() {
  const { t } = useTranslation();
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    let mounted = true;
    let unlisten: (() => void) | undefined;
    void windowService.isMaximized().then((maximized) => {
      if (mounted) setIsMaximized(maximized);
    });
    try {
      void getCurrentWindow().onResized(() => {
        void windowService.isMaximized().then((maximized) => {
          if (mounted) setIsMaximized(maximized);
        });
      }).then((stopListening) => {
        if (!mounted) stopListening();
        else unlisten = stopListening;
      }).catch(() => undefined);
    } catch {
      // The native window API is unavailable in browser previews.
    }

    return () => {
      mounted = false;
      unlisten?.();
    };
  }, []);

  const triggerControl = async (action: WindowAction) => {
    await windowService.runAction(action);
    if (action === "maximize") {
      setIsMaximized(await windowService.isMaximized());
    }
  };

  const controls: WindowControlSpec[] = [
    { action: "minimize", label: t("window.minimize") },
    {
      action: "maximize",
      label: isMaximized ? t("window.restore") : t("window.maximize"),
      isMaximized,
    },
    { action: "close", label: t("common.close") },
  ];

  return {
    controls,
    triggerControl,
  };
}
