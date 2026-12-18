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
      className="wb-nav-dropdown-item"
      data-active={active || undefined}
      onClick={() => onSelect(id)}
    >
      {label}
    </button>
  );
}
