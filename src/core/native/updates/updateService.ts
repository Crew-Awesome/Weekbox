import { getVersion } from "@tauri-apps/api/app";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { relaunch } from "@tauri-apps/plugin-process";
import {
  check,
  type DownloadEvent,
  type Update,
} from "@tauri-apps/plugin-updater";

const AUTO_CHECK_KEY = "weekbox.updates.auto-check";
const listeners = new Set<() => void>();
const disposedUpdates = new WeakSet<object>();

export interface UpdateActivity {
  gameRunning: boolean;
  downloadActive: boolean;
  libraryOperationActive: boolean;
}

export type UpdateSupportReason =
  | "development"
  | "signing"
  | "windowsPackage"
  | "linuxPackage"
  | "macosPackage"
  | "mobile"
  | "platform"
  | "browser";

interface UpdateSupportStatus {
  supported: boolean;
  reason: UpdateSupportReason | null;
}

export type UpdatePhase =
  | "idle"
  | "checking"
  | "available"
  | "downloading"
  | "confirming"
  | "downloaded"
  | "installing"
  | "restart-required"
  | "error";

export interface UpdateState {
  update: Update | null;
  currentVersion: string;
  phase: UpdatePhase;
  checking: boolean;
  installing: boolean;
  downloaded: boolean;
  progress: number | null;
  error: string | null;
  checkComplete: boolean;
  supported: boolean;
  dismissed: boolean;
  activityWarning: UpdateActivity | null;
  unsupportedReason: UpdateSupportReason | null;
}

let currentUpdate: Update | null = null;
let currentVersion = "—";
let phase: UpdatePhase = "idle";
let progress: number | null = null;
let downloadReady = false;
let error: string | null = null;
let checkComplete = false;
let supported = false;
let unsupportedReason: UpdateSupportReason | null = "development";
let dismissed = false;
let activityWarning: UpdateActivity | null = null;
let checkTask: Promise<void> | null = null;
let initializeTask: Promise<void> | null = null;
let downloadTask: Promise<void> | null = null;
let activityTask: Promise<void> | null = null;
let installTask: Promise<void> | null = null;
let confirmedActivity: UpdateActivity | null = null;
let activityGeneration = 0;
let updateGeneration = 0;
let state: UpdateState;

function notify() {
  state = {
    update: currentUpdate,
    currentVersion,
    phase,
    checking: phase === "checking",
    installing: phase === "installing",
    downloaded: downloadReady,
    progress,
    error,
    checkComplete,
    supported,
    dismissed,
    activityWarning,
    unsupportedReason,
  };
  for (const listener of listeners) listener();
}

export function getUpdateState(): UpdateState {
  if (!state) notify();
  return state;
}

export function subscribeToUpdates(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAutomaticUpdateChecks(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(AUTO_CHECK_KEY) !== "false";
  } catch {
    return true;
  }
}

export function setAutomaticUpdateChecks(enabled: boolean) {
  try {
    window.localStorage.setItem(AUTO_CHECK_KEY, String(enabled));
  } catch {}
}

async function closeUpdate(update: Update | null): Promise<void> {
  if (!update || disposedUpdates.has(update)) return;
  disposedUpdates.add(update);
  await update.close().catch(() => undefined);
}

export function initializeUpdateVersion(): Promise<void> {
  if (initializeTask) return initializeTask;
  initializeTask = (async () => {
    try {
      currentVersion = isTauri() ? await getVersion() : "—";
      if (!isTauri()) {
        supported = false;
        unsupportedReason = "browser";
      } else {
        const support = await invoke<UpdateSupportStatus>(
          "get_updater_support_status",
        );
        supported = support.supported;
        unsupportedReason = support.reason;
      }
    } catch {
      currentVersion = "—";
      supported = false;
      unsupportedReason = "platform";
    }
    notify();
  })().finally(() => {
    initializeTask = null;
  });
  return initializeTask;
}

export function checkForUpdates(): Promise<void> {
  if (checkTask) return checkTask;
  if (
    !isTauri() ||
    !supported ||
    !["idle", "available", "error"].includes(phase)
  ) {
    return Promise.resolve();
  }

  const generation = ++updateGeneration;
  const previousPhase = phase;
  phase = "checking";
  error = null;
  checkComplete = false;
  notify();

  checkTask = (async () => {
    let nextUpdate: Update | null = null;
    try {
      nextUpdate = await check();
      if (generation !== updateGeneration) {
        await closeUpdate(nextUpdate);
        return;
      }
      if (
        currentUpdate &&
        nextUpdate &&
        currentUpdate.version === nextUpdate.version
      ) {
        await closeUpdate(nextUpdate);
        nextUpdate = currentUpdate;
        phase = previousPhase === "error" ? "available" : previousPhase;
      } else {
        const previous = currentUpdate;
        currentUpdate = nextUpdate;
        nextUpdate = null;
        await closeUpdate(previous);
        progress = null;
        dismissed = false;
        activityWarning = null;
      }
      if (phase === "checking") phase = currentUpdate ? "available" : "idle";
      error = null;
    } catch (reason) {
      await closeUpdate(nextUpdate);
      if (generation === updateGeneration) {
        phase = currentUpdate
          ? downloadReady
            ? "downloaded"
            : "available"
          : "error";
        error = String(reason);
      }
    } finally {
      if (generation === updateGeneration) {
        checkComplete = true;
        notify();
      }
    }
  })().finally(() => {
    checkTask = null;
  });
  return checkTask;
}

