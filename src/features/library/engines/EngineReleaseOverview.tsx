import type {
  EngineAsset,
  EngineRelease,
} from "core/native/engines/engineService";
import { useTranslation } from "react-i18next";
import { dateLabel, formatSize } from "features/library/engines/engineUi";
import { MarkdownText } from "components/atoms/MarkdownText";

export function EngineReleaseOverview({
  selected,
  asset,
  error,
  onBack,
}: {
  selected: EngineRelease;
  asset: EngineAsset | null;
  error: string | null;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-[0.75rem]">
      <div className="flex items-center gap-[0.625rem]">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex h-[2.25rem] flex-none items-center gap-[0.375rem] rounded-[0.375rem] border-0 bg-[var(--wb-bg-surface)] px-[0.75rem] text-[0.8125rem] text-[var(--wb-text-primary)] transition-colors hover:bg-[var(--wb-bg-surface-hover)] hover:text-[var(--wb-accent)]"
        >
          <svg
            viewBox="0 0 14 14"
            className="h-[0.75rem] w-[0.75rem] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.7px]"
            aria-hidden="true"
          >
            <path d="M9 2.5 4.5 7 9 11.5" />
          </svg>
          {t("common.back")}
        </button>
        <div className="flex h-[2.25rem] min-w-0 flex-1 items-center rounded-[0.375rem] bg-[var(--wb-bg-surface)] px-[0.75rem]">
          <p className="truncate text-[0.75rem] text-[var(--wb-text-muted)]">
            {asset
              ? `${asset.name} · ${asset.sizeIsEstimate ? "about " : ""}${formatSize(asset.size)}${asset.sizeIsEstimate ? " estimated" : ""}`
              : selected.assets.length > 1
                ? "Choose an installation file when you install this release."
                : "No installation file available."}
          </p>
        </div>
        {selected.installed && (
          <span className="flex-none text-[0.75rem] text-[var(--wb-accent)]">
            {t("engines.installed")}
          </span>
        )}
      </div>
      {error && (
        <p role="alert" className="text-[0.75rem] text-[var(--wb-danger)]">
          {error}
        </p>
      )}
      <div className="wb-mobile-hide-y-scrollbar flex min-h-0 flex-1 flex-col gap-[0.625rem] overflow-y-auto rounded-[0.375rem] bg-[var(--wb-bg-surface)] px-[0.875rem] py-[0.75rem]">
        <div>
          <h4 className="text-[1rem] text-[var(--wb-text-primary)]">
            {selected.version}
          </h4>
          <p className="mt-[0.125rem] text-[0.75rem] text-[var(--wb-text-muted)]">
            {dateLabel(selected.releasedAt)} · {selected.releaseType}
          </p>
        </div>
        <div className="border-t border-[var(--wb-border-subtle)] pt-[0.625rem]">
          <p className="text-[0.7rem] uppercase tracking-[0.05em] text-[var(--wb-text-muted)]">
            {t("engines.releaseNotesTitle")}
          </p>
          {selected.notes?.trim() ? (
            <MarkdownText
              content={selected.notes.trim()}
              className="wb-font-inconsolata mt-[0.5rem]"
            />
          ) : (
            <p className="wb-font-inconsolata mt-[0.375rem] text-[0.75rem] leading-[1.45] text-[var(--wb-text-primary)]">
              {t("engines.noReleaseNotes")}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
