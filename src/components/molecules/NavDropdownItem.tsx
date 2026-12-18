import type { NavPageId, NavPageSpec, NavSubItemId } from "core/types/navigation";
import { NavMenuItem } from "components/atoms/NavMenuItem";

interface NavDropdownItemProps {
  page: NavPageSpec;
  isActive: boolean;
  isOpen: boolean;
  activeSubItem: NavSubItemId | null;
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
  onOpen,
  onClose,
  onSelectPage,
  onSelectSubItem,
}: NavDropdownItemProps) {
  const hasItems = Boolean(page.items && page.items.length > 0);

  return (
    <div
      className="wb-nav-item"
      onMouseEnter={() => {
        if (hasItems) onOpen(page.id);
      }}
      onMouseLeave={() => {
        if (hasItems) onClose();
      }}
    >
      <button
        className="wb-page-button"
        type="button"
        aria-current={isActive ? "page" : undefined}
        aria-haspopup={hasItems ? "menu" : undefined}
        aria-expanded={hasItems ? isOpen : undefined}
        onClick={() => {
          onSelectPage(page.id);
          if (hasItems) {
            if (isOpen) {
              onClose();
            } else {
              onOpen(page.id);
            }
          } else {
            onClose();
          }
        }}
      >
        {page.label}
      </button>

      {hasItems && isOpen && page.items && (
        <div className="wb-nav-dropdown" role="menu" aria-label={page.label}>
          {page.items.map((item) => (
            <NavMenuItem
              key={item.id}
              id={item.id}
              label={item.label}
              active={isActive && activeSubItem === item.id}
              onSelect={(subId) => onSelectSubItem(page.id, subId)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
