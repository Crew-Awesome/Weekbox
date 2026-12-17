import type { WindowAction, WindowControlSpec } from "core/types/window";
import { WindowControlButton } from "ui/components/atoms/WindowControlButton";

interface WindowControlsGroupProps {
  controls: WindowControlSpec[];
  onTrigger: (action: WindowAction) => void;
}

export function WindowControlsGroup({
  controls,
  onTrigger,
}: WindowControlsGroupProps) {
  return (
    <div className="wb-titlebar-controls">
      {controls.map((control) => (
        <WindowControlButton
          key={control.action}
          action={control.action}
          label={control.label}
          isMaximized={control.isMaximized}
          onTrigger={onTrigger}
        />
      ))}
    </div>
  );
}
