import { invoke, isTauri } from "@tauri-apps/api/core";

export interface EngineFamily {
  id: string;
  name: string;
  icon: string;
  repository?: string;
  sourceUrl?: string;
  channels: string[];
}
export interface EngineAsset {
  name: string;
  url: string;
  size: number;
  sizeIsEstimate: boolean;
  itchGameUrl?: string;
  itchUploadId?: string;
}
export interface EngineRelease {
  id: string;
  familyId: string;
  familyName: string;
  version: string;
  title: string;
  releasedAt?: string;
  releaseType: string;
  notes?: string;
  notesUrl?: string;
  assets: EngineAsset[];
  installed: boolean;
}
export interface EngineReleasePage {
  items: EngineRelease[];
  hasMore: boolean;
}
export interface EngineInstance {
  id: string;
  familyId: string;
  familyName: string;
  name: string;
  version: string;
  icon: string;
  installPath: string;
  missing: boolean;
  executable: string;
  ownership: "managed" | "external";
  externalPath?: string;
  releaseNotesUrl?: string;
  modAssociations: string[];
  modDirectories: string[];
  createdAt: string;
}
export interface InspectedEngineFolder {
  path: string;
  executables: string[];
  modDirectories: string[];
  familyId?: string;
  version?: string;
}
export interface ImportEngineRequest {
  sourcePath: string;
  familyId: string;
  familyName: string;
  name: string;
  version: string;
  executable: string;
  icon: string;
  copyIntoLibrary: boolean;
  modDirectories: string[];
  modAssociations?: string[];
}

export function getEngineFamilies(): Promise<EngineFamily[]> {
  return isTauri() ? invoke("get_engine_families") : Promise.resolve([]);
}
export function getEngineReleases(
  familyId: string,
  page = 1,
  filter = "stable",
): Promise<EngineReleasePage> {
  return isTauri()
    ? invoke("get_engine_releases", { familyId, page, filter })
    : Promise.resolve({ items: [], hasMore: false });
}
export function getEngineInstances(): Promise<EngineInstance[]> {
  return isTauri() ? invoke("get_engine_instances") : Promise.resolve([]);
}
export function openEngineInstanceFolder(id: string): Promise<void> {
  return invoke("open_engine_instance_folder", { id });
}
export function renameEngineInstance(id: string, name: string): Promise<void> {
  return invoke("rename_engine_instance", { id, name });
}
export function setEngineInstanceIcon(
  id: string,
  icon: string,
): Promise<string> {
  return invoke("set_engine_instance_icon", { id, icon });
}
export function duplicateEngineInstance(id: string): Promise<EngineInstance> {
  return invoke("duplicate_engine_instance", { id });
}
export function uninstallEngineInstance(id: string): Promise<void> {
  return invoke("uninstall_engine_instance", { id });
}
export function repairEngineInstance(id: string, path: string): Promise<void> {
  return invoke("repair_library_engine", { id, path });
}
export function launchEngineInstance(id: string): Promise<void> {
  return invoke("launch_engine_instance", { id });
}
export function stopEngineInstance(id: string): Promise<void> {
  return invoke("stop_engine_instance", { id });
}
export function isEngineRunning(id: string): Promise<boolean> {
  return invoke("is_engine_running", { id });
}
export function inspectEngineFolder(
  path: string,
): Promise<InspectedEngineFolder> {
  return invoke("inspect_engine_folder", { path });
}
export function importEngineFolder(
  request: ImportEngineRequest,
): Promise<EngineInstance> {
  return invoke("import_engine_folder", { request });
}