export function downloadUpdate(): Promise<void> {
  if (downloadTask) return downloadTask;
  if (
    !currentUpdate ||
    checkTask ||
    !["available", "error"].includes(phase) ||
    installTask
  ) {
    return Promise.resolve();
  }

  const update = currentUpdate;
  phase = "downloading";
  downloadReady = false;
  progress = null;
  error = null;
  activityWarning = null;
  notify();

  let totalBytes = 0;
  let receivedBytes = 0;
  downloadTask = update
    .download((event: DownloadEvent) => {
      if (currentUpdate !== update || phase !== "downloading") return;
      if (event.event === "Started") {
        totalBytes = event.data.contentLength ?? 0;
        progress = totalBytes ? 0 : null;
      }
      if (event.event === "Progress") {
        receivedBytes += event.data.chunkLength;
        progress = totalBytes
          ? Math.min(100, Math.round((receivedBytes / totalBytes) * 100))
          : 0;
        notify();
      }
      if (event.event === "Finished") {
        if (totalBytes) progress = 100;
        notify();
      }
    })
    .then(() => {
      if (currentUpdate !== update) return;
      progress = 100;
      downloadReady = true;
      phase = "downloaded";
      error = null;
    })
    .catch((reason: unknown) => {
      if (currentUpdate === update) {
        phase = "available";
        error = String(reason);
        dismissed = false;
      }
    })
    .finally(() => {
      downloadTask = null;
      notify();
    });
  return downloadTask;
}

export async function requestApplyDownloadedUpdate(): Promise<void> {
  if (
    !currentUpdate ||
    !downloadReady ||
    phase !== "downloaded" ||
    installTask ||
    activityTask
  )
    return;
  const generation = ++activityGeneration;
  activityTask = (async () => {
    error = null;
    phase = "confirming";
    notify();
    try {
      const activity = await invoke<UpdateActivity>(
        "get_update_activity_status",
      );
      if (generation !== activityGeneration) return;
      if (
        activity.libraryOperationActive ||
        ((activity.gameRunning || activity.downloadActive) &&
          (!confirmedActivity ||
            (activity.gameRunning && !confirmedActivity.gameRunning) ||
            (activity.downloadActive && !confirmedActivity.downloadActive)))
      ) {
        confirmedActivity = null;
        activityWarning = activity;
        return;
      }
      confirmedActivity = null;
      activityWarning = null;
      await installDownloadedUpdate();
    } catch (reason) {
      error = String(reason);
      phase = "downloaded";
    } finally {
      if (generation === activityGeneration) {
        activityTask = null;
        if (phase === "confirming" && !activityWarning) phase = "downloaded";
        notify();
      }
    }
  })();
  return activityTask;
}

export function cancelActivityWarning() {
  activityGeneration += 1;
  activityTask = null;
  activityWarning = null;
  confirmedActivity = null;
  if (phase === "confirming") phase = "downloaded";
  notify();
}

export async function confirmApplyDownloadedUpdate(): Promise<void> {
  if (
    !currentUpdate ||
    !downloadReady ||
    phase !== "confirming" ||
    !activityWarning ||
    activityTask
  )
    return;
  if (activityWarning.libraryOperationActive) return;
  confirmedActivity = activityWarning;
  phase = "downloaded";
  activityWarning = null;
  await requestApplyDownloadedUpdate();
}

export async function restartUpdatedWeekBox(): Promise<void> {
  if (phase !== "restart-required" || installTask) return;
  phase = "installing";
  error = null;
  notify();
  installTask = relaunch()
    .catch((reason: unknown) => {
      phase = "restart-required";
      error = String(reason);
    })
    .finally(() => {
      installTask = null;
      notify();
    });
  await installTask;
}

async function installDownloadedUpdate(): Promise<void> {
  if (!currentUpdate || installTask) return;
  const update = currentUpdate;
  phase = "installing";
  error = null;
  notify();
  installTask = (async () => {
    let installed = false;
    let coordinated = false;
    try {
      await invoke("begin_update_installation");
      coordinated = true;
      await update.install();
      installed = true;
      downloadReady = false;
      currentUpdate = null;
      phase = "restart-required";
      dismissed = false;
      notify();
      if (!/Windows/i.test(navigator.userAgent)) await relaunch();
    } catch (reason) {
      error = String(reason);
      phase = installed ? "restart-required" : "downloaded";
    } finally {
      if (installed) await closeUpdate(update);
      if (coordinated)
        await invoke("end_update_installation").catch(() => undefined);
    }
  })().finally(() => {
    installTask = null;
    notify();
  });
  await installTask;
}

export function laterUpdate() {
  if (phase === "downloading") {
    dismissed = true;
    notify();
    return;
  }
  if (phase === "installing") return;
  activityGeneration += 1;
  activityTask = null;
  if (phase === "confirming") phase = "downloaded";
  confirmedActivity = null;
  dismissed = true;
  activityWarning = null;
  notify();
}

export function showUpdateNotification() {
  dismissed = false;
  notify();
}
