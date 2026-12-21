import { useMemo } from "react";
import {
  cancelDownload,
  clearDownloadHistory,
  moveDownloadInQueue,
  pauseDownload,
  retryDownload,
  removeDownload,
  resumeDownload,
  type DownloadItem,
} from "core/native/downloads/downloadService";
import { useDownloads } from "features/downloads/useDownloads";
import { playUiSound } from "core/audio/uiSound";

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  const value = bytes / 1024 ** index;
  return `${value >= 100 ? value.toFixed(0) : value >= 10 ? value.toFixed(1) : value.toFixed(2)} ${units[index]}`;
}

function formatSpeed(bytes: number): string {
  return `${formatBytes(bytes)}/s`;
}

function formatRemaining(seconds?: number): string {
  if (seconds === undefined) return "Estimating";
  if (seconds <= 0) return "Almost done";
  if (seconds < 60) return `${seconds}s left`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `${minutes}m left`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m left`;
}

function Artwork({
  src,
  name,
  size = "h-[3.5rem] w-[3.5rem]",
}: {
  src?: string;
  name: string;
  size?: string;
}) {
  if (!src) return null;
  return (
    <img
      src={src}
      alt={`${name} artwork`}
      className={`${size} flex-none rounded-[0.375rem] object-cover`}
    />
  );
}

function ActivityGraph({
  network,
  disk,
}: {
  network: number[];
  disk: number[];
}) {
  const maxNetwork = Math.max(1, ...network);
  const maxDisk = Math.max(1, ...disk);
  const diskPoints = useMemo(
    () =>
      disk
        .map(
          (sample, index) =>
            `${(index / Math.max(1, disk.length - 1)) * 280},${56 - (sample / maxDisk) * 48}`,
        )
        .join(" "),
    [disk, maxDisk],
  );
  return (
    <div className="min-w-0">
      <div className="mb-[0.25rem] flex flex-wrap items-center justify-end gap-x-[0.75rem] text-[0.6875rem] uppercase tracking-[0.04em] text-[var(--wb-text-muted)]">
        <span className="flex items-center gap-[0.75rem]">
          <span>
            <i className="mr-[0.25rem] inline-block h-[0.375rem] w-[0.375rem] rounded-full bg-[var(--wb-accent)]" />
            Network
          </span>
          <span>
            <i className="mr-[0.25rem] inline-block h-[0.375rem] w-[0.375rem] rounded-full bg-[var(--wb-accent-muted)]" />
            Disk
          </span>
        </span>
      </div>
      <svg
        viewBox="0 0 280 60"
        preserveAspectRatio="none"
        role="img"
        aria-label="Live network and disk activity"
        className="h-[4rem] w-full overflow-visible"
      >
        {network.map((sample, index) => (
          <rect
            key={index}
            x={index * (280 / network.length) + 2}
            y={58 - (sample / maxNetwork) * 52}
            width="2.5"
            height={Math.max(1, (sample / maxNetwork) * 52)}
            rx="1.25"
            fill="var(--wb-accent)"
            opacity={sample ? 0.7 : 0.16}
          />
        ))}
        <polyline
          points={diskPoints}
          fill="none"
          stroke="var(--wb-accent-muted)"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

function ActivityPanel({
  active,
  networkSamples,
  diskSamples,
  totalDownloaded,
  peakSpeed,
  diskSpeed,
}: {
  active?: DownloadItem;
  networkSamples: number[];
  diskSamples: number[];
  totalDownloaded: number;
  peakSpeed: number;
  diskSpeed: number;
}) {
  return (
    <header
      className="relative isolate overflow-hidden rounded-t-[0.5rem] bg-[var(--wb-bg-stage)] text-[var(--wb-text-primary)]"
      aria-label="Download activity"
    >
      {active?.artwork && (
        <img
          src={active.artwork}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 h-full w-[58%] object-cover object-left opacity-90 [mask-image:linear-gradient(to_right,#000_0%,#000_48%,transparent_100%)] [-webkit-mask-image:linear-gradient(to_right,#000_0%,#000_48%,transparent_100%)]"
        />
      )}
      <div className="relative grid min-h-[10.5rem] gap-[1rem] p-[clamp(1rem,2.4vw,1.75rem)] md:grid-cols-[minmax(0,1fr)_minmax(22rem,0.9fr)] md:items-center">
        <div className="min-w-0 self-end" aria-hidden="true" />
        <div className="min-w-0">
          <ActivityGraph network={networkSamples} disk={diskSamples} />
          <dl className="mt-[0.75rem] grid grid-cols-2 gap-x-[1rem] gap-y-[0.625rem] sm:grid-cols-4 md:grid-cols-2 xl:grid-cols-4">
            <div>
              <dt className="text-[0.6875rem] uppercase tracking-[0.04em] text-[var(--wb-text-muted)]">
                Current speed
              </dt>
              <dd className="mt-[0.125rem] whitespace-nowrap font-[var(--wb-font-mono)] text-[1.125rem] tabular-nums leading-tight">
                {formatSpeed(active?.speedBytesPerSecond ?? 0)}
              </dd>
            </div>
            <div>
              <dt className="text-[0.6875rem] uppercase tracking-[0.04em] text-[var(--wb-text-muted)]">
                Peak speed
              </dt>
              <dd className="mt-[0.125rem] whitespace-nowrap font-[var(--wb-font-mono)] text-[1.125rem] tabular-nums leading-tight">
                {formatSpeed(peakSpeed)}
              </dd>
            </div>
            <div>
              <dt className="text-[0.6875rem] uppercase tracking-[0.04em] text-[var(--wb-text-muted)]">
                Downloaded
              </dt>
              <dd className="mt-[0.125rem] whitespace-nowrap font-[var(--wb-font-mono)] text-[1.125rem] tabular-nums leading-tight">
                {formatBytes(totalDownloaded)}
              </dd>
            </div>
            <div>
              <dt className="text-[0.6875rem] uppercase tracking-[0.04em] text-[var(--wb-text-muted)]">
                Disk throughput
              </dt>
              <dd className="mt-[0.125rem] whitespace-nowrap font-[var(--wb-font-mono)] text-[1.125rem] tabular-nums leading-tight">
                {formatSpeed(diskSpeed)}
              </dd>
            </div>
          </dl>
        </div>
      </div>
    </header>
  );
}
function ProgressBar({ progress }: { progress: number }) {
  const value = Math.min(100, Math.max(0, progress));
  return (
    <div
      className="h-[6px] min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--wb-bg-control-hover)]"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
    >
      <div
        className="h-full rounded-full bg-[var(--wb-accent)] transition-[width] duration-200"
        style={{ width: `${value}%` }}
      />
    </div>
  );
}

function ActiveDownload({
  item,
  onPause,
  onResume,
  onCancel,
}: {
  item: DownloadItem;
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
}) {
  const busy = item.status === "installing";
  const actions = (
    <div className="flex flex-none items-center gap-[0.25rem]">
      {!busy && (
        <button
          type="button"
          onClick={item.status === "paused" ? onResume : onPause}
          aria-label={
            item.status === "paused" ? "Resume download" : "Pause download"
          }
          title={item.status === "paused" ? "Resume" : "Pause"}
          className="grid h-[2rem] w-[2rem] place-items-center rounded-[0.375rem] bg-[var(--wb-bg-control)] text-[var(--wb-text-dropdown)] transition-colors hover:bg-[var(--wb-bg-control-hover)] hover:text-[var(--wb-accent)]"
        >
          {item.status === "paused" ? (
            <svg
              viewBox="0 0 16 16"
              className="h-[0.875rem] w-[0.875rem] fill-current"
              aria-hidden="true"
            >
              <path d="M4.5 2.75a.75.75 0 0 1 1.13-.65l6.1 3.5a2.75 2.75 0 0 1 0 4.8l-6.1 3.5a.75.75 0 0 1-1.13-.65Z" />
            </svg>
          ) : (
            <svg
              viewBox="0 0 16 16"
              className="h-[0.875rem] w-[0.875rem] fill-current"
              aria-hidden="true"
            >
              <path d="M4 3.25c0-.41.34-.75.75-.75h1.5c.41 0 .75.34.75.75v9.5c0 .41-.34.75-.75.75h-1.5a.75.75 0 0 1-.75-.75zm5 0c0-.41.34-.75.75-.75h1.5c.41 0 .75.34.75.75v9.5c0 .41-.34.75-.75.75h-1.5a.75.75 0 0 1-.75-.75z" />
            </svg>
          )}
        </button>
      )}
      <button
        type="button"
        onClick={onCancel}
        aria-label="Cancel download"
        title="Cancel"
        className="grid h-[2rem] w-[2rem] place-items-center rounded-[0.375rem] bg-[var(--wb-bg-control)] text-[var(--wb-text-dropdown)] transition-colors hover:bg-[var(--wb-bg-control-hover)] hover:text-[var(--wb-danger)]"
      >
        <svg
          viewBox="0 0 16 16"
          className="h-[0.875rem] w-[0.875rem] fill-none stroke-current [stroke-linecap:round] [stroke-width:1.8px]"
          aria-hidden="true"
        >
          <path d="m4 4 8 8m0-8-8 8" />
        </svg>
      </button>
    </div>
  );
  const details = (
    <div className="min-w-0 flex-1">
      <ProgressBar progress={item.progress} />
      <p className="mt-[0.25rem] truncate text-[0.6875rem] text-[var(--wb-text-muted)]">
        {formatBytes(item.transferredBytes)}
        {item.totalBytes
          ? ` of ${formatBytes(item.totalBytes)}`
          : " transferred"}{" "}
        | {busy ? "Preparing files" : formatRemaining(item.remainingSeconds)}
      </p>
    </div>
  );
  return (
    <section
      className="wb-download-active-surface relative flex min-h-[4.75rem] flex-wrap items-center gap-[0.75rem] px-[clamp(0.75rem,1.5vw,1.125rem)] py-[0.625rem] sm:flex-nowrap"
      aria-label="Active download"
    >
      <div className="flex min-w-0 flex-1 items-center gap-[0.75rem]">
        <Artwork
          src={item.artwork}
          name={item.name}
          size="h-[3rem] w-[5.333rem]"
        />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[0.9375rem] text-[var(--wb-text-primary)]">
            {item.name}
          </h2>
          <p className="mt-[0.125rem] truncate text-[0.6875rem] uppercase tracking-[0.04em] text-[var(--wb-text-muted)]">
            {busy
              ? "Installing"
              : item.status === "paused"
                ? "Paused"
                : "Downloading"}
          </p>
        </div>
      </div>
      <div className="hidden min-w-[12rem] flex-[1.15] items-center gap-[0.625rem] sm:flex">
        {details}
        <span className="w-[2.5rem] flex-none text-right font-[var(--wb-font-mono)] text-[0.8125rem] tabular-nums text-[var(--wb-text-primary)]">
          {Math.floor(item.progress)}%
        </span>
      </div>
      {actions}
      <div className="flex min-w-full items-center gap-[0.625rem] sm:hidden">
        {details}
        <span className="w-[2.5rem] flex-none text-right font-[var(--wb-font-mono)] text-[0.75rem] tabular-nums text-[var(--wb-text-primary)]">
          {Math.floor(item.progress)}%
        </span>
      </div>
    </section>
  );
}
function QueueRow({
  item,
  index,
  count,
  onMove,
  onPrioritize,
  onRemove,
}: {
  item: DownloadItem;
  index: number;
  count: number;
  onMove: (direction: number) => void;
  onPrioritize: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="flex items-center gap-[0.75rem] rounded-[0.375rem] px-[0.5rem] py-[0.5rem] transition-colors hover:bg-[var(--wb-bg-stage)]">
      <Artwork
        src={item.artwork}
        name={item.name}
        size="h-[2.5rem] w-[4.444rem]"
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[0.875rem] text-[var(--wb-text-primary)]">
          {item.name}
        </p>
        <p className="mt-[0.125rem] text-[0.6875rem] uppercase tracking-[0.04em] text-[var(--wb-text-muted)]">
          {item.kind} · Up next
        </p>
      </div>
      <div className="flex flex-none items-center gap-[0.1875rem]">
        <button
          type="button"
          aria-label={`Move ${item.name} up`}
          disabled={index === 0}
          onClick={() => onMove(-1)}
          className="grid h-[1.75rem] w-[1.75rem] place-items-center rounded-[0.25rem] bg-transparent text-[var(--wb-text-muted)] transition-colors enabled:hover:bg-[var(--wb-bg-control)] enabled:hover:text-[var(--wb-text-topbar)] disabled:opacity-30"
        >
          <svg
            viewBox="0 0 16 16"
            className="h-[0.75rem] w-[0.75rem] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.8px]"
            aria-hidden="true"
          >
            <path d="m3 10 5-5 5 5" />
          </svg>
        </button>
        <button
          type="button"
          aria-label={`Move ${item.name} down`}
          disabled={index === count - 1}
          onClick={() => onMove(1)}
          className="grid h-[1.75rem] w-[1.75rem] place-items-center rounded-[0.25rem] bg-transparent text-[var(--wb-text-muted)] transition-colors enabled:hover:bg-[var(--wb-bg-control)] enabled:hover:text-[var(--wb-text-topbar)] disabled:opacity-30"
        >
          <svg
            viewBox="0 0 16 16"
            className="h-[0.75rem] w-[0.75rem] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.8px]"
            aria-hidden="true"
          >
            <path d="m3 6 5 5 5-5" />
          </svg>
        </button>
        <button
          type="button"
          aria-label={`Prioritize ${item.name}`}
          onClick={onPrioritize}
          title="Move to the front"
          className="grid h-[1.75rem] w-[1.75rem] place-items-center rounded-[0.25rem] bg-transparent text-[var(--wb-text-muted)] transition-colors hover:bg-[var(--wb-bg-control)] hover:text-[var(--wb-accent)]"
        >
          <svg
            viewBox="0 0 16 16"
            className="h-[0.75rem] w-[0.75rem] fill-current"
            aria-hidden="true"
          >
            <path d="M8 1.5 13.5 7H9.25v7h-2.5V7H2z" />
          </svg>
        </button>
        <button
          type="button"
          aria-label={`Remove ${item.name} from queue`}
          onClick={onRemove}
          className="grid h-[1.75rem] w-[1.75rem] place-items-center rounded-[0.25rem] bg-transparent text-[var(--wb-text-muted)] transition-colors hover:bg-[var(--wb-bg-control)] hover:text-[var(--wb-danger)]"
        >
          <svg
            viewBox="0 0 16 16"
            className="h-[0.75rem] w-[0.75rem] fill-none stroke-current [stroke-linecap:round] [stroke-width:1.8px]"
            aria-hidden="true"
          >
            <path d="m4 4 8 8m0-8-8 8" />
          </svg>
        </button>
      </div>
    </div>
  );
}

function HistoryRow({
  item,
  onRemove,
  onRetry,
}: {
  item: DownloadItem;
  onRemove: () => void;
  onRetry: () => void;
}) {
  const completed = item.status === "completed";
  return (
    <div className="flex items-center gap-[0.75rem] rounded-[0.375rem] px-[0.5rem] py-[0.5rem] transition-colors hover:bg-[var(--wb-bg-stage)]">
      <Artwork
        src={item.artwork}
        name={item.name}
        size="h-[2.5rem] w-[4.444rem]"
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[0.875rem] text-[var(--wb-text-primary)]">
          {item.name}
        </p>
        <p
          className={`mt-[0.125rem] truncate text-[0.6875rem] ${completed || item.status === "cancelled" ? "text-[var(--wb-text-muted)]" : "text-[var(--wb-danger)]"}`}
        >
          {completed
            ? `${item.kind} · ${formatBytes(item.transferredBytes)}`
            : item.error || "Cancelled"}
        </p>
      </div>
      {completed && (
        <span className="flex-none text-[0.6875rem] uppercase tracking-[0.04em] text-[var(--wb-accent-muted)]">
          Complete
        </span>
      )}
      {item.status === "failed" && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-[0.3rem] px-[0.5rem] py-[0.35rem] text-[0.75rem] text-[var(--wb-accent)] hover:bg-[var(--wb-bg-control)]"
        >
          Retry
        </button>
      )}
      <button
        type="button"
        aria-label={`Remove ${item.name} from history`}
        onClick={onRemove}
        className="grid h-[1.75rem] w-[1.75rem] flex-none place-items-center rounded-[0.25rem] bg-transparent text-[var(--wb-text-muted)] transition-colors hover:bg-[var(--wb-bg-control)] hover:text-[var(--wb-text-topbar)]"
      >
        <svg
          viewBox="0 0 16 16"
          className="h-[0.75rem] w-[0.75rem] fill-none stroke-current [stroke-linecap:round] [stroke-width:1.8px]"
          aria-hidden="true"
        >
          <path d="m4 4 8 8m0-8-8 8" />
        </svg>
      </button>
    </div>
  );
}

export function DownloadsView() {
  const { snapshot, networkSamples, diskSamples, error, setError } =
    useDownloads();
  const active = snapshot.items.find((item) =>
    ["downloading", "paused", "installing"].includes(item.status),
  );
  const queued = snapshot.items.filter((item) => item.status === "queued");
  const completed = snapshot.items
    .filter((item) => item.status === "completed")
    .reverse();
  const failed = snapshot.items
    .filter((item) => ["failed", "cancelled"].includes(item.status))
    .reverse();

  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  return (
    <main
      className="wb-mobile-hide-y-scrollbar flex min-h-0 flex-1 flex-col gap-[0.75rem] overflow-y-auto p-[clamp(1rem,2.5vw,1.75rem)]"
      aria-label="Downloads"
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
              Up next{" "}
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
                onMove={(direction) =>
                  void run(() => moveDownloadInQueue(item.id, direction))
                }
                onPrioritize={() =>
                  void run(() => moveDownloadInQueue(item.id, -100))
                }
                onRemove={() => {
                  playUiSound("trash");
                  void run(() => removeDownload(item.id));
                }}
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
              Completed{" "}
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
              Clear history
            </button>
          </div>
          <div>
            {completed.map((item) => (
              <HistoryRow
                key={item.id}
                item={item}
                onRetry={() => void run(() => retryDownload(item.id))}
                onRemove={() => {
                  playUiSound("trash");
                  void run(() => removeDownload(item.id));
                }}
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
              Failed{" "}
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
              Clear history
            </button>
          </div>
          <div>
            {failed.map((item) => (
              <HistoryRow
                key={item.id}
                item={item}
                onRetry={() => {
                  playUiSound("refresh");
                  void run(() => retryDownload(item.id));
                }}
                onRemove={() => {
                  playUiSound("trash");
                  void run(() => removeDownload(item.id));
                }}
              />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
