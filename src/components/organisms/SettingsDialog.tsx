import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { CSSProperties } from "react";
import type { Character } from "features/theme/useCharacterTheme";
import { ToggleSwitch } from "components/atoms/ToggleSwitch";
import { open } from "@tauri-apps/plugin-dialog";
import { changeLibraryLocation, getLibraryStorageInfo, getLegacyLibraryCandidates, getStorageTransferRecovery, importLegacyLibrary, previewLegacyLibrary, recoverStorageTransfer, type LegacyLibraryPreview, type LibraryStorageInfo, type StorageTransferRecovery } from "core/native/library/libraryService";
import { playUiSound } from "core/audio/uiSound";

interface SettingsDialogProps {
  character: Character; keepTheme: boolean; soundsMuted: boolean; soundVolume: number; christmasThemeEnabled: boolean;
  onChangeCharacter: () => void; onToggleKeepTheme: (enabled: boolean) => void;
  onToggleSoundsMuted: (muted: boolean) => void; onChangeSoundVolume: (volume: number) => void; onToggleChristmasTheme: (enabled: boolean) => void; onClose: () => void;
}
type Category = "Appearance" | "Audio" | "Storage";
const categories: Category[] = ["Appearance", "Audio", "Storage"];
const cleanPath = (path: string) => path.replace(/^\\\\\?\\UNC\\/i, "\\\\").replace(/^\\\\\?\\/, "");

