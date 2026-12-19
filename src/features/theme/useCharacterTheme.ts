import { useCallback, useRef, useState } from "react";
import type { CSSProperties } from "react";
import launcherIcon from "assets/icons/launcher-icon.png";
import darnellIcon from "assets/icons/topbar/darnell.png";
import gfIcon from "assets/icons/topbar/gf.png";
import neneIcon from "assets/icons/topbar/nene.png";
import picoIcon from "assets/icons/topbar/pico.png";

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

export type Character = (typeof CHARACTERS)[number];

export function useCharacterTheme() {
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

  return {
    character,
    hasCharacterChanged,
    changeCharacter,
    characterStyle,
  };
}
