import { useCallback, useState } from "react";

const STORAGE_KEY = "weekbox.ui-sounds-muted";

function readMuted(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function useSoundSetting() {
  const [muted, setMutedState] = useState(readMuted);

  const setMuted = useCallback((nextMuted: boolean) => {
    setMutedState(nextMuted);
    try {
      window.localStorage.setItem(STORAGE_KEY, String(nextMuted));
    } catch {
    }
  }, []);

  return [muted, setMuted] as const;
}
