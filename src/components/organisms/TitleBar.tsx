import { useState } from "react";
import launcherIcon from "assets/icons/launcher-icon.png";
import type { NavPageId, NavPageSpec, NavSubItemId } from "core/types/navigation";
import { useWindowControls } from "features/window/useWindowControls";
import { NavDropdownItem } from "components/molecules/NavDropdownItem";
import { WindowControlsGroup } from "components/molecules/WindowControlsGroup";

const PAGES: NavPageSpec[] = [
  { id: "BROWSE", label: "BROWSE" },
  {
    id: "LIBRARY",
    label: "LIBRARY",
    items: [
      { id: "MODS", label: "MODS" },
      { id: "ENGINES", label: "ENGINES" },
    ],
  },
  {
    id: "COMMUNITY",
    label: "COMMUNITY",
    items: [
      { id: "NEWS", label: "NEWS" },
      { id: "EVENTS", label: "EVENTS" },
    ],
  },
];

export function TitleBar() {
  const { controls, triggerControl } = useWindowControls();
  const [activePage, setActivePage] = useState<NavPageId>("BROWSE");
  const [activeSubItem, setActiveSubItem] = useState<NavSubItemId | null>(null);
  const [openDropdown, setOpenDropdown] = useState<NavPageId | null>(null);

  return (
    <header className="wb-titlebar" aria-label="WeekBox title bar">
      <div className="wb-history" data-tauri-drag-region aria-hidden="true">
        <svg className="wb-history-icon" viewBox="0 0 14 14" data-tauri-drag-region>
          <path d="M9 2.5 4.5 7 9 11.5" />
        </svg>
        <svg className="wb-history-icon" viewBox="0 0 14 14" data-tauri-drag-region>
          <path d="m5 2.5 4.5 4.5L5 11.5" />
        </svg>
      </div>

      <img
        className="wb-titlebar-logo"
        src={launcherIcon}
        alt="WeekBox"
        draggable={false}
        data-tauri-drag-region
      />

      <nav className="wb-page-navigation" aria-label="Pages">
        {PAGES.map((page) => (
          <NavDropdownItem
            key={page.id}
            page={page}
            isActive={activePage === page.id}
            isOpen={openDropdown === page.id}
            activeSubItem={activeSubItem}
            onOpen={setOpenDropdown}
            onClose={() => setOpenDropdown(null)}
            onSelectPage={(pageId) => {
              setActivePage(pageId);
              if (!page.items) setActiveSubItem(null);
            }}
            onSelectSubItem={(pageId, subItemId) => {
              setActivePage(pageId);
              setActiveSubItem(subItemId);
              setOpenDropdown(null);
            }}
          />
        ))}
      </nav>

      <div className="wb-titlebar-drag-region" data-tauri-drag-region />
      <WindowControlsGroup controls={controls} onTrigger={triggerControl} />
    </header>
  );
}
