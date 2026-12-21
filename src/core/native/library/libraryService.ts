import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export interface LibraryMod {
  id: string;
  name: string;
  version?: string;
  kind: "standalone" | "engine" | string;
  installPath: string;
  executable?: string;
  artworkPath?: string;
  favorite: boolean;
  playtimeSeconds: number;
  lastPlayedAt?: number;
  source?: string;
  gamebananaId?: string;
  sourceUrl?: string;
  engineFamilyId?: string;
  engineInstanceId?: string;
  engineInstanceIds: string[];
  missing: boolean;
  running: boolean;
  metadata: Record<string, unknown>;
}

export interface LibraryCollection {
  id: string;
  name: string;
  modIds: string[];
}

export function getLibraryCollections(): Promise<LibraryCollection[]> {
  return isTauri() ? invoke("get_library_collections") : Promise.resolve([]);
}

export function createLibraryCollection(name: string): Promise<LibraryCollection> {
  return invoke("create_library_collection", { name });
}

export function renameLibraryCollection(id: string, name: string): Promise<void> {
  return invoke("rename_library_collection", { id, name });
}

export function deleteLibraryCollection(id: string): Promise<void> {
  return invoke("delete_library_collection", { id });
}

export function setLibraryCollectionMod(collectionId: string, modId: string, included: boolean): Promise<void> {
  return invoke("set_library_collection_mod", { collectionId, modId, included });
}

export interface LegacyLibraryPreview {
  sourcePath: string;
  modsDetected: number;
  enginesDetected: number;
  modsImported: number;
  modsExisting: number;
  modsMissing: number;
  modsUnsupported: number;
  enginesImported: number;
  enginesExisting: number;
  enginesMissing: number;
  enginesUnsupported: number;
  missingFiles: string[];
  conflicts: string[];
  requiredSpaceBytes: number;
  alreadyImported: boolean;
  warnings: string[];
}

export interface LibraryStorageInfo {
  root: string;
  mods: number;
  engines: number;
  registeredBytes: number;
  trashBytes: number;
  missingInstallations: number;
  temporaryItemsRemoved: number;
}

export interface StorageTransferRecovery { id: string; sourceRoot: string; targetRoot: string; state: string }
export interface RecoverableRemoval { id: string; kind: string; name: string; originalPath: string; recoverablePath: string; removedAt: number }

export function getRecoverableRemovals(): Promise<RecoverableRemoval[]> {
  return isTauri() ? invoke("get_recoverable_removals") : Promise.resolve([]);
}

export function restoreRecoverableRemoval(removalId: string): Promise<void> {
  return invoke("restore_recoverable_removal", { removalId });
}

export function deleteRecoverableRemoval(removalId: string): Promise<void> {
  return invoke("delete_recoverable_removal", { removalId });
}

export function emptyRecoverableRemovals(): Promise<void> {
  return invoke("empty_recoverable_removals");
}

export function getLibraryMods(): Promise<LibraryMod[]> {
  return isTauri() ? invoke("get_library_mods") : Promise.resolve([]);
}

export async function listenForLibraryChanges(onChange: () => void): Promise<() => void> {
  if (!isTauri()) return () => undefined;
  return listen("library-changed", onChange);
}

export function setLibraryModFavorite(id: string, favorite: boolean): Promise<void> {
  return invoke("set_library_mod_favorite", { id, favorite });
}

export function renameLibraryMod(id: string, name: string): Promise<void> {
  return invoke("rename_library_mod", { id, name });
}

export function setLibraryModArtwork(id: string, path?: string): Promise<void> {
  return invoke("set_library_mod_artwork", { id, path: path ?? null });
}

export function setLibraryModCreator(id: string, creator: string, avatarUrl?: string): Promise<void> {
  return invoke("set_library_mod_creator", { id, creator, avatarUrl: avatarUrl ?? null });
}

export function setLibraryModEngine(id: string, engineId?: string): Promise<void> {
  return invoke("set_library_mod_engine", { id, engineId: engineId ?? null });
}

export function setLibraryModEngines(id: string, engineIds: string[]): Promise<void> {
  return invoke("set_library_mod_engines", { id, engineIds });
}

export function launchLibraryMod(id: string, engineId?: string): Promise<void> {
  return invoke("launch_library_mod", { id, engineId: engineId ?? null });
}

export function stopLibraryMod(id: string): Promise<void> {
  return invoke("stop_library_mod", { id });
}

export function uninstallLibraryMod(id: string, removeFiles: boolean): Promise<void> {
  return invoke("uninstall_library_mod", { id, removeFiles });
}

export function importLibraryModFolder(request: { sourcePath: string; name: string; version?: string; artworkPath?: string; engineFamilyId?: string; copyIntoLibrary: boolean }): Promise<LibraryMod> {
  return invoke("import_library_mod_folder", { request });
}

export function getLegacyLibraryCandidates(): Promise<string[]> {
  return invoke("get_legacy_library_candidates");
}

export function previewLegacyLibrary(sourcePath: string): Promise<LegacyLibraryPreview> {
  return invoke("preview_legacy_library", { sourcePath });
}

export function importLegacyLibrary(sourcePath: string): Promise<LegacyLibraryPreview> {
  return invoke("import_legacy_library", { sourcePath });
}

export function getLibraryStorageInfo(): Promise<LibraryStorageInfo> {
  return invoke("get_library_storage_info");
}

export function getStorageTransferRecovery(): Promise<StorageTransferRecovery | null> {
  return invoke("get_storage_transfer_recovery");
}

export function recoverStorageTransfer(action: "resume" | "rollback" | "cancel"): Promise<void> {
  return invoke("recover_storage_transfer", { action });
}

export function changeLibraryLocation(selectedParent: string): Promise<string> {
  return invoke("change_library_location", { selectedParent });
}

export function repairLibraryMod(id: string, path: string): Promise<void> {
  return invoke("repair_library_mod", { id, path });
}
