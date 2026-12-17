import { useWindowControls } from "features/window/useWindowControls";
import { WindowControlsGroup } from "ui/components/molecules/WindowControlsGroup";

export function TitleBar() {
  const { controls, triggerControl } = useWindowControls();

  return (
    <header className="wb-titlebar" data-tauri-drag-region>
      <div className="wb-titlebar-title" data-tauri-drag-region>
        WeekBox
      </div>
      <WindowControlsGroup controls={controls} onTrigger={triggerControl} />
    </header>
  );
}
