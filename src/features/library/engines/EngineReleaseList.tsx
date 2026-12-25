import type { EngineRelease } from "core/native/engines/engineService";
import { useTranslation } from "react-i18next";
import { dateLabel } from "features/library/engines/engineUi";

export function EngineReleaseList({
  search,
  onSearchChange,
  error,
  loading,
  visible,
  hasMore,
  moreLoading,
  onLoadMore,
  onSelectRelease,
}: {
  search: string;
  onSearchChange: (value: string) => void;
  error: string | null;
  loading: boolean;
  visible: EngineRelease[];
  hasMore: boolean;
  moreLoading: boolean;
  onLoadMore: () => void;
  onSelectRelease: (release: EngineRelease) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <label className="flex flex-col gap-[0.25rem] text-[0.75rem] text-[var(--wb-text-muted)]">
        <span className="sr-only">{t("search.engineVersions")}</span>
        <input
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder={t("search.engineVersions")}
          className="min-w-[8rem] rounded-[0.375rem] bg-[var(--wb-bg-surface)] px-[0.625rem] py-[0.5rem] text-[0.8125rem] text-[var(--wb-text-primary)] outline-none focus:ring-1 focus:ring-[var(--wb-accent)]"
        />
      </label>
      {error && (
        <p role="alert" className="text-[0.75rem] text-[var(--wb-danger)]">
          {error}
        </p>
      )}
      <div className="wb-mobile-hide-y-scrollbar min-h-0 flex-1 overflow-y-auto rounded-[0.375rem] bg-[var(--wb-bg-surface)] p-[0.25rem]">
        {loading ? (
          <p className="px-[0.625rem] py-[0.75rem] text-[0.8125rem] text-[var(--wb-text-muted)]">
            {t("engines.loadingReleases")}
          </p>
        ) : (
          visible.map((release) => (
            <button
              key={release.id}
              type="button"
              onClick={() => onSelectRelease(release)}
              className="flex w-full items-center gap-[0.625rem] rounded-[0.25rem] px-[0.625rem] py-[0.5rem] text-left transition-colors hover:bg-[var(--wb-bg-surface-hover)]"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[0.8125rem] text-[var(--wb-text-primary)]">
                  {release.version}
                </span>
                <span className="block truncate text-[0.6875rem] text-[var(--wb-text-muted)]">
                  {dateLabel(release.releasedAt)} · {release.releaseType}
                </span>
              </span>
              {release.installed && (
                <span className="text-[0.6875rem] text-[var(--wb-accent)]">
                  {t("engines.installed")}
                </span>
              )}
            </button>
          ))
        )}
        {!loading && visible.length === 0 && (
          <p className="px-[0.625rem] py-[0.75rem] text-[0.8125rem] text-[var(--wb-text-muted)]">
            {t("engines.noCompatibleReleases")}
          </p>
        )}
        {!loading && hasMore && (
          <button
            type="button"
            onClick={onLoadMore}
            disabled={moreLoading}
            className="w-full rounded-[0.25rem] px-[0.625rem] py-[0.5rem] text-left text-[0.75rem] text-[var(--wb-accent)] disabled:opacity-60"
          >
            {moreLoading ? "Loading…" : "Load more releases"}
          </button>
        )}
      </div>
    </>
  );
}
