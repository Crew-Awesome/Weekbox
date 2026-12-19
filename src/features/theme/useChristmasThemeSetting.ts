import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "weekbox.christmas-theme-enabled";
const CHANGE_EVENT = "weekbox:christmas-theme-change";

function defaultEnabled(): boolean {
  return new Date().getMonth() === 11;
}

function readEnabled(): boolean {
  if (typeof window === "undefined") return defaultEnabled();
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored === null ? defaultEnabled() : stored === "true";
  } catch {
    return defaultEnabled();
  }
}

export function useChristmasThemeSetting() {
  const [enabled, setEnabledState] = useState(readEnabled);

  useEffect(() => {
    const syncSetting = () => setEnabledState(readEnabled());
    window.addEventListener(CHANGE_EVENT, syncSetting);
    window.addEventListener("storage", syncSetting);
    return () => {
      window.removeEventListener(CHANGE_EVENT, syncSetting);
      window.removeEventListener("storage", syncSetting);
    };
  }, []);

  const setEnabled = useCallback((nextEnabled: boolean) => {
    setEnabledState(nextEnabled);
    try {
      window.localStorage.setItem(STORAGE_KEY, String(nextEnabled));
    } catch {
      // Keep the setting active for this session if storage is unavailable.
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);

  return [enabled, setEnabled] as const;
}
