import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import launcherIcon from "assets/icons/launcher-icon.png";
import darnellIcon from "assets/icons/topbar/darnell.webp";
import gfIcon from "assets/icons/topbar/gf.webp";
import neneIcon from "assets/icons/topbar/nene.webp";
import picoIcon from "assets/icons/topbar/pico.webp";

const CHARACTERS = [
  {
    id: "bf",
    name: "BF",
    icon: launcherIcon,
    background: "#0e141b",
    app: "#0e141b",
    stage: "#12171f",
    surface: "#161d26",
    surfaceHover: "#24303e",
    surfaceActive: "#1b2531",
    accent: "#66c0f4",
    accentMuted: "#91a9b7",
    muted: "#76808c",
    textPrimary: "#f3f3f3",
    textTopbarHover: "#aeb7c1",
    textDropdown: "#d8dee6",
    control: "#1b222a",
    controlHover: "#2b343f",
    border: "#2b343f",
  },
  {
    id: "pico",
    name: "Pico",
    icon: picoIcon,
    background: "#152012",
    app: "#10170e",
    stage: "#141c12",
    surface: "#1b2518",
    surfaceHover: "#293822",
    surfaceActive: "#202d1c",
    accent: "#94f52e",
    accentMuted: "#b2cf91",
    muted: "#879574",
    textPrimary: "#edf3e8",
    textTopbarHover: "#c6d2b8",
    textDropdown: "#dce5d2",
    control: "#1f2b1b",
    controlHover: "#334828",
    border: "#33412d",
  },
  {
    id: "nene",
    name: "Nene",
    icon: neneIcon,
    background: "#201024",
    app: "#170d1b",
    stage: "#1c1120",
    surface: "#26162b",
    surfaceHover: "#3a2241",
    surfaceActive: "#2e1a35",
    accent: "#f66ce4",
    accentMuted: "#cf9bc8",
    muted: "#a47b9e",
    textPrimary: "#f5edf5",
    textTopbarHover: "#d8c5d8",
    textDropdown: "#e5d8e6",
    control: "#2d1933",
    controlHover: "#47224e",
    border: "#45254a",
  },
  {
    id: "darnell",
    name: "Darnell",
    icon: darnellIcon,
    background: "#130d1e",
    app: "#130d1e",
    stage: "#191126",
    surface: "#21162f",
    surfaceHover: "#35234b",
    surfaceActive: "#291a3b",
    accent: "#a854ff",
    accentMuted: "#b99ad7",
    muted: "#8877a5",
    textPrimary: "#f2edf7",
    textTopbarHover: "#cec2dd",
    textDropdown: "#dfd5eb",
    control: "#26173a",
    controlHover: "#3a2556",
    border: "#3a2a4c",
  },
  {
    id: "gf",
    name: "GF",
    icon: gfIcon,
    background: "#25111d",
    app: "#1b0d15",
    stage: "#21111a",
    surface: "#2a1521",
    surfaceHover: "#432337",
    surfaceActive: "#341b29",
    accent: "#ff5b9d",
    accentMuted: "#d8a1b5",
    muted: "#a67a90",
    textPrimary: "#f7eef2",
    textTopbarHover: "#dfc8d1",
    textDropdown: "#eadbe1",
    control: "#311923",
    controlHover: "#4c2537",
    border: "#4a2939",
  },
] as const;

const KEEP_THEME_KEY = "weekbox.keep-character-theme";
const CHARACTER_KEY = "weekbox.character-theme";

export function setCharacterThemePreference(characterId: string): void {
  try {
    window.localStorage.setItem(KEEP_THEME_KEY, "true");
    window.localStorage.setItem(CHARACTER_KEY, characterId);
    window.dispatchEvent(new CustomEvent("weekbox-character-theme", { detail: characterId }));
  } catch {}
}

export type Character = (typeof CHARACTERS)[number];

function readKeepTheme() {
  try {
    return (
      typeof window !== "undefined" &&
      window.localStorage.getItem(KEEP_THEME_KEY) === "true"
    );
  } catch {
    return false;
  }
}

function readInitialCharacter(keepTheme: boolean): Character {
  if (!keepTheme) return CHARACTERS[0];
  try {
    const savedId = window.localStorage.getItem(CHARACTER_KEY);
    return CHARACTERS.find(({ id }) => id === savedId) ?? CHARACTERS[0];
  } catch {
    return CHARACTERS[0];
  }
}

export function useCharacterTheme() {
  const [keepTheme, setKeepThemeState] = useState(readKeepTheme);
  const [character, setCharacter] = useState<Character>(() =>
    readInitialCharacter(keepTheme),
  );
  const [hasCharacterChanged, setHasCharacterChanged] = useState(false);
  const currentCharacterId = useRef<Character["id"]>(character.id);

  useLayoutEffect(() => {
    const updateTheme = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      const next = CHARACTERS.find((item) => item.id === id);
      if (!next) return;
      currentCharacterId.current = next.id;
      setCharacter(next);
      setHasCharacterChanged(false);
    };
    window.addEventListener("weekbox-character-theme", updateTheme);
    return () => window.removeEventListener("weekbox-character-theme", updateTheme);
  }, []);

  const setKeepTheme = useCallback((enabled: boolean) => {
    setKeepThemeState(enabled);
    try {
      if (enabled) {
        setCharacterThemePreference(currentCharacterId.current);
      } else {
        window.localStorage.removeItem(KEEP_THEME_KEY);
        window.localStorage.removeItem(CHARACTER_KEY);
      }
    } catch {}
  }, []);

  const changeCharacter = useCallback(() => {
    const choices = CHARACTERS.filter(
      ({ id }) => id !== currentCharacterId.current,
    );
    const nextCharacter =
      choices[Math.floor(Math.random() * choices.length)] ?? CHARACTERS[0];
    currentCharacterId.current = nextCharacter.id;
    setCharacter(nextCharacter);
    setHasCharacterChanged(true);
    if (keepTheme) {
      try {
        window.localStorage.setItem(CHARACTER_KEY, nextCharacter.id);
      } catch {}
    }
  }, [keepTheme]);

  const characterStyle = useMemo(
    () =>
      ({
        "--wb-bg-app": character.app,
        "--wb-bg-stage": character.stage,
        "--wb-bg-titlebar": character.background,
        "--wb-bg-surface": character.surface,
        "--wb-bg-surface-hover": character.surfaceHover,
        "--wb-bg-surface-active": character.surfaceActive,
        "--wb-bg-control": character.control,
        "--wb-bg-control-hover": character.controlHover,
        "--wb-border-subtle": character.border,
        "--wb-text-primary": character.textPrimary,
        "--wb-text-topbar": character.textPrimary,
        "--wb-text-topbar-hover": character.textTopbarHover,
        "--wb-text-dropdown": character.textDropdown,
        "--wb-text-muted": character.muted,
        "--wb-accent": character.accent,
        "--wb-accent-muted": character.accentMuted,
      }) as CSSProperties,
    [character],
  );

  useLayoutEffect(() => {
    const root = document.documentElement;
    const previousValues = new Map<string, string>();

    for (const [property, value] of Object.entries(characterStyle)) {
      if (typeof value !== "string") continue;
      previousValues.set(property, root.style.getPropertyValue(property));
      root.style.setProperty(property, value);
    }

    return () => {
      for (const [property, value] of previousValues) {
        if (value) root.style.setProperty(property, value);
        else root.style.removeProperty(property);
      }
    };
  }, [characterStyle]);

  return {
    character,
    hasCharacterChanged,
    keepTheme,
    setKeepTheme,
    changeCharacter,
    characterStyle,
  };
}
