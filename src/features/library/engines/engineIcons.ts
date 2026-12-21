import { convertFileSrc } from "@tauri-apps/api/core";
import codename from "assets/icons/engines/codename.png";
import fpsplus from "assets/icons/engines/fpsplus.png";
import pslice from "assets/icons/engines/pslice.png";
import psych from "assets/icons/engines/psych.png";
import psychonline from "assets/icons/engines/psychonline.png";
import vslice from "assets/icons/engines/vslice.png";
import executable from "assets/icons/engines/exe.png";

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
