import type { WindowAction } from "core/types/window";

interface WindowControlButtonProps {
  action: WindowAction;
  label: string;
  isMaximized?: boolean;
  onTrigger: (action: WindowAction) => void;
}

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
      className={`wb-win-btn wb-win-btn-${action}`}
      onClick={() => onTrigger(action)}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true">
        {action === "minimize" && <path d="M2 8h12" />}
        {action === "maximize" &&
          (isMaximized ? (
            <path d="M5.5 5V3.5h7v7H11M3.5 5.5h7v7h-7z" />
          ) : (
            <rect x="2.5" y="2.5" width="11" height="11" />
          ))}
        {action === "close" && <path d="m2.5 2.5 11 11m0-11-11 11" />}
      </svg>
    </button>
  );
}
