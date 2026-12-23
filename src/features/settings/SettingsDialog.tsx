import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { isTauri } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { windowService } from "core/native/window/windowService";
import { UiIcon } from "components/atoms/UiIcon";
import type { CSSProperties } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import {
  changeLibraryLocation,
  getLegacyLibraryCandidates,
  getLibraryStorageInfo,
  getStorageTransferRecovery,
  importLegacyLibrary,
  previewLegacyLibrary,
  recoverStorageTransfer,
  type LegacyLibraryPreview,
  type LibraryStorageInfo,
  type StorageTransferRecovery,
} from "core/native/library/libraryService";
import { ImportLibraryDialog } from "features/settings/ImportLibraryDialog";
import { SettingsAppearanceSection } from "features/settings/SettingsAppearanceSection";
import { SettingsAudioSection } from "features/settings/SettingsAudioSection";
import { SettingsBehaviorSection } from "features/settings/SettingsBehaviorSection";
import { SettingsStorageSection } from "features/settings/SettingsStorageSection";
import type { Character } from "features/theme/useCharacterTheme";

interface SettingsDialogProps {
  character: Character;
  keepTheme: boolean;
  soundsMuted: boolean;
  soundVolume: number;
  christmasThemeEnabled: boolean;
  hideOnLaunch: boolean;
  carouselAutoPlay: boolean;
  onChangeCharacter: () => void;
  onToggleKeepTheme: (enabled: boolean) => void;
  onToggleSoundsMuted: (muted: boolean) => void;
  onChangeSoundVolume: (volume: number) => void;
  onToggleChristmasTheme: (enabled: boolean) => void;
  onToggleHideOnLaunch: (enabled: boolean) => void;
  onToggleCarouselAutoPlay: (enabled: boolean) => void;
  onClose: () => void;
}

type Category = "Appearance" | "Audio" | "Behavior" | "Storage";

const CATEGORIES: Category[] = ["Appearance", "Audio", "Behavior", "Storage"];

