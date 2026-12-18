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
      className={`wb-win-btn wb-win-btn-${action}`}
      onClick={() => onTrigger(action)}
    >
      <img
        className="wb-win-btn-icon"
        src={ICONS[action]}
        alt=""
        draggable={false}
        aria-hidden="true"
      />
    </button>
  );
}
