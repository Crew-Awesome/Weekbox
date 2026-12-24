import { useCallback, useState } from "react";

const STORAGE_KEY = "weekbox.ui-sounds-muted";
const VOLUME_STORAGE_KEY = "weekbox.ui-sounds-volume";

export function setSoundsMutedPreference(nextMuted: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(nextMuted));
  } catch {}
}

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
    setSoundsMutedPreference(nextMuted);
  }, []);

  return [muted, setMuted] as const;
}

function readVolume(): number {
  if (typeof window === "undefined") return 65;
  try {
    const stored = window.localStorage.getItem(VOLUME_STORAGE_KEY);
    if (stored === null) return 65;
    const value = Number(stored);
    return Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 65;
  } catch {
    return 65;
  }
}

export function useSoundVolumeSetting() {
  const [volume, setVolumeState] = useState(readVolume);

  const setVolume = useCallback((nextVolume: number) => {
    const value = Math.max(0, Math.min(100, Math.round(nextVolume)));
    setVolumeState(value);
    try {
      window.localStorage.setItem(VOLUME_STORAGE_KEY, String(value));
    } catch {}
  }, []);

  return [volume, setVolume] as const;
}
