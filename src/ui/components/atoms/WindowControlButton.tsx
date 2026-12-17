import type { WindowAction } from "core/types/window";

interface WindowControlButtonProps {
  action: WindowAction;
  label: string;
  symbol: string;
  onTrigger: (action: WindowAction) => void;
}

export function WindowControlButton({
  action,
  label,
  symbol,
  onTrigger,
}: WindowControlButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      className={`wb-win-btn wb-win-btn-${action}`}
      onClick={() => onTrigger(action)}
    >
      {symbol}
    </button>
  );
}
