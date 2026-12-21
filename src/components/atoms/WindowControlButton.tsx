import type { WindowAction } from "core/types/window";
import { UiIcon } from "components/atoms/UiIcon";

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
      data-maximized={isMaximized || undefined}
      className={`group grid place-items-center h-full aspect-square m-0 p-0 border-0 rounded-none bg-transparent text-[var(--wb-text-muted)] cursor-pointer wb-no-drag ${
        action === "close"
          ? "hover:bg-[var(--wb-danger)]"
          : "hover:bg-[var(--wb-bg-control-hover)]"
      } hover:text-[var(--wb-text-topbar)]`}
      onClick={() => onTrigger(action)}
    >
      <UiIcon
        name={action}
        className="h-4 w-4 opacity-60 pointer-events-none transition-opacity duration-150 group-hover:opacity-100"
      />
    </button>
  );
}
