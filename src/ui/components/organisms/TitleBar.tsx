import { useState } from "react";
import launcherIcon from "assets/icons/launcher-icon.png";
import { useWindowControls } from "features/window/useWindowControls";
import { WindowControlsGroup } from "ui/components/molecules/WindowControlsGroup";

const PAGES = ["BROWSE", "LIBRARY", "COMMUNITY"] as const;

export function TitleBar() {
  const { controls, triggerControl } = useWindowControls();
  const [activePage, setActivePage] = useState<(typeof PAGES)[number]>("BROWSE");

  return (
    <header
      className="wb-titlebar"
      aria-label="WeekBox title bar"
    >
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
          <button
            key={page}
            className="wb-page-button"
            type="button"
            aria-current={activePage === page ? "page" : undefined}
            onClick={() => setActivePage(page)}
          >
            {page}
          </button>
        ))}
      </nav>

      <div className="wb-titlebar-drag-region" data-tauri-drag-region />
      <WindowControlsGroup controls={controls} onTrigger={triggerControl} />
    </header>
  );
}
