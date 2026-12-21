import type { LegacyLibraryPreview } from "core/native/library/libraryService";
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
  onClose,
}: ImportLibraryDialogProps) {
  return (
    <div
      className="fixed inset-0 z-[1000] grid place-items-center bg-black/65 p-[1rem]"
      onClick={onClose}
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
            Import WeekBox Library
          </h3>
          <button
            type="button"
            className={SETTINGS_ACTION_CLASS}
            onClick={onClose}
          >
            Close
          </button>
        </header>

        <button
          type="button"
          disabled={libraryBusy}
          className={SETTINGS_ACTION_CLASS}
          onClick={onChooseLibrary}
        >
          {libraryBusy ? "Checking…" : "Choose library folder"}
        </button>

        {!!libraryCandidates.length && !libraryPreview && (
          <div className="mt-[0.625rem] flex flex-col gap-[0.25rem]">
            {libraryCandidates.map((path) => (
              <button
                key={path}
                type="button"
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

        {libraryPreview && (
          <div
            className={`${SETTINGS_PANEL_CLASS} mt-[0.625rem] text-[0.75rem]`}
          >
            <p className="break-all">{cleanPath(libraryPreview.sourcePath)}</p>
            <p className="mt-[0.375rem] text-[var(--wb-text-muted)]">
              {libraryPreview.modsDetected} mods ·{" "}
              {libraryPreview.enginesDetected} engines · no files copied
            </p>
            <p className="mt-[0.25rem] text-[var(--wb-text-muted)]">
              Mods: {libraryPreview.modsImported} imported ·{" "}
              {libraryPreview.modsExisting} existing ·{" "}
              {libraryPreview.modsMissing} missing ·{" "}
              {libraryPreview.modsUnsupported} unsupported
            </p>
            <p className="mt-[0.2rem] text-[var(--wb-text-muted)]">
              Engines: {libraryPreview.enginesImported} imported ·{" "}
              {libraryPreview.enginesExisting} existing ·{" "}
              {libraryPreview.enginesMissing} missing ·{" "}
              {libraryPreview.enginesUnsupported} unsupported
            </p>
            {!!libraryPreview.missingFiles.length && (
              <p className="mt-[0.3rem] text-[var(--wb-danger)]">
                {libraryPreview.missingFiles.length} missing installation
                path(s)
              </p>
            )}
            <button
              type="button"
              disabled={libraryBusy}
              className="mt-[0.625rem] rounded-[0.375rem] bg-[var(--wb-accent)] px-[0.75rem] py-[0.5rem] text-[0.8125rem] text-[var(--wb-bg-app)] disabled:opacity-50"
              onClick={() => onImport(libraryPreview.sourcePath)}
            >
              {libraryPreview.alreadyImported
                ? "Import new items"
                : "Import library"}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
