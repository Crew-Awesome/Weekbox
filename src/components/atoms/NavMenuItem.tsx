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
      className={`w-full px-3 py-2 border-0 rounded bg-transparent cursor-pointer text-left text-[0.8125rem] leading-[1.125rem] font-normal tracking-[0.04em] whitespace-nowrap transition-colors duration-150 wb-no-drag ${
        active
          ? "text-[var(--wb-accent)] bg-[var(--wb-bg-surface-active)]"
          : "text-[var(--wb-text-dropdown)] hover:bg-[var(--wb-bg-surface-hover)] hover:text-[var(--wb-text-topbar)]"
      }`}
      onClick={() => onSelect(id)}
    >
      {label}
    </button>
  );
}
