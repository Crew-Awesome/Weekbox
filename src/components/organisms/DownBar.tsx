import { useState } from "react";
import type { CSSProperties } from "react";
import { NAV_PAGES } from "core/constants/navigation";
import type { AppRouteId, NavPageId, NavSubItemId } from "core/types/navigation";
import { NavDropdownItem } from "components/molecules/NavDropdownItem";

interface DownBarProps {
  activePage: NavPageId;
  activeSubItem: NavSubItemId | null;
  characterStyle: CSSProperties;
  onNavigate: (route: AppRouteId) => void;
}

export function DownBar({
  activePage,
  activeSubItem,
  characterStyle,
  onNavigate,
}: DownBarProps) {
  const [openDropdown, setOpenDropdown] = useState<NavPageId | null>(null);

  return (
    <footer
      className="relative z-50 flex items-center justify-around shrink-0 select-none h-[calc(3.5rem+env(safe-area-inset-bottom,0px))] min-h-[calc(3.5rem+env(safe-area-inset-bottom,0px))] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)] bg-[var(--wb-bg-titlebar)] text-[var(--wb-text-topbar)] transition-colors duration-500"
      aria-label="WeekBox navigation bar"
      style={characterStyle}
    >
      <nav className="flex items-center justify-around w-full h-full px-[0.75rem]" aria-label="Mobile pages">
        {NAV_PAGES.map((page) => (
          <NavDropdownItem
            key={page.id}
            page={page}
            isActive={activePage === page.id}
            isOpen={openDropdown === page.id}
            activeSubItem={activeSubItem}
            dropdownDirection="up"
            onOpen={setOpenDropdown}
            onClose={() => setOpenDropdown(null)}
            onSelectPage={(pageId) => {
              if (pageId === "BROWSE") onNavigate("BROWSE");
            }}
            onSelectSubItem={(_pageId, subItemId) => {
              setOpenDropdown(null);
              onNavigate(subItemId);
            }}
          />
        ))}
      </nav>
    </footer>
  );
}
