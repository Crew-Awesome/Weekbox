import closeIcon from "assets/img/window-control/close.png";
import maximizeIcon from "assets/img/window-control/maximize.png";
import minimizeIcon from "assets/img/window-control/minimize.png";
import type { WindowAction } from "core/types/window";

interface WindowControlButtonProps {
  action: WindowAction;
  label: string;
  isMaximized?: boolean;
  onTrigger: (action: WindowAction) => void;
}

const ICONS: Record<WindowAction, string> = {
  minimize: minimizeIcon,
  maximize: maximizeIcon,
  close: closeIcon,
};

export function WindowControlButton({
  action,
  label,
  isMaximized = false,
  onTrigger,
}: WindowControlButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      data-maximized={isMaximized || undefined}
      className={`group grid place-items-center w-[1.875rem] h-[1.875rem] m-0 p-0 border-0 rounded-full bg-[var(--wb-bg-control)] text-[var(--wb-text-muted)] cursor-pointer wb-no-drag max-[420px]:w-6 max-[420px]:h-6 ${
        action === "close"
          ? "hover:bg-[var(--wb-danger)]"
          : "hover:bg-[var(--wb-bg-control-hover)]"
      } hover:text-[var(--wb-text-topbar)]`}
      onClick={() => onTrigger(action)}
    >
      <img
        className="w-[0.875rem] h-[0.875rem] object-contain opacity-42 pointer-events-none transition-opacity duration-150 group-hover:opacity-100 max-[420px]:w-3 max-[420px]:h-3"
        src={ICONS[action]}
        alt=""
        draggable={false}
        aria-hidden="true"
      />
    </button>
  );
}
