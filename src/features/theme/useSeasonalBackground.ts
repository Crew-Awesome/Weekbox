import { useEffect, useState } from "react";
import xmasNightBg from "assets/img/bg/browse/Xmas/Xmas-night.webp";
import xmasWhiteBg from "assets/img/bg/browse/Xmas/Xmas-white.webp";
import { useChristmasThemeSetting } from "features/theme/useChristmasThemeSetting";

export interface SeasonalBackground {
  image: string;
  backgroundColor: string;
}

function isDarkThemeActive(): boolean {
  if (typeof document === "undefined" || typeof window === "undefined") {
    return false;
  }
  const explicit = document.documentElement.dataset.theme;
  if (explicit === "dark") return true;
  if (explicit === "light") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function useBrowseSeasonalBackground(): SeasonalBackground | null {
  const [dark, setDark] = useState<boolean>(isDarkThemeActive);
  const [enabled] = useChristmasThemeSetting();

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => setDark(isDarkThemeActive());

    media.addEventListener("change", update);
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    return () => {
      media.removeEventListener("change", update);
      observer.disconnect();
    };
  }, []);

  if (!enabled) return null;

  return dark
    ? {
        image: xmasNightBg,
        backgroundColor: "#d072b0",
      }
    : {
        image: xmasWhiteBg,
        backgroundColor: "#f3f4f6",
      };
}
