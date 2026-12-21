import type {
  NavPageId,
  NavPageSpec,
  NavSubItemId,
} from "core/types/navigation";
import { NavMenuItem } from "components/atoms/NavMenuItem";
import { UiIcon } from "components/atoms/UiIcon";
import type { UiIconName } from "components/atoms/UiIcon";

interface SidebarNavGroupProps {
  page: NavPageSpec;
  isActive: boolean;
  isOpen: boolean;
  activeSubItem: NavSubItemId | null;
  onToggle: (id: NavPageId) => void;
  onSelectPage: (id: NavPageId) => void;
  onSelectSubItem: (subItemId: NavSubItemId) => void;
}

export function SidebarNavGroup({
  page,
  isActive,
  isOpen,
  activeSubItem,
  onToggle,
  onSelectPage,
  onSelectSubItem,
}: SidebarNavGroupProps) {
  const hasItems = Boolean(page.items && page.items.length > 0);
  const pageIcon: Record<NavPageId, UiIconName> = {
    DISCOVER: "discovery",
    LIBRARY: "folder",
    COMMUNITY: "community",
  };

  return (
    <div className="flex flex-col w-full">
      <button
        type="button"
        aria-current={isActive ? "page" : undefined}
        aria-expanded={hasItems ? isOpen : undefined}
        onClick={() => {
          if (hasItems) {
            onToggle(page.id);
          } else {
            onSelectPage(page.id);
          }
        }}
        className={`flex items-center justify-between w-full px-[0.875rem] py-[0.75rem] border-0 rounded-[0.375rem] bg-transparent cursor-pointer text-left text-[0.9375rem] leading-none font-normal tracking-[0.045em] transition-colors duration-150 ${
          isActive
            ? "text-[var(--wb-accent)] bg-[var(--wb-bg-control)]"
            : "text-[var(--wb-text-topbar)] hover:bg-[var(--wb-bg-control)]"
        }`}
      >
        <span className="flex min-w-0 items-center gap-[0.5rem] translate-y-[0.09375rem]">
          <UiIcon name={pageIcon[page.id]} className="h-5 w-5" />
          <span>{page.label}</span>
        </span>
        {hasItems && (
          <svg
            className={`block flex-none w-[0.875rem] h-[0.875rem] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.8px] transition-transform duration-150 ${
              isOpen ? "rotate-180" : ""
            }`}
            viewBox="0 0 14 14"
            aria-hidden="true"
          >
            <path d="M3 5.25 7 9.25l4-4" />
          </svg>
        )}
      </button>

      {hasItems && isOpen && page.items && (
        <div className="flex flex-col gap-[0.125rem] pl-[0.75rem] mt-[0.25rem]">
          {page.items.map((item) => (
            <NavMenuItem
              key={item.id}
              id={item.id}
              label={item.label}
              icon={item.id === "DISCOVERY" ? "noEntry" : (item.id.toLowerCase() as UiIconName)}
              active={isActive && activeSubItem === item.id}
              onSelect={onSelectSubItem}
            />
          ))}
        </div>
      )}
    </div>
  );
}
