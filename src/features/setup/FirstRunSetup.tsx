import { useEffect, useRef, useState } from "react";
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
import { setAppLanguage, type SupportedLanguage } from "core/i18n";
import { setSoundsMutedPreference } from "features/settings/useSoundSetting";
import { setCarouselAutoPlayPreference } from "features/settings/useCarouselAutoPlaySetting";
import {
  FirstRunSetupLayout,
  type FirstRunStep,
} from "features/setup/FirstRunSetupLayout";

const STEPS: FirstRunStep[] = [
  "welcome",
  "storage",
  "migration",
  "preferences",
  "finish",
];

interface FirstRunSetupProps {
  onComplete: (carouselAutoPlay: boolean) => void;
}

export function FirstRunSetup({ onComplete }: FirstRunSetupProps) {
  const { t, i18n } = useTranslation();
  const [step, setStep] = useState<FirstRunStep>("welcome");
  const [language, setLanguage] = useState<SupportedLanguage>(
    (i18n.resolvedLanguage as SupportedLanguage) || "en",
  );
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
  const [finishing, setFinishing] = useState(false);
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
    void getLegacyLibraryCandidates()
      .then(async (paths) => {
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
      })
      .catch((error) => {
        if (active && !sourceChosenByUser.current) {
          setMigrationError(String(error));
          setDetectionFailed(true);
        }
      });
    let unlisten: (() => void) | undefined;
    let disposed = false;
    void listen<LegacyImportProgress>("legacy-import-progress", (event) => {
      if (active) setProgress(event.payload);
    })
      .then((dispose) => {
        if (disposed) dispose();
        else unlisten = dispose;
      })
      .catch((error) => {
        if (active) setMigrationError(String(error));
      });
    return () => {
      active = false;
      disposed = true;
      unlisten?.();
    };
  }, [detectionAttempt]);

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
      setSoundsMutedPreference(!soundsEnabled);
      setCarouselAutoPlayPreference(carouselEnabled);
      await invoke("complete_first_run_setup");
      setFinishing(true);
      const reduceMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      window.setTimeout(
        () => onComplete(carouselEnabled),
        reduceMotion ? 0 : 300,
      );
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

  const storageRoot = libraryParent
    ? libraryParent.replace(/[\\/]+$/, "") +
      (libraryParent.includes("\\") ? "\\" : "/") +
      "WeekBoxLibrary"
    : defaultLibraryRoot || recommendedParent + "/WeekBoxLibrary";

  return (
    <FirstRunSetupLayout
      step={step}
      language={language}
      availableBytes={availableBytes}
      storageRoot={storageRoot}
      showUseDefault={Boolean(
        libraryParent && libraryParent !== recommendedParent,
      )}
      canContinueStorage={Boolean(recommendedParent)}
      storageError={storageError}
      preview={preview}
      migrationError={migrationError}
      detectionFailed={detectionFailed}
      progress={progress}
      importing={importing}
      saving={saving}
      finishing={finishing}
      applyingStorage={applyingStorage}
      soundsEnabled={soundsEnabled}
      carouselEnabled={carouselEnabled}
      onLanguageChange={(next) => void selectLanguage(next)}
      onBrowseStorage={() => void selectLibrary()}
      onUseDefault={() => {
        setLibraryParent("");
        void getLibraryStorageInfo().then((info) =>
          setAvailableBytes(info.availableBytes),
        );
      }}
      onRetryStorage={() => setDetectionAttempt((attempt) => attempt + 1)}
      onBrowseMigration={() => void chooseV2Library()}
      onImport={() => void startImport()}
      onStartFresh={() => setStep("preferences")}
      onCancelImport={() => void cancelImport()}
      onRetryMigration={() => {
        sourceChosenByUser.current = false;
        setDetectionFailed(false);
        setMigrationError(null);
        setDetectionAttempt((attempt) => attempt + 1);
      }}
      onBack={() => setStep(STEPS[Math.max(0, STEPS.indexOf(step) - 1)])}
      onNext={() =>
        setStep(STEPS[Math.min(STEPS.length - 1, STEPS.indexOf(step) + 1)])
      }
      onContinueStorage={() => void continueFromStorage()}
      onSoundsChange={setSoundsEnabled}
      onCarouselChange={setCarouselEnabled}
      onFinish={() => void finishSetup()}
    />
  );
}
