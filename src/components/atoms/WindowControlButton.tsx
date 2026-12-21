import type { WindowAction } from "core/types/window";

interface WindowControlButtonProps {
  action: WindowAction;
  label: string;
  isMaximized?: boolean;
  onTrigger: (action: WindowAction) => void;
}

function WindowControlIcon({
  action,
  isMaximized,
}: {
  action: WindowAction;
  isMaximized: boolean;
}) {
  const iconClass =
    "w-[0.75rem] h-[0.75rem] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.4px] opacity-60 pointer-events-none transition-opacity duration-150 group-hover:opacity-100 max-[420px]:w-[0.625rem] max-[420px]:h-[0.625rem]";

  if (action === "minimize") {
    return (
      <svg className={iconClass} viewBox="0 0 12 12" aria-hidden="true">
        <path d="M2 6h8" />
      </svg>
    );
  }

  if (action === "maximize") {
    return isMaximized ? (
      <svg className={iconClass} viewBox="0 0 12 12" aria-hidden="true">
        <path d="M3.5 3.5V2.25a.75.75 0 0 1 .75-.75h5.5a.75.75 0 0 1 .75.75v5.5a.75.75 0 0 1-.75.75H8.5" />
        <rect x="1.5" y="3.5" width="7" height="7" rx="0.75" />
      </svg>
    ) : (
      <svg className={iconClass} viewBox="0 0 12 12" aria-hidden="true">
        <rect x="2" y="2" width="8" height="8" rx="0.75" />
      </svg>
    );
  }

  return (
    <svg className={iconClass} viewBox="0 0 12 12" aria-hidden="true">
      <path d="M2.5 2.5 9.5 9.5M9.5 2.5 2.5 9.5" />
    </svg>
  );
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
      <WindowControlIcon action={action} isMaximized={isMaximized} />
    </button>
  );
}
