import type { WindowAction, WindowControlSpec } from "core/types/window";
import { AppMenuButton } from "components/molecules/AppMenuButton";
import { WindowControlButton } from "components/atoms/WindowControlButton";

interface WindowControlsGroupProps {
  controls: WindowControlSpec[];
  onTrigger: (action: WindowAction) => void;
  onOpenSettings: () => void;
}

export function WindowControlsGroup({
  controls,
  onTrigger,
  onOpenSettings,
}: WindowControlsGroupProps) {
  return (
    <div className="hidden [@media(hover:hover)_and_(pointer:fine)]:flex h-full items-center gap-[clamp(0.25rem,0.7vw,0.5rem)] flex-none max-[420px]:gap-[0.1875rem]">
      <AppMenuButton
        onOpenSettings={onOpenSettings}
        onExit={() => onTrigger("close")}
      />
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
