import type { NavSubItemId } from "core/types/navigation";
import type { UiIconName } from "components/atoms/UiIcon";
import { UiIcon } from "components/atoms/UiIcon";

interface NavMenuItemProps {
  id: NavSubItemId;
  label: string;
  icon: UiIconName;
  active: boolean;
  onSelect: (id: NavSubItemId) => void;
}

export function NavMenuItem({ id, label, icon, active, onSelect }: NavMenuItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      className={`flex w-full items-center gap-[0.5rem] px-2 py-2 border-0 rounded bg-transparent cursor-pointer text-left text-[clamp(0.75rem,1.55vw,1rem)] leading-normal font-normal tracking-[0.045em] whitespace-nowrap transition-colors duration-150 wb-no-drag max-[420px]:text-[clamp(0.625rem,3vw,0.75rem)] max-[420px]:tracking-[0.025em] ${
        active
          ? "text-[var(--wb-accent-muted)] bg-[var(--wb-bg-surface-active)]"
          : "text-[var(--wb-text-dropdown)]"
      } hover:text-[var(--wb-accent)]`}
      onClick={() => onSelect(id)}
    >
      <UiIcon name={icon} className="h-[1.125rem] w-[1.125rem] shrink-0" />
      <span className="inline-flex items-center leading-none translate-y-[0.125rem]">
        {label}
      </span>
    </button>
  );
}
