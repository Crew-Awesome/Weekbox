import type { WindowAction, WindowControlSpec } from "core/types/window";
import { WindowControlButton } from "components/atoms/WindowControlButton";

interface WindowControlsGroupProps {
  controls: WindowControlSpec[];
  onTrigger: (action: WindowAction) => void;
}

export function WindowControlsGroup({
  controls,
  onTrigger,
}: WindowControlsGroupProps) {
  return (
    <div className="hidden [@media(hover:hover)_and_(pointer:fine)]:flex h-full items-center gap-[clamp(4px,0.7vw,8px)] flex-none max-[420px]:gap-[3px]">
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
