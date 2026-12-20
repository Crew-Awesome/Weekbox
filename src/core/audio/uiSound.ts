import cancelSound from "assets/audio/fnf/cancelMenu.mp3";
import confirmSound from "assets/audio/fnf/confirmMenu.mp3";

type UiSound = "open" | "close";
const MUTE_STORAGE_KEY = "weekbox.ui-sounds-muted";

export function playUiSound(sound: UiSound) {
  if (typeof window === "undefined") return;
  try {
    if (window.localStorage.getItem(MUTE_STORAGE_KEY) === "true") return;
  } catch {
  }

  const audio = new Audio(sound === "open" ? confirmSound : cancelSound);
  audio.volume = 0.22;
  void audio.play().catch(() => {});
}
