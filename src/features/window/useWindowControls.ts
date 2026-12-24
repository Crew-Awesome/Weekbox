import { useEffect, useState } from "react";
import type { WindowAction, WindowControlSpec } from "core/types/window";
import { windowService } from "core/native/window/windowService";
import { useTranslation } from "react-i18next";

export function useWindowControls() {
  const { t } = useTranslation();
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
