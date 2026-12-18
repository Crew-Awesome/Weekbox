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
    <header
      className="relative z-50 flex items-center shrink-0 select-none h-[calc(clamp(56px,7vh,64px)+env(safe-area-inset-top,0px))] min-h-[calc(56px+env(safe-area-inset-top,0px))] pt-[env(safe-area-inset-top,0px)] pl-[max(clamp(10px,2.5vw,24px),env(safe-area-inset-left,0px))] pr-[max(clamp(8px,1.4vw,16px),env(safe-area-inset-right,0px))] bg-[var(--wb-bg-titlebar)] text-[var(--wb-text-topbar)] max-[420px]:pl-[10px] max-[420px]:pr-[8px]"
      aria-label="WeekBox title bar"
    >
      <div
        className="hidden sm:flex flex-none items-center gap-[9px] h-full mr-[clamp(8px,1.5vw,14px)] text-[var(--wb-text-muted)]"
        data-tauri-drag-region
        aria-hidden="true"
      >
        <svg className="w-5 h-[14px] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.7px]" viewBox="0 0 14 14" data-tauri-drag-region>
          <path d="M9 2.5 4.5 7 9 11.5" />
        </svg>
        <svg className="w-5 h-[14px] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.7px]" viewBox="0 0 14 14" data-tauri-drag-region>
          <path d="m5 2.5 4.5 4.5L5 11.5" />
        </svg>
      </div>

      <img
        className="flex-none w-8 h-8 object-contain max-[420px]:w-7 max-[420px]:h-7"
        src={launcherIcon}
        alt="WeekBox"
        draggable={false}
        data-tauri-drag-region
      />

      <nav
        className="flex flex-initial items-center h-full min-w-0 gap-[clamp(10px,2.6vw,28px)] ml-[clamp(16px,3.4vw,48px)] max-sm:ml-[clamp(10px,3vw,20px)] max-sm:gap-[clamp(6px,2vw,12px)] max-[420px]:ml-2 max-[420px]:gap-1"
        aria-label="Pages"
      >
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

      <div className="flex-1 min-w-0 h-full" data-tauri-drag-region />
      <WindowControlsGroup controls={controls} onTrigger={triggerControl} />
    </header>
  );
}
