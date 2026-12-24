import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { useTranslation } from "react-i18next";
import {
  changeLibraryLocation,
  validateLibraryLocation,
  getLegacyLibraryCandidates,
  getLibraryStorageInfo,
  importLegacyLibrary,
  previewLegacyLibrary,
  cancelLegacyLibraryImport,
  type LegacyLibraryPreview,
  type LegacyImportProgress,
} from "core/native/library/libraryService";
import {
  setAppLanguage,
  formatLocalizedNumber,
  SUPPORTED_LANGUAGES,
  type SupportedLanguage,
} from "core/i18n";
import { setCharacterThemePreference } from "features/theme/useCharacterTheme";
import { setSoundsMutedPreference } from "features/settings/useSoundSetting";
import { setCarouselAutoPlayPreference } from "features/settings/useCarouselAutoPlaySetting";
import { ChoiceMenu } from "components/molecules/ChoiceMenu";
import { LanguageFlag } from "components/atoms/LanguageFlag";

const STEPS = [
  "welcome",
  "storage",
  "migration",
  "preferences",
  "finish",
] as const;
type Step = (typeof STEPS)[number];

function formatBytes(value: number): string {
  if (value < 1024) return `${formatLocalizedNumber(value)} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let size = value;
  let unit = -1;
  do {
    size /= 1024;
    unit += 1;
  } while (size >= 1024 && unit < units.length - 1);
  return `${formatLocalizedNumber(size, { maximumFractionDigits: 1 })} ${units[unit]}`;
}

interface FirstRunSetupProps {
  onComplete: (carouselAutoPlay: boolean) => void;
}

export function FirstRunSetup({ onComplete }: FirstRunSetupProps) {
  const { t, i18n } = useTranslation();
  const [step, setStep] = useState<Step>("welcome");
  const [language, setLanguage] = useState<SupportedLanguage>(
    (i18n.resolvedLanguage as SupportedLanguage) || "en",
  );
  const [theme, setTheme] = useState("bf");
  const [libraryParent, setLibraryParent] = useState("");
  const [defaultLibraryRoot, setDefaultLibraryRoot] = useState("");
  const [recommendedParent, setRecommendedParent] = useState("");
  const [configuredParent, setConfiguredParent] = useState("");
  const [availableBytes, setAvailableBytes] = useState<number | null>(null);
  const [libraryBytes, setLibraryBytes] = useState(0);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [preview, setPreview] = useState<LegacyLibraryPreview | null>(null);
  const [migrationError, setMigrationError] = useState<string | null>(null);
  const [progress, setProgress] = useState<LegacyImportProgress | null>(null);
  const [importing, setImporting] = useState(false);
  const [soundsEnabled, setSoundsEnabled] = useState(true);
  const [carouselEnabled, setCarouselEnabled] = useState(true);
  const [saving, setSaving] = useState(false);
  const [applyingStorage, setApplyingStorage] = useState(false);
  const [detectionAttempt, setDetectionAttempt] = useState(0);
  const [detectionFailed, setDetectionFailed] = useState(false);
  const sourceChosenByUser = useRef(false);

  useEffect(() => {
    let active = true;
    void getLibraryStorageInfo()
      .then((info) => {
        if (active) {
          setLibraryBytes(info.registeredBytes);
          setDefaultLibraryRoot(info.root);
          setAvailableBytes(info.availableBytes);
          setStorageError(null);
          const parent = info.root.replace(/[\\/]WeekBoxLibrary[\\/]?$/i, "");
          setRecommendedParent(parent);
          setConfiguredParent(parent);
        }
      })
      .catch((error) => {
        if (active) setStorageError(String(error));
      });
    void getLegacyLibraryCandidates().then(async (paths) => {
      if (!active || sourceChosenByUser.current || !paths[0]) return;
      try {
        const detected = await previewLegacyLibrary(paths[0]);
        if (active && !sourceChosenByUser.current) {
          setPreview(detected);
          setDetectionFailed(false);
          setMigrationError(null);
        }
      } catch (error) {
        if (active && !sourceChosenByUser.current) {
          setMigrationError(String(error));
          setDetectionFailed(true);
        }
      }
    }).catch((error) => {
      if (active && !sourceChosenByUser.current) {
        setMigrationError(String(error));
        setDetectionFailed(true);
      }
    });
    let unlisten: (() => void) | undefined;
    let disposed = false;
    void listen<LegacyImportProgress>("legacy-import-progress", (event) => {
      if (active) setProgress(event.payload);
    }).then((dispose) => {
      if (disposed) dispose();
      else unlisten = dispose;
    }).catch((error) => {
      if (active) setMigrationError(String(error));
    });
    return () => {
      active = false;
      disposed = true;
      unlisten?.();
    };
  }, [detectionAttempt]);

  const stepIndex = STEPS.indexOf(step);
  const canGoBack = stepIndex > 0 && !importing && !saving;
  const selectedLanguage = useMemo(
    () => SUPPORTED_LANGUAGES.find((item) => item.code === language),
    [language],
  );

  const selectLanguage = async (next: SupportedLanguage) => {
    setLanguage(next);
    await setAppLanguage(next);
  };

  const selectLibrary = async () => {
    const path = await open({
      directory: true,
      multiple: false,
      title: t("setup.storage.browse"),
    });
    if (typeof path === "string") {
      setStorageError(null);
      try {
        const freeBytes = await validateLibraryLocation(path, libraryBytes);
        setLibraryParent(path);
        setAvailableBytes(freeBytes);
      } catch (error) {
        setStorageError(String(error));
      }
    }
  };

  const chooseV2Library = async () => {
    sourceChosenByUser.current = true;
    const path = await open({
      directory: true,
      multiple: false,
      title: t("setup.migration.title"),
    });
    if (typeof path !== "string") {
      sourceChosenByUser.current = false;
      return;
    }
    setMigrationError(null);
    try {
      setPreview(await previewLegacyLibrary(path));
      setDetectionFailed(false);
    } catch (error) {
      setPreview(null);
      setMigrationError(String(error));
    }
  };

  const startImport = async () => {
    if (!preview) return;
    setImporting(true);
    setMigrationError(null);
    try {
      const imported = await importLegacyLibrary(preview.sourcePath);
      setPreview(imported);
      // Migration preserves the explicitly selected setup language.
      setStep("preferences");
    } catch (error) {
      setMigrationError(String(error));
    } finally {
      setImporting(false);
      setProgress(null);
    }
  };

  const finishSetup = async () => {
    setSaving(true);
    try {
      await setAppLanguage(language);
      setCharacterThemePreference(theme);
      setSoundsMutedPreference(!soundsEnabled);
      setCarouselAutoPlayPreference(carouselEnabled);
      await invoke("complete_first_run_setup");
      onComplete(carouselEnabled);
    } catch (error) {
      setMigrationError(String(error));
      setStep("preferences");
    } finally {
      setSaving(false);
    }
  };

  const cancelImport = async () => {
    await cancelLegacyLibraryImport().catch(() => undefined);
  };

  const continueFromStorage = async () => {
    setApplyingStorage(true);
    setStorageError(null);
    try {
      const targetParent = libraryParent || recommendedParent;
      if (targetParent && targetParent !== configuredParent) {
        await validateLibraryLocation(targetParent, libraryBytes);
        await changeLibraryLocation(targetParent);
        const info = await getLibraryStorageInfo();
        setLibraryBytes(info.registeredBytes);
        setAvailableBytes(info.availableBytes);
        setConfiguredParent(targetParent);
        setLibraryParent(targetParent);
      }
      setStep("migration");
    } catch (reason) {
      setStorageError(String(reason));
      setDetectionFailed(true);
    } finally {
      setApplyingStorage(false);
    }
  };

  return (
    <main className="fixed inset-x-0 bottom-0 top-[calc(3.5rem+env(safe-area-inset-top,0px))] z-40 grid place-items-center bg-[var(--wb-bg-stage)] p-4 text-[var(--wb-text-primary)]">
      <section className="flex max-h-[min(48rem,92vh)] w-full max-w-[48rem] flex-col overflow-hidden rounded-xl border border-[var(--wb-border-subtle)] bg-[var(--wb-bg-surface)] shadow-2xl">
        <header className="border-b border-[var(--wb-border-subtle)] px-6 py-4">
          <p className="text-xs uppercase tracking-widest text-[var(--wb-text-muted)]">
            {t("setup.step", { current: stepIndex + 1, total: STEPS.length })}
          </p>
          <div className="mt-3 h-1 overflow-hidden rounded bg-[var(--wb-bg-control)]">
            <div
              className="h-full bg-[var(--wb-accent)] transition-all"
              style={{ width: `${((stepIndex + 1) / STEPS.length) * 100}%` }}
            />
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          {step === "welcome" && (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl font-bold">
                  {t("setup.welcome.title")}
                </h1>
                <p className="mt-2 text-sm text-[var(--wb-text-muted)]">
                  {t("setup.welcome.description")}
                </p>
              </div>
              <div className="max-w-[24rem]">
                <label className="mb-2 block text-sm" id="setup-language-label">
                  {t("setup.welcome.language")}
                </label>
                <ChoiceMenu
                  value={language}
                  ariaLabel={t("setup.welcome.language")}
                  options={SUPPORTED_LANGUAGES.map((item) => ({
                    value: item.code,
                    label: item.nativeName,
                    icon: <LanguageFlag code={item.code as SupportedLanguage} />,
                  }))}
                  onChange={(value) => void selectLanguage(value as SupportedLanguage)}
                  className="w-full py-[0.625rem] text-[0.875rem]"
                />
              </div>
              <fieldset>
                <legend className="mb-2 text-sm">
                  {t("setup.welcome.appearance")}
                </legend>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {[
                    ["bf", "BF"],
                    ["pico", "Pico"],
                    ["nene", "Nene"],
                    ["darnell", "Darnell"],
                    ["gf", "GF"],
                  ].map(([id, name]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setTheme(id);
                        setCharacterThemePreference(id);
                      }}
                      aria-pressed={theme === id}
                      className={`rounded border p-3 text-sm ${theme === id ? "border-[var(--wb-accent)]" : "border-[var(--wb-border-subtle)]"}`}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              </fieldset>
            </div>
          )}

          {step === "storage" && (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl font-bold">
                  {t("setup.storage.title")}
                </h1>
                <p className="mt-2 text-sm text-[var(--wb-text-muted)]">
                  {t("setup.storage.writable")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setLibraryParent(recommendedParent);
                  void getLibraryStorageInfo().then((info) =>
                    setAvailableBytes(info.availableBytes),
                  );
                }}
                aria-pressed={!libraryParent || libraryParent === recommendedParent}
                className={`w-full rounded border p-4 text-left ${!libraryParent || libraryParent === recommendedParent ? "border-[var(--wb-accent)]" : "border-[var(--wb-border-subtle)]"}`}
              >
                {t("setup.storage.default")}
              </button>
              <p className="break-all text-xs text-[var(--wb-text-muted)]">
                {libraryParent
                  ? `${libraryParent.replace(/[\\/]+$/, "")}${libraryParent.includes("\\") ? "\\" : "/"}WeekBoxLibrary`
                  : defaultLibraryRoot}
              </p>
              {availableBytes !== null && (
                <p className="text-xs text-[var(--wb-text-muted)]">
                  {t("setup.storage.space", {
                    space: formatBytes(availableBytes),
                  })}
                </p>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void selectLibrary()}
                  className="rounded border border-[var(--wb-border-subtle)] px-4 py-3"
                >
                  {t("setup.storage.custom")}
                </button>
                <span className="min-w-0 self-center truncate text-xs text-[var(--wb-text-muted)]">
                  {libraryParent}
                </span>
              </div>
              {storageError && (
                <div role="alert" className="space-y-2 text-sm text-[var(--wb-danger)]">
                  <p>{storageError}</p>
                  <button type="button" onClick={() => setDetectionAttempt((attempt) => attempt + 1)} className="rounded border border-[var(--wb-border-subtle)] px-3 py-2 text-[var(--wb-text-primary)]">
                    {t("common.retry")}
                  </button>
                </div>
              )}
            </div>
          )}

          {step === "migration" && (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl font-bold">
                  {t("setup.migration.title")}
                </h1>
                <p className="mt-2 text-sm text-[var(--wb-text-muted)]">
                  {preview
                    ? t("setup.migration.detected")
                    : t("setup.migration.empty")}
                </p>
              </div>
              {preview && (
                <div className="rounded border border-[var(--wb-border-subtle)] p-4 text-sm">
                  <p>
                    {t("setup.migration.mods", { count: preview.modsDetected })}
                  </p>
                  <p className="mt-1">
                    {t("setup.migration.engines", {
                      count: preview.enginesDetected,
                    })}
                  </p>
                  {preview.collectionsDetected > 0 && (
                    <p className="mt-1">
                      {t("setup.migration.collections", {
                        count: preview.collectionsDetected,
                      })}
                    </p>
                  )}
                  <p className="mt-3 text-xs text-[var(--wb-text-muted)]">
                    {t("setup.migration.requiredSpace", {
                      space: formatBytes(preview.requiredSpaceBytes),
                    })}
                  </p>
                  <p className="mt-2 break-all text-xs">{preview.sourcePath}</p>
                  <p className="mt-3 text-xs text-[var(--wb-text-muted)]">
                    {t("setup.migration.referencesInPlace")}
                  </p>
                  {preview.warnings.map((warning) => {
                    if (warning.includes("V2 mod tags")) {
                      return <p key={warning} className="mt-2 text-xs text-[var(--wb-text-muted)]">{t("setup.migration.tagsImported")}</p>;
                    }
                    if (warning.includes("references installed")) return null;
                    return <p key={warning} className="mt-2 text-xs text-[var(--wb-text-muted)]">{warning}</p>;
                  })}
                </div>
              )}
              {detectionFailed && (
                <div role="alert" className="space-y-2 text-sm text-[var(--wb-danger)]">
                  <p>{t("setup.migration.detectError")}</p>
                  <button
                    type="button"
                    onClick={() => {
                      sourceChosenByUser.current = false;
                      setDetectionFailed(false);
                      setMigrationError(null);
                      setDetectionAttempt((attempt) => attempt + 1);
                    }}
                    className="rounded border border-[var(--wb-border-subtle)] px-3 py-2 text-[var(--wb-text-primary)]"
                  >
                    {t("setup.migration.retryDetection")}
                  </button>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={importing || saving}
                  onClick={() => void chooseV2Library()}
                  className="rounded border border-[var(--wb-border-subtle)] px-4 py-3 disabled:opacity-50"
                >
                  {t("setup.storage.browse")}
                </button>
                {preview && (
                  <button
                    type="button"
                    disabled={importing || preview.alreadyImported}
                    onClick={() => void startImport()}
                    className="rounded bg-[var(--wb-accent)] px-4 py-3 font-semibold text-[var(--wb-bg-app)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {preview.alreadyImported
                      ? t("setup.migration.imported")
                      : t("setup.migration.import")}
                  </button>
                )}
                {!importing && (
                  <button
                    type="button"
                    disabled={detectionFailed}
                    onClick={() => setStep("preferences")}
                    className="rounded border border-[var(--wb-border-subtle)] px-4 py-3 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {t("setup.migration.empty")}
                  </button>
                )}
                {importing && (
                  <button
                    type="button"
                    onClick={() => void cancelImport()}
                    className="rounded border border-[var(--wb-border-subtle)] px-4 py-3"
                  >
                    {t("common.cancel")}
                  </button>
                )}
              </div>
              {importing && (
                <p role="status" className="text-sm">
                  {progress
                    ? `${progress.stage}: ${progress.current} / ${progress.total}`
                    : t("setup.migration.importing")}
                </p>
              )}
              {migrationError && (
                <p
                  role="alert"
                  className="break-words text-sm text-[var(--wb-danger)]"
                >
                  {migrationError}
                </p>
              )}
            </div>
          )}

          {step === "preferences" && (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl font-bold">
                  {t("setup.preferences.title")}
                </h1>
              </div>
              <label className="flex items-center justify-between gap-4 rounded border border-[var(--wb-border-subtle)] p-4 text-sm">
                {t("setup.preferences.sounds")}
                <input
                  type="checkbox"
                  checked={soundsEnabled}
                  onChange={(event) => setSoundsEnabled(event.target.checked)}
                />
              </label>
              <label className="flex items-center justify-between gap-4 rounded border border-[var(--wb-border-subtle)] p-4 text-sm">
                {t("setup.preferences.carousel")}
                <input
                  type="checkbox"
                  checked={carouselEnabled}
                  onChange={(event) => setCarouselEnabled(event.target.checked)}
                />
              </label>
              {migrationError && (
                <p
                  role="alert"
                  className="break-words text-sm text-[var(--wb-danger)]"
                >
                  {migrationError}
                </p>
              )}
            </div>
          )}

          {step === "finish" && (
            <div className="py-10 text-center">
              <h1 className="text-2xl font-bold">{t("setup.finish.title")}</h1>
              <p className="mt-3 text-sm text-[var(--wb-text-muted)]">
                {t("setup.finish.description")}
              </p>
              {selectedLanguage && (
                <p className="mt-6 text-xs text-[var(--wb-text-muted)]">
                  {selectedLanguage.nativeName}
                </p>
              )}
            </div>
          )}
        </div>

        <footer className="flex justify-between border-t border-[var(--wb-border-subtle)] px-6 py-4">
          <button
            type="button"
            disabled={!canGoBack}
            onClick={() => setStep(STEPS[Math.max(0, stepIndex - 1)])}
            className="rounded border border-[var(--wb-border-subtle)] px-4 py-2 disabled:opacity-30"
          >
            {t("setup.back")}
          </button>
          {step === "finish" ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => void finishSetup()}
              className="rounded bg-[var(--wb-accent)] px-5 py-2 font-semibold text-[var(--wb-bg-app)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? t("common.loading") : t("setup.finish.open")}
            </button>
          ) : step === "storage" ? (
            <button
              type="button"
              disabled={applyingStorage || !recommendedParent}
              onClick={() => void continueFromStorage()}
              className="rounded bg-[var(--wb-accent)] px-5 py-2 font-semibold text-[var(--wb-bg-app)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {applyingStorage ? t("common.loading") : t("setup.next")}
            </button>
          ) : step !== "migration" ? (
            <button
              type="button"
              disabled={importing}
              onClick={() =>
                setStep(STEPS[Math.min(STEPS.length - 1, stepIndex + 1)])
              }
              className="rounded bg-[var(--wb-accent)] px-5 py-2 font-semibold text-[var(--wb-bg-app)]"
            >
              {t("setup.next")}
            </button>
          ) : null}
        </footer>
      </section>
    </main>
  );
}
