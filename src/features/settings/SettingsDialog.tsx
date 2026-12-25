import { useEffect, useState, useSyncExternalStore } from "react";
import { listen } from "@tauri-apps/api/event";
import { useTranslation } from "react-i18next";
import { createPortal } from "react-dom";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { UiIcon } from "components/atoms/UiIcon";
import { ChoiceMenu } from "components/molecules/ChoiceMenu";
import { LanguageFlag } from "components/atoms/LanguageFlag";
import type { CSSProperties } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import {
  changeLibraryLocation,
  clearWeekboxCache,
  deleteAllManagedEngines,
  deleteAllManagedMods,
  factoryResetWeekbox,
  getLegacyLibraryCandidates,
  getLibraryStorageInfo,
  getStorageTransferRecovery,
  importLegacyLibrary,
  cancelLegacyLibraryImport,
  previewLegacyLibrary,
  recoverStorageTransfer,
  type LegacyLibraryPreview,
  type LibraryStorageInfo,
  type StorageTransferRecovery,
  type LegacyImportProgress,
} from "core/native/library/libraryService";
import { ImportLibraryDialog } from "features/settings/ImportLibraryDialog";
import { SettingsAppearanceSection } from "features/settings/SettingsAppearanceSection";
import { SettingsAudioSection } from "features/settings/SettingsAudioSection";
import { SettingsBehaviorSection } from "features/settings/SettingsBehaviorSection";
import { SettingsStorageSection } from "features/settings/SettingsStorageSection";
import type { ResetAction } from "features/settings/SettingsResetSection";
import { SettingsUpdatesSection } from "features/settings/SettingsUpdatesSection";
import { SETTINGS_PANEL_CLASS } from "features/settings/settingsUtils";
import {
  checkForUpdates,
  requestApplyDownloadedUpdate,
  downloadUpdate,
  getUpdateState,
  laterUpdate,
  restartUpdatedWeekBox,
  setAutomaticUpdateChecks,
  subscribeToUpdates,
  useAutomaticUpdateChecks,
} from "core/native/updates/updateService";
import type { Character } from "features/theme/useCharacterTheme";
import {
  setAppLanguage,
  SUPPORTED_LANGUAGES,
  type SupportedLanguage,
} from "core/i18n";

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

type Category =
  "Appearance" | "Language" | "Audio" | "Behavior" | "Storage" | "Updates";