export function SettingsDialog({ character, keepTheme, soundsMuted, soundVolume, christmasThemeEnabled, onToggleKeepTheme, onToggleSoundsMuted, onChangeSoundVolume, onToggleChristmasTheme, onClose }: SettingsDialogProps) {
  const [category, setCategory] = useState<Category>("Appearance");
  const [subdialog, setSubdialog] = useState<"migration" | null>(null);
  const [libraryPreview, setLibraryPreview] = useState<LegacyLibraryPreview | null>(null);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [libraryBusy, setLibraryBusy] = useState(false);
  const [libraryCandidates, setLibraryCandidates] = useState<string[]>([]);
  const [storageInfo, setStorageInfo] = useState<LibraryStorageInfo | null>(null);
  const [transferRecovery, setTransferRecovery] = useState<StorageTransferRecovery | null>(null);
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") { if (subdialog) setSubdialog(null); else onClose(); } };
    window.addEventListener("keydown", closeOnEscape); return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose, subdialog]);
  useEffect(() => { void getLegacyLibraryCandidates().then(setLibraryCandidates).catch(() => undefined); void getLibraryStorageInfo().then(setStorageInfo).catch(() => undefined); void getStorageTransferRecovery().then(setTransferRecovery).catch(() => undefined); }, []);
  const formatBytes = (bytes: number) => { const units = ["B", "KB", "MB", "GB", "TB"]; const index = Math.min(Math.floor(Math.log(Math.max(1, bytes)) / Math.log(1024)), 4); return `${(bytes / 1024 ** index).toFixed(index ? 1 : 0)} ${units[index]}`; };
  const preview = async (path: string) => { setLibraryBusy(true); try { setLibraryPreview(await previewLegacyLibrary(path)); setLibraryError(null); } catch (reason) { setLibraryError(String(reason)); setLibraryPreview(null); } finally { setLibraryBusy(false); } };
  const transfer = async (action: "resume" | "rollback" | "cancel") => { setLibraryBusy(true); try { await recoverStorageTransfer(action); setTransferRecovery(await getStorageTransferRecovery()); setStorageInfo(await getLibraryStorageInfo()); setLibraryError(null); } catch (reason) { setLibraryError(String(reason)); setTransferRecovery(await getStorageTransferRecovery().catch(() => null)); } finally { setLibraryBusy(false); } };
  const chooseLibrary = async () => { const path = await open({ directory: true, multiple: false, title: "Choose your WeekBoxLibrary folder" }); if (path && !Array.isArray(path)) await preview(path); };
  const panel = "rounded-[0.5rem] bg-[var(--wb-bg-control)] p-[0.75rem]";
  const action = "rounded-[0.375rem] bg-[var(--wb-bg-control-hover)] px-[0.75rem] py-[0.5rem] text-[0.8125rem] text-[var(--wb-text-primary)] hover:text-[var(--wb-accent)] disabled:opacity-50";
  return createPortal(<div className="fixed inset-0 z-[999] grid place-items-center bg-black/65 p-[1rem]" style={{ "--wb-accent": character.accent } as CSSProperties} onClick={onClose}>
    <section role="dialog" aria-modal="true" aria-labelledby="settings-dialog-title" className="w-full max-w-[54rem] rounded-[0.75rem] bg-[var(--wb-bg-surface)] p-[1.25rem] text-[var(--wb-text-topbar)] shadow-2xl" onClick={(event) => event.stopPropagation()}>
      <header className="mb-[1.25rem] flex items-center justify-between"><h2 id="settings-dialog-title" className="text-[1.25rem]">Settings</h2><button type="button" aria-label="Close settings" className="grid h-[2rem] w-[2rem] place-items-center rounded-[0.375rem] text-[var(--wb-text-muted)] hover:text-[var(--wb-text-topbar)]" onClick={onClose}>×</button></header>
      <div className="grid min-h-[20rem] grid-cols-1 gap-[1rem] sm:grid-cols-[10rem_minmax(0,1fr)]">
        <nav aria-label="Settings categories" className="flex gap-[0.25rem] overflow-x-auto sm:flex-col">{categories.map((item) => <button key={item} type="button" onClick={() => setCategory(item)} className={`rounded-[0.375rem] px-[0.75rem] py-[0.625rem] text-left text-[0.8125rem] ${category === item ? "bg-[var(--wb-bg-surface-active)] text-[var(--wb-accent)]" : "text-[var(--wb-text-muted)] hover:bg-[var(--wb-bg-surface-hover)] hover:text-[var(--wb-text-primary)]"}`}>{item}</button>)}</nav>
        <main className="min-w-0">
          {category === "Audio" && <div className="flex flex-col gap-[0.625rem]">
            <div className={panel}><div className="flex items-center justify-between gap-[1rem]"><span className="text-[0.9375rem]">Mute sound effects</span><ToggleSwitch label="Mute sound effects" checked={soundsMuted} onChange={(value) => { if (value) playUiSound("toggleOff"); onToggleSoundsMuted(value); if (!value) playUiSound("toggleOn"); }} /></div></div>
            <label className={`${panel} flex flex-col gap-[0.625rem]`}><span className="flex items-center justify-between text-[0.9375rem]"><span>Sound effects volume</span><span className="text-[0.8125rem] text-[var(--wb-text-muted)]">{soundVolume}%</span></span><input type="range" min="0" max="100" step="1" value={soundVolume} aria-label="Sound effects volume" disabled={soundsMuted} onChange={(event) => onChangeSoundVolume(Number(event.currentTarget.value))} className="h-[0.375rem] w-full cursor-pointer accent-[var(--wb-accent)] disabled:cursor-default disabled:opacity-50" /></label>
          </div>}
          {category === "Appearance" && <div className="flex flex-col gap-[0.625rem]">
            <div className={`${panel} flex items-center justify-between gap-[1rem]`}><span className="text-[0.9375rem]">Keep theme</span><ToggleSwitch label="Keep character theme" checked={keepTheme} onChange={(value) => { playUiSound(value ? "toggleOn" : "toggleOff"); onToggleKeepTheme(value); }} /></div>
            <div className={`${panel} flex items-center justify-between gap-[1rem]`}><span className="text-[0.9375rem]">Christmas Discovery theme</span><ToggleSwitch label="Christmas Discovery theme" checked={christmasThemeEnabled} onChange={(value) => { playUiSound(value ? "toggleOn" : "toggleOff"); onToggleChristmasTheme(value); }} /></div>
          </div>}
          {category === "Storage" && <div className="flex flex-col gap-[0.625rem]">
            <div className={panel}>{storageInfo ? <><p className="break-all text-[0.8125rem] text-[var(--wb-text-primary)]">{cleanPath(storageInfo.root)}</p><p className="mt-[0.25rem] text-[0.75rem] text-[var(--wb-text-muted)]">{storageInfo.mods} mods · {storageInfo.engines} engines · {formatBytes(storageInfo.registeredBytes)} installed{storageInfo.missingInstallations ? ` · ${storageInfo.missingInstallations} missing` : ""}</p></> : <p className="text-[0.8125rem] text-[var(--wb-text-muted)]">Loading storage information…</p>}<button type="button" disabled={libraryBusy} className={`${action} mt-[0.625rem]`} onClick={() => void (async () => { const parent = await open({ directory: true, multiple: false, title: "Choose a parent folder for WeekBoxLibrary" }); if (!parent || Array.isArray(parent)) return; setLibraryBusy(true); try { await changeLibraryLocation(parent); setStorageInfo(await getLibraryStorageInfo()); setLibraryError(null); } catch (reason) { setLibraryError(String(reason)); } finally { setLibraryBusy(false); } })()}>Change location</button></div>
            {transferRecovery && <div className={panel}><p className="text-[0.8125rem] text-[var(--wb-text-primary)]">An interrupted library move needs recovery.</p><p className="mt-[0.25rem] break-all text-[0.6875rem] text-[var(--wb-text-muted)]">{cleanPath(transferRecovery.sourceRoot)} → {cleanPath(transferRecovery.targetRoot)}</p><div className="mt-[0.5rem] flex flex-wrap gap-[0.375rem]">{(["resume", "rollback", "cancel"] as const).map((actionName) => <button key={actionName} type="button" disabled={libraryBusy} onClick={() => void transfer(actionName)} className={action}>{actionName === "rollback" ? "Roll Back" : actionName[0].toUpperCase() + actionName.slice(1)}</button>)}</div></div>}
            <div className={`${panel} flex flex-wrap items-center justify-between gap-[0.75rem]`}><span className="text-[0.875rem]">Import a WeekBox v2 library</span><button type="button" className={action} onClick={() => { setSubdialog("migration"); setLibraryPreview(null); setLibraryError(null); }}>Import</button></div>
            {libraryError && <p role="alert" className="text-[0.75rem] text-[var(--wb-danger)]">{libraryError}</p>}
          </div>}
        </main>
      </div>
      {subdialog && <div className="fixed inset-0 z-[1000] grid place-items-center bg-black/65 p-[1rem]" onClick={() => setSubdialog(null)}><section role="dialog" aria-modal="true" aria-labelledby="storage-subdialog-title" className="max-h-[85vh] w-full max-w-[38rem] overflow-y-auto rounded-[0.75rem] bg-[var(--wb-bg-surface)] p-[1rem] text-[var(--wb-text-primary)]" onClick={(event) => event.stopPropagation()}>
        <header className="mb-[0.75rem] flex items-center justify-between"><h3 id="storage-subdialog-title" className="text-[1rem]">Import WeekBox Library</h3><button type="button" className={action} onClick={() => setSubdialog(null)}>Close</button></header>
          <button type="button" disabled={libraryBusy} className={action} onClick={() => void chooseLibrary()}>{libraryBusy ? "Checking…" : "Choose library folder"}</button>
          {!!libraryCandidates.length && !libraryPreview && <div className="mt-[0.625rem] flex flex-col gap-[0.25rem]">{libraryCandidates.map((path) => <button key={path} type="button" className={`${action} truncate text-left`} onClick={() => void preview(path)}>{cleanPath(path)}</button>)}</div>}
          {libraryError && <p role="alert" className="mt-[0.5rem] text-[0.75rem] text-[var(--wb-danger)]">{libraryError}</p>}
          {libraryPreview && <div className={`${panel} mt-[0.625rem] text-[0.75rem]`}><p className="break-all">{cleanPath(libraryPreview.sourcePath)}</p><p className="mt-[0.375rem] text-[var(--wb-text-muted)]">{libraryPreview.modsDetected} mods · {libraryPreview.enginesDetected} engines · no files copied</p><p className="mt-[0.25rem] text-[var(--wb-text-muted)]">Mods: {libraryPreview.modsImported} imported · {libraryPreview.modsExisting} existing · {libraryPreview.modsMissing} missing · {libraryPreview.modsUnsupported} unsupported</p><p className="mt-[0.2rem] text-[var(--wb-text-muted)]">Engines: {libraryPreview.enginesImported} imported · {libraryPreview.enginesExisting} existing · {libraryPreview.enginesMissing} missing · {libraryPreview.enginesUnsupported} unsupported</p>{!!libraryPreview.missingFiles.length && <p className="mt-[0.3rem] text-[var(--wb-danger)]">{libraryPreview.missingFiles.length} missing installation path(s)</p>}<button type="button" disabled={libraryBusy} className="mt-[0.625rem] rounded-[0.375rem] bg-[var(--wb-accent)] px-[0.75rem] py-[0.5rem] text-[0.8125rem] text-[var(--wb-bg-app)] disabled:opacity-50" onClick={() => void (async () => { setLibraryBusy(true); try { setLibraryPreview(await importLegacyLibrary(libraryPreview.sourcePath)); setLibraryError(null); setStorageInfo(await getLibraryStorageInfo()); } catch (reason) { setLibraryError(String(reason)); } finally { setLibraryBusy(false); } })()}>{libraryPreview.alreadyImported ? "Import new items" : "Import library"}</button></div>}
      </section></div>}
    </section>
  </div>, document.body);
}
