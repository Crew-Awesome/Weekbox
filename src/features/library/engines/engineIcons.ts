import { convertFileSrc } from "@tauri-apps/api/core";
import codename from "assets/icons/engines/codename.webp";
import fpsplus from "assets/icons/engines/fpsplus.webp";
import pslice from "assets/icons/engines/pslice.webp";
import psych from "assets/icons/engines/psych.webp";
import psychonline from "assets/icons/engines/psychonline.webp";
import vslice from "assets/icons/engines/vslice.webp";
import executable from "assets/icons/engines/exe.webp";

export const engineIcons: Record<string, string> = {
  vslice,
  psych,
  codename,
  psychonline,
  pslice,
  fpsplus,
  custom: executable,
};
export const engineIcon = (id: string) =>
  id.includes("\\") || id.includes("/")
    ? convertFileSrc(id)
    : (engineIcons[id] ??
      Object.entries(engineIcons).find(([key]) => `${key}.png` === id)?.[1] ??
      executable);
