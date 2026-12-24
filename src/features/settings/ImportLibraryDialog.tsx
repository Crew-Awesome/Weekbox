import { useTranslation } from "react-i18next";
import type {
  LegacyImportProgress,
  LegacyLibraryPreview,
} from "core/native/library/libraryService";
import {
  SETTINGS_ACTION_CLASS,
  SETTINGS_PANEL_CLASS,
  cleanPath,
} from "features/settings/settingsUtils";

interface ImportLibraryDialogProps {
  libraryBusy: boolean;
  libraryCandidates: string[];
  libraryPreview: LegacyLibraryPreview | null;
  libraryError: string | null;
  onChooseLibrary: () => void;
  onPreviewPath: (path: string) => void;
  onImport: (sourcePath: string) => void;
  onCancelImport: () => void;
  progress: LegacyImportProgress | null;
  onClose: () => void;
}

export function ImportLibraryDialog({
  libraryBusy,
  libraryCandidates,
  libraryPreview,
  libraryError,
  onChooseLibrary,
  onPreviewPath,
  onImport,
  onCancelImport,
  progress,
  onClose,
}: ImportLibraryDialogProps) {
  const { t } = useTranslation();
  return (
    <div
      className="fixed inset-0 z-[1000] grid place-items-center bg-black/65 p-[1rem]"
      onClick={() => {
        if (!libraryBusy) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="storage-subdialog-title"
        className="max-h-[85vh] w-full max-w-[38rem] overflow-y-auto rounded-[0.75rem] bg-[var(--wb-bg-surface)] p-[1rem] text-[var(--wb-text-primary)]"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="mb-[0.75rem] flex items-center justify-between">
          <h3 id="storage-subdialog-title" className="text-[1rem]">
            {t("migration.dialogTitle")}
          </h3>
          <button
            type="button"
            disabled={libraryBusy}
            className={SETTINGS_ACTION_CLASS}
            onClick={onClose}
          >
            {t("common.close")}
          </button>
        </header>

        <button
          type="button"
          disabled={libraryBusy}
          className={SETTINGS_ACTION_CLASS}
          onClick={onChooseLibrary}
        >
          {libraryBusy ? t("migration.checking") : t("migration.chooseFolder")}
        </button>

        {!!libraryCandidates.length && !libraryPreview && (
          <div className="mt-[0.625rem] flex flex-col gap-[0.25rem]">
            {libraryCandidates.map((path) => (
              <button
                key={path}
                type="button"
                disabled={libraryBusy}
                className={`${SETTINGS_ACTION_CLASS} truncate text-left`}
                onClick={() => onPreviewPath(path)}
              >
                {cleanPath(path)}
              </button>
            ))}
          </div>
        )}

        {libraryError && (
          <p
            role="alert"
            className="mt-[0.5rem] text-[0.75rem] text-[var(--wb-danger)]"
          >
            {libraryError}
          </p>
        )}

        {libraryBusy && progress && (
          <div
            role="status"
            className="mt-3 text-xs text-[var(--wb-text-muted)]"
          >
            <p>{progress.stage}</p>
            <progress
              className="mt-1 w-full"
              max={progress.total || 1}
              value={progress.current}
            />
            <button
              type="button"
              className={`${SETTINGS_ACTION_CLASS} mt-2`}
              onClick={onCancelImport}
            >
              {t("migration.cancelImport")}
            </button>
          </div>
        )}

        {libraryPreview && (
          <div
            className={`${SETTINGS_PANEL_CLASS} mt-[0.625rem] text-[0.75rem]`}
          >
            <p className="break-all">{cleanPath(libraryPreview.sourcePath)}</p>
            <p className="mt-[0.375rem] text-[var(--wb-text-muted)]">
              {t("migration.previewSummary", {
                mods: libraryPreview.modsDetected,
                engines: libraryPreview.enginesDetected,
              })}
            </p>
            <p className="mt-[0.25rem] text-[var(--wb-text-muted)]">
              {t("migration.modResults", {
                imported: libraryPreview.modsImported,
                existing: libraryPreview.modsExisting,
                missing: libraryPreview.modsMissing,
                unsupported: libraryPreview.modsUnsupported,
              })}
            </p>
            <p className="mt-[0.2rem] text-[var(--wb-text-muted)]">
              {t("migration.engineResults", {
                imported: libraryPreview.enginesImported,
                existing: libraryPreview.enginesExisting,
                missing: libraryPreview.enginesMissing,
                unsupported: libraryPreview.enginesUnsupported,
              })}
            </p>
            {!!libraryPreview.missingFiles.length && (
              <p className="mt-[0.3rem] text-[var(--wb-danger)]">
                {t("migration.missingInstallPaths", {
                  count: libraryPreview.missingFiles.length,
                })}
              </p>
            )}
            <p className="mt-[0.375rem] text-[var(--wb-text-muted)]">
              {t("setup.migration.referencesInPlace")}
            </p>
            {libraryPreview.warnings
              .filter((warning) => warning.includes("V2 mod tags"))
              .map((warning) => (
                <p key={warning} className="mt-[0.25rem] text-[var(--wb-text-muted)]">
                  {t("setup.migration.tagsImported")}
                </p>
              ))}
            <button
              type="button"
              disabled={libraryBusy}
              className="mt-[0.625rem] rounded-[0.375rem] bg-[var(--wb-accent)] px-[0.75rem] py-[0.5rem] text-[0.8125rem] text-[var(--wb-bg-app)] disabled:opacity-50"
              onClick={() => onImport(libraryPreview.sourcePath)}
            >
              {libraryPreview.alreadyImported
                ? t("migration.importNewItems")
                : t("setup.migration.import")}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
