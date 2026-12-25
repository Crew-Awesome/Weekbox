import { useCallback, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  cancelDownload,
  clearDownloadHistory,
  moveDownloadInQueue,
  pauseDownload,
  removeDownload,
  resumeDownload,
  retryDownload,
} from "core/native/downloads/downloadService";
import { playUiSound } from "core/audio/uiSound";
import { ActivityPanel } from "features/downloads/DownloadActivityPanel";
import {
  ActiveDownload,
  HistoryRow,
  QueueRow,
} from "features/downloads/DownloadRows";
import { useDownloads } from "features/downloads/useDownloads";

export function DownloadsView({
  onActiveArtworkChange,
}: {
  onActiveArtworkChange?: (artwork?: string) => void;
} = {}) {
  const { t } = useTranslation();
  const { snapshot, networkSamples, diskSamples, error, setError } =
    useDownloads();

  const { active, queued, completed, failed } = useMemo(() => {
    const nextQueued: typeof snapshot.items = [];
    const nextCompleted: typeof snapshot.items = [];
    const nextFailed: typeof snapshot.items = [];
    let nextActive: (typeof snapshot.items)[number] | undefined;

    for (const item of snapshot.items) {
      if (
        !nextActive &&
        (item.status === "downloading" ||
          item.status === "paused" ||
          item.status === "installing")
      ) {
        nextActive = item;
      } else if (item.status === "queued") {
        nextQueued.push(item);
      } else if (item.status === "completed") {
        nextCompleted.push(item);
      } else if (item.status === "failed" || item.status === "cancelled") {
        nextFailed.push(item);
      }
    }

    nextCompleted.reverse();
    nextFailed.reverse();
    return {
      active: nextActive,
      queued: nextQueued,
      completed: nextCompleted,
      failed: nextFailed,
    };
  }, [snapshot.items]);

  useEffect(() => {
    onActiveArtworkChange?.(active?.artwork);
  }, [active?.artwork, onActiveArtworkChange]);

  const run = useCallback(
    async (action: () => Promise<unknown>) => {
      setError(null);
      try {
        await action();
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : String(reason));
      }
    },
    [setError],
  );

  const handleMove = useCallback(
    (id: string, direction: number) =>
      void run(() => moveDownloadInQueue(id, direction)),
    [run],
  );
  const handlePrioritize = useCallback(
    (id: string) => void run(() => moveDownloadInQueue(id, -100)),
    [run],
  );
  const handleRemove = useCallback(
    (id: string) => {
      playUiSound("trash");
      void run(() => removeDownload(id));
    },
    [run],
  );
  const handleRetry = useCallback(
    (id: string, isFailed: boolean) => {
      if (isFailed) playUiSound("refresh");
      void run(() => retryDownload(id));
    },
    [run],
  );

  return (
    <main
      className="wb-mobile-hide-y-scrollbar flex min-h-0 flex-1 flex-col gap-[0.75rem] overflow-y-auto p-[clamp(1rem,2.5vw,1.75rem)]"
      aria-label={t("downloads.title")}
    >
      <div className="overflow-hidden rounded-[0.5rem]">
        <ActivityPanel
          active={active}
          networkSamples={networkSamples}
          diskSamples={diskSamples}
          totalDownloaded={snapshot.downloadedBytes}
          peakSpeed={snapshot.peakSpeedBytesPerSecond}
          diskSpeed={snapshot.diskBytesPerSecond}
        />
        {active && (
          <ActiveDownload
            item={active}
            onPause={() => {
              playUiSound("toggleOff");
              void run(() => pauseDownload(active.id));
            }}
            onResume={() => {
              playUiSound("toggleOn");
              void run(() => resumeDownload(active.id));
            }}
            onCancel={() => {
              playUiSound("trash");
              void run(() => cancelDownload(active.id));
            }}
          />
        )}
      </div>
      {error && (
        <p
          role="alert"
          className="rounded-[0.375rem] bg-[var(--wb-bg-surface)] px-[0.75rem] py-[0.625rem] text-[0.8125rem] text-[var(--wb-danger)]"
        >
          {error}
        </p>
      )}
      {queued.length > 0 && (
        <section
          className="wb-download-queue-surface overflow-hidden rounded-[0.5rem] p-[clamp(0.5rem,1.2vw,0.75rem)]"
          aria-labelledby="downloads-up-next"
        >
          <div className="mb-[0.25rem] flex items-center justify-between px-[0.5rem] pt-[0.125rem]">
            <h2
              id="downloads-up-next"
              className="text-[0.9375rem] uppercase tracking-[0.04em] text-[var(--wb-text-primary)]"
            >
              {t("downloads.upNext")}{" "}
              <span className="text-[var(--wb-text-muted)]">
                ({queued.length})
              </span>
            </h2>
          </div>
          <div>
            {queued.map((item, index) => (
              <QueueRow
                key={item.id}
                item={item}
                index={index}
                count={queued.length}
                onMove={handleMove}
                onPrioritize={handlePrioritize}
                onRemove={handleRemove}
              />
            ))}
          </div>
        </section>
      )}
      {completed.length > 0 && (
        <section
          className="wb-download-active-surface overflow-hidden rounded-[0.5rem] p-[clamp(0.5rem,1.2vw,0.75rem)]"
          aria-labelledby="downloads-completed"
        >
          <div className="mb-[0.25rem] flex items-center justify-between gap-[1rem] px-[0.5rem] pt-[0.125rem]">
            <h2
              id="downloads-completed"
              className="text-[0.9375rem] uppercase tracking-[0.04em] text-[var(--wb-text-primary)]"
            >
              {t("downloads.historyCompleted")}{" "}
              <span className="text-[var(--wb-text-muted)]">
                ({completed.length})
              </span>
            </h2>
            <button
              type="button"
              onClick={() => {
                playUiSound("trash");
                void run(() => clearDownloadHistory("completed"));
              }}
              className="rounded-[0.375rem] bg-transparent px-[0.5rem] py-[0.375rem] text-[0.75rem] text-[var(--wb-text-muted)] transition-colors hover:text-[var(--wb-accent)]"
            >
              {t("downloads.clearHistory")}
            </button>
          </div>
          <div>
            {completed.map((item) => (
              <HistoryRow
                key={item.id}
                item={item}
                onRetry={handleRetry}
                onRemove={handleRemove}
              />
            ))}
          </div>
        </section>
      )}
      {failed.length > 0 && (
        <section
          className="wb-download-active-surface overflow-hidden rounded-[0.5rem] p-[clamp(0.5rem,1.2vw,0.75rem)]"
          aria-labelledby="downloads-failed"
        >
          <div className="mb-[0.25rem] flex items-center justify-between gap-[1rem] px-[0.5rem] pt-[0.125rem]">
            <h2
              id="downloads-failed"
              className="text-[0.9375rem] uppercase tracking-[0.04em] text-[var(--wb-text-primary)]"
            >
              {t("downloads.failed")}{" "}
              <span className="text-[var(--wb-text-muted)]">
                ({failed.length})
              </span>
            </h2>
            <button
              type="button"
              onClick={() => {
                playUiSound("trash");
                void run(() => clearDownloadHistory("failed"));
              }}
              className="rounded-[0.375rem] bg-transparent px-[0.5rem] py-[0.375rem] text-[0.75rem] text-[var(--wb-text-muted)] transition-colors hover:text-[var(--wb-accent)]"
            >
              {t("downloads.clearHistory")}
            </button>
          </div>
          <div>
            {failed.map((item) => (
              <HistoryRow
                key={item.id}
                item={item}
                onRetry={handleRetry}
                onRemove={handleRemove}
              />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
