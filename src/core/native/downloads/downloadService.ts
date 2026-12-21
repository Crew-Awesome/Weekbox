import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export type DownloadKind = "mod" | "engine";
export type DownloadStatus =
  | "queued"
  | "downloading"
  | "paused"
  | "installing"
  | "completed"
  | "failed"
  | "cancelled";

export interface DownloadItem {
  id: string;
  kind: DownloadKind;
  name: string;
  artwork?: string;
  status: DownloadStatus;
  progress: number;
  transferredBytes: number;
  totalBytes?: number;
  remainingSeconds?: number;
  speedBytesPerSecond: number;
  peakSpeedBytesPerSecond: number;
  diskBytesPerSecond: number;
  error?: string;
}

export interface DownloadSnapshot {
  items: DownloadItem[];
  downloadedBytes: number;
  peakSpeedBytesPerSecond: number;
  diskBytesPerSecond: number;
}

export interface ModInstallMetadata {
  version?: string;
  source?: string;
  gamebananaId?: string;
  gamebananaType?: string;
  sourceUrl?: string;
  engineFamilyId?: string;
  engineFamilyName?: string;
  gamebananaCategoryId?: number;
  creator?: string;
  creatorAvatar?: string;
}

export interface EnqueueDownloadRequest {
  kind: DownloadKind;
  name: string;
  url: string;
  artwork?: string;
  fileName?: string;
  expectedSize?: number;
  expectedSizeIsEstimate?: boolean;
  localPath?: string;
  engine?: {
    familyId: string;
    familyName: string;
    instanceName: string;
    version: string;
    icon: string;
    releaseNotesUrl?: string;
    itchGameUrl?: string;
    itchUploadId?: string;
  };
  mod?: ModInstallMetadata;
}

export interface EngineBuild {
  id: string;
  name: string;
  version: string;
  fileName: string;
  url: string;
  size: number;
}

const emptySnapshot: DownloadSnapshot = {
  items: [],
  downloadedBytes: 0,
  peakSpeedBytesPerSecond: 0,
  diskBytesPerSecond: 0,
};

export async function getDownloadSnapshot(): Promise<DownloadSnapshot> {
  if (!isTauri()) return emptySnapshot;
  return invoke<DownloadSnapshot>("get_download_snapshot");
}

export async function listenForDownloadUpdates(
  onUpdate: (snapshot: DownloadSnapshot) => void,
): Promise<() => void> {
  if (!isTauri()) return () => undefined;
  return listen<DownloadSnapshot>("downloads-changed", (event) =>
    onUpdate(event.payload),
  );
}

export async function enqueueDownload(
  request: EnqueueDownloadRequest,
): Promise<string> {
  if (!isTauri())
    throw new Error("Downloads are available in the WeekBox desktop app.");
  return invoke<string>("enqueue_download", { request });
}

export async function pauseDownload(id: string): Promise<void> {
  return invoke("pause_download", { id });
}

export async function resumeDownload(id: string): Promise<void> {
  return invoke("resume_download", { id });
}

export async function retryDownload(id: string): Promise<void> {
  return invoke("retry_download", { id });
}

export async function cancelDownload(id: string): Promise<void> {
  return invoke("cancel_download", { id });
}

export async function moveDownloadInQueue(
  id: string,
  direction: number,
): Promise<void> {
  return invoke("move_download_in_queue", { id, direction });
}

export async function removeDownload(id: string): Promise<void> {
  return invoke("remove_download", { id });
}

export async function clearDownloadHistory(
  section: "completed" | "failed",
): Promise<void> {
  return invoke("clear_download_history", { section });
}

export async function getEngineBuilds(): Promise<EngineBuild[]> {
  if (!isTauri()) return [];
  return invoke<EngineBuild[]>("get_engine_download_builds");
}
