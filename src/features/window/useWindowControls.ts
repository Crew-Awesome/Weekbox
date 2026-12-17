import type { WindowAction, WindowControlSpec } from "core/types/window";
import { windowService } from "native/window/windowService";

const WINDOW_CONTROLS: WindowControlSpec[] = [
  { action: "minimize", label: "Minimize", symbol: "\u2013" },
  { action: "maximize", label: "Maximize", symbol: "\u25a1" },
  { action: "close", label: "Close", symbol: "\u00d7" },
];

export function useWindowControls() {
  const triggerControl = (action: WindowAction) => {
    void windowService.runAction(action);
  };

  return {
    controls: WINDOW_CONTROLS,
    triggerControl,
  };
}