const CATEGORIES: Category[] = [
  "Appearance",
  "Language",
  "Audio",
  "Behavior",
  "Storage",
  "Updates",
];
const CATEGORY_KEYS: Record<Category, string> = {
  Appearance: "settings.appearance",
  Language: "settings.language",
  Audio: "settings.audio",
  Behavior: "settings.behavior",
  Storage: "settings.storage",
  Updates: "settings.updates",
};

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
  const { t, i18n } = useTranslation();
  const updateState = useSyncExternalStore(
    subscribeToUpdates,
    getUpdateState,
    getUpdateState,
  );
  const [automaticUpdates, setAutomaticUpdates] = useState(
    useAutomaticUpdateChecks,
  );
  const [category, setCategory] = useState<Category>("Appearance");
  const [importOpen, setImportOpen] = useState(false);
  const [libraryPreview, setLibraryPreview] =
    useState<LegacyLibraryPreview | null>(null);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [libraryBusy, setLibraryBusy] = useState(false);
  const [libraryCandidates, setLibraryCandidates] = useState<string[]>([]);
  const [migrationProgress, setMigrationProgress] =
    useState<LegacyImportProgress | null>(null);
  const [storageInfo, setStorageInfo] = useState<LibraryStorageInfo | null>(
    null,
  );
  const [transferRecovery, setTransferRecovery] =
    useState<StorageTransferRecovery | null>(null);
  const [resetAction, setResetAction] = useState<ResetAction | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (document.querySelector('[role="alertdialog"], [role="listbox"]'))
        return;
      if (importOpen && !libraryBusy) setImportOpen(false);
      else if (libraryBusy) return;
      else onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose, importOpen, libraryBusy]);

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

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let disposed = false;
    void listen<LegacyImportProgress>("legacy-import-progress", (event) =>
      setMigrationProgress(event.payload),
    ).then((dispose) => {
      if (disposed) dispose();
      else unlisten = dispose;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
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
      title: t("migration.chooseFolder"),
    });
    if (path && !Array.isArray(path)) await preview(path);
  };

  const handleChangeLocation = async () => {
    const parent = await open({
      directory: true,
      multiple: false,
      title: t("settings.changeLocation"),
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
    setMigrationProgress(null);
    try {
      setLibraryPreview(await importLegacyLibrary(sourcePath));
      setLibraryError(null);
      setStorageInfo(await getLibraryStorageInfo());
    } catch (reason) {
      setLibraryError(String(reason));
    } finally {
      setLibraryBusy(false);
      setMigrationProgress(null);
    }
  };

  const handleReset = async () => {
    if (!resetAction) return;
    if (
      updateState.phase === "downloading" ||
      updateState.phase === "installing"
    ) {
      setResetError(t("updates.activeDownload"));
      return;
    }
    setLibraryBusy(true);
    setResetError(null);
    try {
      if (resetAction === "settings") {
        onToggleKeepTheme(false);
        onToggleChristmasTheme(false);
        onToggleSoundsMuted(false);
        onChangeSoundVolume(65);
        onToggleHideOnLaunch(false);
        onToggleCarouselAutoPlay(true);
        setAutomaticUpdates(true);
        setAutomaticUpdateChecks(true);
        await setAppLanguage("en");
      } else if (resetAction === "cache") {
        await clearWeekboxCache();
      } else if (resetAction === "mods") {
        await deleteAllManagedMods();
      } else if (resetAction === "engines") {
        await deleteAllManagedEngines();
      } else {
        await factoryResetWeekbox();
        onToggleKeepTheme(false);
        onToggleChristmasTheme(false);
        onToggleSoundsMuted(false);
        onChangeSoundVolume(65);
        onToggleHideOnLaunch(false);
        onToggleCarouselAutoPlay(true);
        setAutomaticUpdates(true);
        setAutomaticUpdateChecks(true);
        await setAppLanguage("en");
        window.location.reload();
      }
      setStorageInfo(await getLibraryStorageInfo());
      setTransferRecovery(await getStorageTransferRecovery());
      setResetAction(null);
    } catch (reason) {
      setResetError(String(reason));
      if (resetAction === "factory" && isTauri()) {
        const setupPending = await invoke<boolean>("get_setup_is_fresh").catch(
          () => false,
        );
        if (setupPending)
          window.setTimeout(() => window.location.reload(), 2500);
      }
    } finally {
      setLibraryBusy(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[999] grid place-items-center bg-black/65 p-[1rem]"
      style={{ "--wb-accent": character.accent } as CSSProperties}
      onClick={() => {
        if (!libraryBusy) onClose();
      }}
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
            {t("settings.title")}
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label={t("nav.settingsClose")}
              className="grid h-[2rem] w-[2rem] place-items-center rounded-[0.375rem] text-[var(--wb-text-muted)] hover:text-[var(--wb-text-topbar)]"
              disabled={libraryBusy}
              onClick={onClose}
            >
              <UiIcon name="close" className="h-[0.75rem] w-[0.75rem]" />
            </button>
          </div>
        </header>

        <div className="grid min-h-[20rem] grid-cols-1 gap-[1rem] sm:grid-cols-[10rem_minmax(0,1fr)]">
          <nav
            aria-label={t("nav.settingsCategories")}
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
                {t(CATEGORY_KEYS[item])}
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

            {category === "Language" && (
              <section className={SETTINGS_PANEL_CLASS}>
                <h3 className="mb-[0.625rem] text-[0.9375rem]">
                  {t("settings.language")}
                </h3>
                <ChoiceMenu
                  value={i18n.resolvedLanguage ?? "en"}
                  ariaLabel={t("settings.language")}
                  options={SUPPORTED_LANGUAGES.map((language) => ({
                    value: language.code,
                    label: language.nativeName,
                    icon: (
                      <LanguageFlag code={language.code as SupportedLanguage} />
                    ),
                  }))}
                  onChange={(value) =>
                    void setAppLanguage(value as SupportedLanguage)
                  }
                  className="w-full"
                />
              </section>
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
                resetAction={resetAction}
                resetError={resetError}
                onChooseReset={(action) => {
                  setResetError(null);
                  setResetAction(action);
                }}
                onCancelReset={() => setResetAction(null)}
                onConfirmReset={() => void handleReset()}
              />
            )}

            {category === "Updates" && (
              <SettingsUpdatesSection
                state={updateState}
                automatic={automaticUpdates}
                onToggleAutomatic={(enabled) => {
                  setAutomaticUpdates(enabled);
                  setAutomaticUpdateChecks(enabled);
                  if (enabled) void checkForUpdates();
                }}
                onCheck={() => void checkForUpdates()}
                onUpdate={() =>
                  void (updateState.phase === "restart-required"
                    ? restartUpdatedWeekBox()
                    : updateState.downloaded
                      ? requestApplyDownloadedUpdate()
                      : downloadUpdate())
                }
                onLater={laterUpdate}
              />
            )}
          </main>
        </div>

        <footer className="mt-[0.75rem] flex items-center justify-end text-[0.8125rem]">
          <a
            href="https://weekbox.immalloy.com"
            target="_blank"
            rel="noreferrer"
            onClick={(event) => {
              if (!isTauri()) return;
              event.preventDefault();
              void openUrl(event.currentTarget.href).catch(() => undefined);
            }}
            className="text-[var(--wb-text-muted)] hover:text-[var(--wb-accent)]"
          >
            {t("nav.weekboxWebsite")}
          </a>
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
            onCancelImport={() => void cancelLegacyLibraryImport()}
            progress={migrationProgress}
            onClose={() => {
              if (!libraryBusy) setImportOpen(false);
            }}
          />
        )}
      </section>
    </div>,
    document.body,
  );
}
