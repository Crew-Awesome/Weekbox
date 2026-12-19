import { useEffect, useState } from "react";
import xmasNightBg from "assets/img/bg/browse/Xmas/Xmas-night.webp";
import xmasWhiteBg from "assets/img/bg/browse/Xmas/Xmas-white.webp";

export interface SeasonalBackground {
  image: string;
  backgroundColor: string;
  overlayClass: string;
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

function isDecember(): boolean {
  return new Date().getMonth() === 11;
}

export function useBrowseSeasonalBackground(): SeasonalBackground | null {
  const [dark, setDark] = useState<boolean>(isDarkThemeActive);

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

  if (!isDecember()) return null;

  return dark
    ? {
        image: xmasNightBg,
        backgroundColor: "#d273b1",
        overlayClass: "bg-[#12171f]/60",
      }
    : {
        image: xmasWhiteBg,
        backgroundColor: "#f3f4f6",
        overlayClass: "bg-[#f3f4f6]/45",
      };
}
