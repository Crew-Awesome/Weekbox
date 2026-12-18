import { useCallback, useRef, useState } from "react";
import type { CSSProperties } from "react";
import launcherIcon from "assets/icons/launcher-icon.png";
import darnellIcon from "assets/icons/topbar/darnell.png";
import gfIcon from "assets/icons/topbar/gf.png";
import neneIcon from "assets/icons/topbar/nene.png";
import picoIcon from "assets/icons/topbar/pico.png";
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

const CHARACTERS = [
  {
    id: "bf",
    name: "BF",
    icon: launcherIcon,
    background: "#0e141b",
    accent: "#66c0f4",
    muted: "#76808c",
    control: "#1b222a",
    controlHover: "#2b343f",
  },
  {
    id: "pico",
    name: "Pico",
    icon: picoIcon,
    background: "#152012",
    accent: "#94f52e",
    muted: "#879574",
    control: "#1f2b1b",
    controlHover: "#334828",
  },
  {
    id: "nene",
    name: "Nene",
    icon: neneIcon,
    background: "#201024",
    accent: "#f66ce4",
    muted: "#a47b9e",
    control: "#2d1933",
    controlHover: "#47224e",
  },
  {
    id: "darnell",
    name: "Darnell",
    icon: darnellIcon,
    background: "#1a1028",
    accent: "#a854ff",
    muted: "#8877a5",
    control: "#26173a",
    controlHover: "#3a2556",
  },
  {
    id: "gf",
    name: "GF",
    icon: gfIcon,
    background: "#25111d",
    accent: "#ff5b9d",
    muted: "#a67a90",
    control: "#311923",
    controlHover: "#4c2537",
  },
] as const;

type Character = (typeof CHARACTERS)[number];

export function TitleBar() {
  const { controls, triggerControl } = useWindowControls();
  const [activePage, setActivePage] = useState<NavPageId>("BROWSE");
  const [activeSubItem, setActiveSubItem] = useState<NavSubItemId | null>(null);
  const [openDropdown, setOpenDropdown] = useState<NavPageId | null>(null);
  const [character, setCharacter] = useState<Character>(CHARACTERS[0]);
  const [hasCharacterChanged, setHasCharacterChanged] = useState(false);
  const currentCharacterId = useRef<Character["id"]>(CHARACTERS[0].id);

  const changeCharacter = useCallback(() => {
    const choices = CHARACTERS.filter(({ id }) => id !== currentCharacterId.current);
    const nextCharacter = choices[Math.floor(Math.random() * choices.length)] ?? CHARACTERS[0];
    currentCharacterId.current = nextCharacter.id;
    setCharacter(nextCharacter);
    setHasCharacterChanged(true);
  }, []);

  const characterStyle = {
    "--wb-bg-titlebar": character.background,
    "--wb-accent": character.accent,
    "--wb-text-muted": character.muted,
    "--wb-bg-control": character.control,
    "--wb-bg-control-hover": character.controlHover,
  } as CSSProperties;

  return (
    <header
      className="relative z-50 flex items-center shrink-0 select-none h-[calc(clamp(56px,7vh,64px)+env(safe-area-inset-top,0px))] min-h-[calc(56px+env(safe-area-inset-top,0px))] pt-[env(safe-area-inset-top,0px)] pl-[max(clamp(10px,2.5vw,24px),env(safe-area-inset-left,0px))] pr-[max(clamp(8px,1.4vw,16px),env(safe-area-inset-right,0px))] bg-[var(--wb-bg-titlebar)] text-[var(--wb-text-topbar)] max-[420px]:pl-[10px] max-[420px]:pr-[8px] transition-colors duration-500"
      aria-label="WeekBox title bar"
      data-character={character.id}
      style={characterStyle}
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

      <button
        className="wb-no-drag grid flex-none w-8 h-8 max-[420px]:w-7 max-[420px]:h-7 place-items-center rounded-full border-0 bg-transparent p-0 cursor-pointer focus-visible:outline focus-visible:outline-1 focus-visible:outline-[var(--wb-accent)] focus-visible:outline-offset-2"
        type="button"
        aria-label={`Change character (currently ${character.name})`}
        title="Change character"
        onClick={changeCharacter}
      >
        <img
          key={character.id}
          className={`w-8 h-8 max-[420px]:w-7 max-[420px]:h-7 object-contain pointer-events-none${hasCharacterChanged ? " wb-titlebar-logo-changing" : ""}`}
          src={character.icon}
          alt=""
          draggable={false}
        />
      </button>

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
