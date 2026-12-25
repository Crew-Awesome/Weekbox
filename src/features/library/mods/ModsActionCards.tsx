import { playUiSound } from "core/audio/uiSound";
import { useTranslation } from "react-i18next";

export function ImportModCard({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={() => {
        playUiSound("open");
        onClick();
      }}
      className="group relative flex aspect-video w-full min-w-0 flex-col items-center justify-center gap-[0.5rem] overflow-hidden rounded-[0.5rem] bg-[var(--wb-bg-surface)] p-[1rem] text-[var(--wb-text-muted)] transition-colors hover:bg-[var(--wb-bg-surface-hover)] hover:text-[var(--wb-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wb-accent)] cursor-pointer"
    >
      <svg
        viewBox="0 0 24 24"
        className="h-[2.25rem] w-[2.25rem] fill-none stroke-current [stroke-linecap:round] [stroke-width:1.8px]"
        aria-hidden="true"
      >
        <path d="M12 5v14M5 12h14" />
      </svg>
      <span className="text-[0.9375rem] uppercase tracking-[0.04em]">
        {t("library.importChoice.title")}
      </span>
    </button>
  );
}

export function NewCollectionCard({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="group relative pt-[1rem]">
      <div
        className="absolute top-0 left-1/2 z-0 aspect-video w-[92%] -translate-x-1/2 rounded-[0.5rem] bg-[var(--wb-bg-surface-hover)]"
        aria-hidden="true"
      />
      <button
        type="button"
        onClick={onClick}
        className="relative z-10 flex aspect-video w-full flex-col items-center justify-center gap-[0.5rem] overflow-hidden rounded-[0.5rem] bg-[var(--wb-bg-surface)] p-[1rem] text-[var(--wb-text-muted)] transition-colors hover:bg-[var(--wb-bg-surface-hover)] hover:text-[var(--wb-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wb-accent)] cursor-pointer"
      >
        <svg
          viewBox="0 0 24 24"
          className="h-[2.25rem] w-[2.25rem] fill-none stroke-current [stroke-linecap:round] [stroke-width:1.8px]"
          aria-hidden="true"
        >
          <path d="M12 5v14M5 12h14" />
        </svg>
        <span className="text-[0.9375rem] uppercase tracking-[0.04em]">
          {t("library.ui.newCollection")}
        </span>
      </button>
    </div>
  );
}
