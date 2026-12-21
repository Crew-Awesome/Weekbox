import type { NavSubItemId } from "core/types/navigation";

interface NavMenuItemProps {
  id: NavSubItemId;
  label: string;
  active: boolean;
  onSelect: (id: NavSubItemId) => void;
}

export function NavMenuItem({ id, label, active, onSelect }: NavMenuItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      className={`w-full px-2 py-2 border-0 rounded bg-transparent cursor-pointer text-left text-[clamp(0.75rem,1.55vw,1rem)] leading-normal font-normal tracking-[0.045em] whitespace-nowrap transition-colors duration-150 wb-no-drag max-[420px]:text-[clamp(0.625rem,3vw,0.75rem)] max-[420px]:tracking-[0.025em] ${
        active
          ? "text-[var(--wb-accent-muted)] bg-[var(--wb-bg-surface-active)]"
          : "text-[var(--wb-text-dropdown)]"
      } hover:text-[var(--wb-accent)]`}
      onClick={() => onSelect(id)}
    >
      {label}
    </button>
  );
}
