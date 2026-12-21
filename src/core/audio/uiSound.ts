import errorSound from "assets/audio/error.mp3";
import toggleOffSound from "assets/audio/toggleOff.mp3";
import toggleOnSound from "assets/audio/toggleOn.mp3";
import trashSound from "assets/audio/trash.mp3";
import notificationSound from "assets/audio/notification.mp3";
import refreshSound from "assets/audio/refresh.mp3";
import downloadFinishSound from "assets/audio/downloadFinish.mp3";
import downloadStartSound from "assets/audio/downloadStart.mp3";

type UiSound =
  | "open"
  | "close"
  | "toggleOn"
  | "toggleOff"
  | "error"
  | "trash"
  | "notification"
  | "refresh"
  | "downloadFinish"
  | "downloadStart";
const MUTE_STORAGE_KEY = "weekbox.ui-sounds-muted";
const VOLUME_STORAGE_KEY = "weekbox.ui-sounds-volume";
const activeSounds = new Map<string, HTMLAudioElement>();
const sounds: Record<Exclude<UiSound, "open" | "close">, string> = {
  error: errorSound,
  toggleOff: toggleOffSound,
  toggleOn: toggleOnSound,
  trash: trashSound,
  notification: notificationSound,
  refresh: refreshSound,
  downloadFinish: downloadFinishSound,
  downloadStart: downloadStartSound,
};

function readVolume(): number {
  try {
    const stored = window.localStorage.getItem(VOLUME_STORAGE_KEY);
    if (stored === null) return 0.65;
    const storedVolume = Number(stored);
    return Number.isFinite(storedVolume)
      ? Math.max(0, Math.min(100, storedVolume)) / 100
      : 0.65;
  } catch {
    return 0.65;
  }
}

export function playUiSound(sound: UiSound) {
  if (typeof window === "undefined") return;
  try {
    if (window.localStorage.getItem(MUTE_STORAGE_KEY) === "true") return;
  } catch {
    return;
  }
  const key =
    sound === "open" ? "toggleOn" : sound === "close" ? "toggleOff" : sound;
  if (activeSounds.get(key)?.paused === false) return;
  if (activeSounds.size >= 3) return;
  const audio = new Audio(sounds[key]);
  audio.volume = readVolume();
  activeSounds.set(key, audio);
  audio.addEventListener("ended", () => activeSounds.delete(key), {
    once: true,
  });
  audio.addEventListener("error", () => activeSounds.delete(key), {
    once: true,
  });
  void audio.play().catch(() => {
    if (activeSounds.get(key) === audio) activeSounds.delete(key);
  });
}
