import { useCallback, useState } from "react";

const STORAGE_KEY = "weekbox.carousel-auto-play";

export function setCarouselAutoPlayPreference(nextEnabled: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(nextEnabled));
  } catch {}
}

function readCarouselAutoPlay(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== "false";
  } catch {
    return true;
  }
}

export function useCarouselAutoPlaySetting() {
  const [enabled, setEnabledState] = useState(readCarouselAutoPlay);

  const setEnabled = useCallback((nextEnabled: boolean) => {
    setEnabledState(nextEnabled);
    setCarouselAutoPlayPreference(nextEnabled);
  }, []);

  return [enabled, setEnabled] as const;
}
