import { UiIcon } from "components/atoms/UiIcon";
import { useTranslation } from "react-i18next";

interface ModImportChoiceModalProps {
  onImportFolder: () => void;
  onImportArchive: () => void;
  onClose: () => void;
}

export function ModImportChoiceModal({
  onImportFolder,
  onImportArchive,
  onClose,
}: ModImportChoiceModalProps) {
  const { t } = useTranslation();
  return (
    <div
      className="fixed inset-0 z-[210] grid place-items-center bg-black/60 p-[1rem]"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="library-import-choice-title"
        className="w-full max-w-[26rem] rounded-[0.75rem] bg-[var(--wb-bg-surface)] p-[1.25rem] text-[var(--wb-text-topbar)] shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="mb-[1rem] flex items-center justify-between">
          <h2
            id="library-import-choice-title"
            className="text-[1.125rem] uppercase tracking-[0.04em]"
          >
            {t("library.importChoice.title")}
          </h2>
          <button
            type="button"
            aria-label={t("common.close")}
            onClick={onClose}
            className="grid h-[2rem] w-[2rem] place-items-center rounded-[0.375rem] border-0 bg-transparent text-[var(--wb-text-muted)] hover:text-[var(--wb-text-topbar)]"
          >
            <UiIcon name="close" className="h-[0.75rem] w-[0.75rem]" />
          </button>
        </header>
        <div className="grid grid-cols-2 gap-[0.75rem]">
          <button
            type="button"
            onClick={() => {
              onClose();
              onImportFolder();
            }}
            className="flex flex-col items-center justify-center gap-[0.625rem] rounded-[0.5rem] border-0 bg-[var(--wb-bg-control)] p-[1.25rem] text-[var(--wb-text-primary)] transition-colors hover:bg-[var(--wb-bg-control-hover)] hover:text-[var(--wb-accent)] cursor-pointer"
          >
            <UiIcon name="folder" className="h-[2rem] w-[2rem]" />
            <span className="text-[0.875rem]">
              {t("library.importChoice.folder")}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onImportArchive();
            }}
            className="flex flex-col items-center justify-center gap-[0.625rem] rounded-[0.5rem] border-0 bg-[var(--wb-bg-control)] p-[1.25rem] text-[var(--wb-text-primary)] transition-colors hover:bg-[var(--wb-bg-control-hover)] hover:text-[var(--wb-accent)] cursor-pointer"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-[2rem] w-[2rem] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.6px]"
              aria-hidden="true"
            >
              <path d="M21 8v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8" />
              <path d="M2 4h20v4H2z" />
              <path d="M10 12h4" />
            </svg>
            <span className="text-[0.875rem]">
              {t("library.importChoice.archive")}
            </span>
          </button>
        </div>
      </section>
    </div>
  );
}
