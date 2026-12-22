import { useCallback, useEffect, useState } from "react";
import {
  getHideOnLaunch,
  setHideOnLaunch as persistHideOnLaunch,
} from "core/native/library/libraryService";

const STORAGE_KEY = "weekbox.hide-on-launch";

function readHideOnLaunch(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function useHideOnLaunchSetting() {
  const [enabled, setEnabledState] = useState(readHideOnLaunch);

  useEffect(() => {
    let cancelled = false;
    void getHideOnLaunch()
      .then((value) => {
        if (cancelled) return;
        setEnabledState(value);
        try {
          window.localStorage.setItem(STORAGE_KEY, String(value));
        } catch {}
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const setEnabled = useCallback((nextEnabled: boolean) => {
    setEnabledState(nextEnabled);
    try {
      window.localStorage.setItem(STORAGE_KEY, String(nextEnabled));
    } catch {}
    void persistHideOnLaunch(nextEnabled).catch(() => undefined);
  }, []);

  return [enabled, setEnabled] as const;
}
