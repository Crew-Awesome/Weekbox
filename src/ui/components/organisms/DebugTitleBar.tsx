import { useWindowControls } from "features/window/useWindowControls";
import { WindowControlsGroup } from "ui/components/molecules/WindowControlsGroup";

export function DebugTitleBar() {
  const { controls, triggerControl } = useWindowControls();

  return (
    <header className="wb-debug-titlebar" aria-label="WeekBox Debug title bar">
      <div className="wb-debug-titlebar-title" data-tauri-drag-region>
        WeekBox Debug
      </div>
      <div className="wb-titlebar-drag-region" data-tauri-drag-region />
      <WindowControlsGroup controls={controls} onTrigger={triggerControl} />
    </header>
  );
}
