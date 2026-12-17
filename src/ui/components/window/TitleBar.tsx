import type { WindowAction, WindowControlSpec } from "core/types/window";
import { windowService } from "native/window/windowService";
import { WindowControlButton } from "ui/components/window/WindowControlButton";

const CONTROLS: WindowControlSpec[] = [
  { action: "minimize", label: "Minimize", symbol: "\u2013" },
  { action: "maximize", label: "Maximize", symbol: "\u25a1" },
  { action: "close", label: "Close", symbol: "\u00d7" },
];

export function TitleBar() {
  const handleAction = (action: WindowAction) => {
    void windowService.runAction(action);
  };

  return (
    <header className="wb-titlebar" data-tauri-drag-region>
      <div className="wb-titlebar-title" data-tauri-drag-region>
        WeekBox
      </div>
      <div className="wb-titlebar-controls">
        {CONTROLS.map((control) => (
          <WindowControlButton
            key={control.action}
            action={control.action}
            label={control.label}
            symbol={control.symbol}
            onTrigger={handleAction}
          />
        ))}
      </div>
    </header>
  );
}
