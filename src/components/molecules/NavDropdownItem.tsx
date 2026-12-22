import type {
  NavPageId,
  NavPageSpec,
  NavSubItemId,
} from "core/types/navigation";
import { NavMenuItem } from "components/atoms/NavMenuItem";
import { UiIcon } from "components/atoms/UiIcon";
import type { UiIconName } from "components/atoms/UiIcon";

interface NavDropdownItemProps {
  page: NavPageSpec;
  isActive: boolean;
  isOpen: boolean;
  activeSubItem: NavSubItemId | null;
  dropdownDirection?: "down" | "up";
  onOpen: (id: NavPageId) => void;
  onClose: () => void;
  onSelectPage: (id: NavPageId) => void;
  onSelectSubItem: (pageId: NavPageId, subItemId: NavSubItemId) => void;
}

export function NavDropdownItem({
  page,
  isActive,
  isOpen,
  activeSubItem,
  dropdownDirection = "down",
  onOpen,
  onClose,
  onSelectPage,
  onSelectSubItem,
}: NavDropdownItemProps) {
  const hasItems = Boolean(page.items && page.items.length > 0);
  const dropdownPosition =
    dropdownDirection === "up"
      ? "bottom-full left-1/2 -translate-x-1/2 rounded-t-[0.375rem] rounded-b-none"
      : "top-full left-0 rounded-b-[0.375rem]";
  const pageIcon: Record<NavPageId, UiIconName> = {
    DISCOVER: "discovery",
    LIBRARY: "folder",
    COMMUNITY: "community",
  };

  return (
    <div
      className="group relative flex items-center h-full wb-no-drag"
      onMouseEnter={() => {
        if (hasItems) onOpen(page.id);
      }}
      onMouseLeave={() => {
        if (hasItems) onClose();
      }}
    >
      <button
        className={`inline-flex items-center gap-[0.35rem] h-full px-2 border-0 bg-transparent whitespace-nowrap font-normal leading-none tracking-[0.045em] transition-colors duration-150 wb-no-drag text-[clamp(0.75rem,1.55vw,1rem)] max-[420px]:px-1 max-[420px]:text-[clamp(0.625rem,3vw,0.75rem)] max-[420px]:tracking-[0.025em] ${
          hasItems ? "cursor-default" : "cursor-pointer"
        } ${
          isActive
            ? "text-[var(--wb-accent)]"
            : "text-[var(--wb-text-topbar)] group-hover:text-[var(--wb-accent)] hover:text-[var(--wb-accent)]"
        }`}
        type="button"
        aria-current={isActive ? "page" : undefined}
        aria-haspopup={hasItems ? "menu" : undefined}
        aria-expanded={hasItems ? isOpen : undefined}
        onClick={
          hasItems
            ? undefined
            : () => {
                onSelectPage(page.id);
                onClose();
              }
        }
      >
        <UiIcon name={pageIcon[page.id]} className="h-[1.125rem] w-[1.125rem] shrink-0" />
        <span className="inline-flex items-center leading-none translate-y-[0.125rem]">
          {page.label}
        </span>
      </button>

      {hasItems && isOpen && page.items && (
        <div
          className={`absolute ${dropdownPosition} z-[100] flex flex-col gap-0.5 min-w-[8.5rem] w-max px-1.5 pb-1.5 pt-1 bg-[var(--wb-bg-titlebar)] transition-colors duration-500 wb-no-drag`}
          role="menu"
          aria-label={page.label}
        >
          {page.items.map((item) => (
            <NavMenuItem
              key={item.id}
              id={item.id}
              label={item.label}
              icon={item.id === "DISCOVERY" ? "noEntry" : (item.id.toLowerCase() as UiIconName)}
              active={isActive && activeSubItem === item.id}
              onSelect={(subId) => onSelectSubItem(page.id, subId)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
