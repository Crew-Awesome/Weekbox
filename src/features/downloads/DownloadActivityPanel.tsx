import { memo, useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { DownloadItem } from "core/native/downloads/downloadService";
import { useIsMobile } from "features/display/useIsMobile";
import { formatBytes, formatSpeed } from "features/downloads/downloadFormat";

const ActivityGraph = memo(function ActivityGraph({
  network,
  disk,
  showLegend,
}: {
  network: number[];
  disk: number[];
  showLegend: boolean;
}) {
  const { t } = useTranslation();
  const maxNetwork = useMemo(() => Math.max(1, ...network), [network]);
  const maxDisk = useMemo(() => Math.max(1, ...disk), [disk]);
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
  const barStep = 280 / network.length;

  return (
    <div className="min-w-0">
      {showLegend && (
        <div className="mb-[0.25rem] flex flex-wrap items-center justify-end gap-x-[0.75rem] text-[0.6875rem] uppercase tracking-[0.04em] text-[var(--wb-text-muted)]">
          <span className="flex items-center gap-[0.75rem]">
            <span>
              <i className="mr-[0.25rem] inline-block h-[0.375rem] w-[0.375rem] rounded-full bg-[var(--wb-accent)]" />
              {t("downloads.network")}
            </span>
            <span>
              <i className="mr-[0.25rem] inline-block h-[0.375rem] w-[0.375rem] rounded-full bg-[var(--wb-accent-muted)]" />
              {t("downloads.disk")}
            </span>
          </span>
        </div>
      )}
      <svg
        viewBox="0 0 280 60"
        preserveAspectRatio="none"
        role="img"
        aria-label={t("nav.downloadActivity")}
        className="h-[4rem] w-full overflow-visible"
      >
        {network.map((sample, index) => (
          <rect
            key={index}
            x={index * barStep + 2}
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
});

export function ActivityPanel({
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
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  return (
    <header
      className="relative isolate overflow-hidden rounded-t-[0.5rem] bg-[var(--wb-bg-stage)] text-[var(--wb-text-primary)]"
      aria-label={t("nav.downloadActivity")}
    >
      {!isMobile && active?.artwork && (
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
          <ActivityGraph
            network={networkSamples}
            disk={diskSamples}
            showLegend={!isMobile}
          />
          <dl className="mt-[0.75rem] grid grid-cols-2 gap-x-[1rem] gap-y-[0.625rem] sm:grid-cols-4 md:grid-cols-2 xl:grid-cols-4">
            <div>
              <dt className="text-[0.6875rem] uppercase tracking-[0.04em] text-[var(--wb-text-muted)]">
                {t("downloads.currentSpeed")}
              </dt>
              <dd className="mt-[0.125rem] whitespace-nowrap font-[var(--wb-font-mono)] text-[1.125rem] tabular-nums leading-tight">
                {formatSpeed(active?.speedBytesPerSecond ?? 0)}
              </dd>
            </div>
            <div>
              <dt className="text-[0.6875rem] uppercase tracking-[0.04em] text-[var(--wb-text-muted)]">
                {t("downloads.peakSpeed")}
              </dt>
              <dd className="mt-[0.125rem] whitespace-nowrap font-[var(--wb-font-mono)] text-[1.125rem] tabular-nums leading-tight">
                {formatSpeed(peakSpeed)}
              </dd>
            </div>
            <div>
              <dt className="text-[0.6875rem] uppercase tracking-[0.04em] text-[var(--wb-text-muted)]">
                {t("downloads.downloaded")}
              </dt>
              <dd className="mt-[0.125rem] whitespace-nowrap font-[var(--wb-font-mono)] text-[1.125rem] tabular-nums leading-tight">
                {formatBytes(totalDownloaded)}
              </dd>
            </div>
            <div>
              <dt className="text-[0.6875rem] uppercase tracking-[0.04em] text-[var(--wb-text-muted)]">
                {isMobile ? "Storage throughput" : "Disk throughput"}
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