export function SettingsDialog({
  character,
  keepTheme,
  soundsMuted,
  soundVolume,
  christmasThemeEnabled,
  hideOnLaunch,
  carouselAutoPlay,
  onToggleKeepTheme,
  onToggleSoundsMuted,
  onChangeSoundVolume,
  onToggleChristmasTheme,
  onToggleHideOnLaunch,
  onToggleCarouselAutoPlay,
  onClose,
}: SettingsDialogProps) {
  const [category, setCategory] = useState<Category>("Appearance");
  const [importOpen, setImportOpen] = useState(false);
  const [libraryPreview, setLibraryPreview] =
    useState<LegacyLibraryPreview | null>(null);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [libraryBusy, setLibraryBusy] = useState(false);
  const [libraryCandidates, setLibraryCandidates] = useState<string[]>([]);
  const [storageInfo, setStorageInfo] = useState<LibraryStorageInfo | null>(
    null,
  );
  const [transferRecovery, setTransferRecovery] =
    useState<StorageTransferRecovery | null>(null);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (importOpen) setImportOpen(false);
      else onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose, importOpen]);

  useEffect(() => {
    void getLegacyLibraryCandidates()
      .then(setLibraryCandidates)
      .catch(() => undefined);
    void getLibraryStorageInfo()
      .then(setStorageInfo)
      .catch(() => undefined);
    void getStorageTransferRecovery()
      .then(setTransferRecovery)
      .catch(() => undefined);
  }, []);

  const preview = async (path: string) => {
    setLibraryBusy(true);
    try {
      setLibraryPreview(await previewLegacyLibrary(path));
      setLibraryError(null);
    } catch (reason) {
      setLibraryError(String(reason));
      setLibraryPreview(null);
    } finally {
      setLibraryBusy(false);
    }
  };

  const transfer = async (actionName: "resume" | "rollback" | "cancel") => {
    setLibraryBusy(true);
    try {
      await recoverStorageTransfer(actionName);
      setTransferRecovery(await getStorageTransferRecovery());
      setStorageInfo(await getLibraryStorageInfo());
      setLibraryError(null);
    } catch (reason) {
      setLibraryError(String(reason));
      setTransferRecovery(await getStorageTransferRecovery().catch(() => null));
    } finally {
      setLibraryBusy(false);
    }
  };

  const chooseLibrary = async () => {
    const path = await open({
      directory: true,
      multiple: false,
      title: "Choose your WeekBoxLibrary folder",
    });
    if (path && !Array.isArray(path)) await preview(path);
  };

  const handleChangeLocation = async () => {
    const parent = await open({
      directory: true,
      multiple: false,
      title: "Choose a parent folder for WeekBoxLibrary",
    });
    if (!parent || Array.isArray(parent)) return;
    setLibraryBusy(true);
    try {
      await changeLibraryLocation(parent);
      setStorageInfo(await getLibraryStorageInfo());
      setLibraryError(null);
    } catch (reason) {
      setLibraryError(String(reason));
    } finally {
      setLibraryBusy(false);
    }
  };

  const handleImportLibrary = async (sourcePath: string) => {
    setLibraryBusy(true);
    try {
      setLibraryPreview(await importLegacyLibrary(sourcePath));
      setLibraryError(null);
      setStorageInfo(await getLibraryStorageInfo());
    } catch (reason) {
      setLibraryError(String(reason));
    } finally {
      setLibraryBusy(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[999] grid place-items-center bg-black/65 p-[1rem]"
      style={{ "--wb-accent": character.accent } as CSSProperties}
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-dialog-title"
        className="w-full max-w-[54rem] rounded-[0.75rem] bg-[var(--wb-bg-surface)] p-[1.25rem] text-[var(--wb-text-topbar)] shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="mb-[1.25rem] flex items-center justify-between">
          <h2 id="settings-dialog-title" className="text-[1.25rem]">
            Settings
          </h2>
          <button
            type="button"
            aria-label="Close settings"
            className="grid h-[2rem] w-[2rem] place-items-center rounded-[0.375rem] text-[var(--wb-text-muted)] hover:text-[var(--wb-text-topbar)]"
            onClick={onClose}
          >
            <UiIcon name="close" className="h-[0.75rem] w-[0.75rem]" />
          </button>
        </header>

        <div className="grid min-h-[20rem] grid-cols-1 gap-[1rem] sm:grid-cols-[10rem_minmax(0,1fr)]">
          <nav
            aria-label="Settings categories"
            className="flex gap-[0.25rem] overflow-x-auto sm:flex-col"
          >
            {CATEGORIES.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setCategory(item)}
                className={`rounded-[0.375rem] px-[0.75rem] py-[0.625rem] text-left text-[0.8125rem] ${
                  category === item
                    ? "bg-[var(--wb-bg-surface-active)] text-[var(--wb-accent)]"
                    : "text-[var(--wb-text-muted)] hover:bg-[var(--wb-bg-surface-hover)] hover:text-[var(--wb-text-primary)]"
                }`}
              >
                {item}
              </button>
            ))}
          </nav>

          <main className="min-w-0">
            {category === "Audio" && (
              <SettingsAudioSection
                soundsMuted={soundsMuted}
                soundVolume={soundVolume}
                onToggleSoundsMuted={onToggleSoundsMuted}
                onChangeSoundVolume={onChangeSoundVolume}
              />
            )}

            {category === "Appearance" && (
              <SettingsAppearanceSection
                keepTheme={keepTheme}
                christmasThemeEnabled={christmasThemeEnabled}
                onToggleKeepTheme={onToggleKeepTheme}
                onToggleChristmasTheme={onToggleChristmasTheme}
              />
            )}

            {category === "Behavior" && (
              <SettingsBehaviorSection
                hideOnLaunch={hideOnLaunch}
                carouselAutoPlay={carouselAutoPlay}
                onToggleHideOnLaunch={onToggleHideOnLaunch}
                onToggleCarouselAutoPlay={onToggleCarouselAutoPlay}
              />
            )}

            {category === "Storage" && (
              <SettingsStorageSection
                storageInfo={storageInfo}
                transferRecovery={transferRecovery}
                libraryBusy={libraryBusy}
                libraryError={libraryError}
                onChangeLocation={() => void handleChangeLocation()}
                onTransferAction={(actionName) => void transfer(actionName)}
                onOpenImport={() => {
                  setImportOpen(true);
                  setLibraryPreview(null);
                  setLibraryError(null);
                }}
              />
            )}
          </main>
        </div>

        <footer className="mt-[1rem] flex items-center justify-end gap-[1rem] border-t border-[var(--wb-border-subtle)] pt-[0.75rem] text-[0.8125rem]">
          <a
            href="https://github.com/Crew-Awesome/Weekbox/issues"
            target="_blank"
            rel="noreferrer"
            onClick={(event) => {
              if (!isTauri()) return;
              event.preventDefault();
              void openUrl(event.currentTarget.href).catch(() => undefined);
            }}
            className="text-[var(--wb-text-muted)] hover:text-[var(--wb-accent)]"
          >
            Give feedback
          </a>
          <button
            type="button"
            onClick={() => void windowService.runAction("close")}
            className="border-0 bg-transparent p-0 text-[var(--wb-text-muted)] hover:text-[var(--wb-danger)]"
          >
            Exit WeekBox
          </button>
        </footer>

        {importOpen && (
          <ImportLibraryDialog
            libraryBusy={libraryBusy}
            libraryCandidates={libraryCandidates}
            libraryPreview={libraryPreview}
            libraryError={libraryError}
            onChooseLibrary={() => void chooseLibrary()}
            onPreviewPath={(path) => void preview(path)}
            onImport={(sourcePath) => void handleImportLibrary(sourcePath)}
            onClose={() => setImportOpen(false)}
          />
        )}
      </section>
    </div>,
    document.body,
  );
}
