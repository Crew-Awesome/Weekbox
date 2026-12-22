import { useEffect, useRef, useState } from "react";
import {
  getDownloadSnapshot,
  listenForDownloadUpdates,
  type DownloadSnapshot,
} from "core/native/downloads/downloadService";

const emptySnapshot: DownloadSnapshot = {
  items: [],
  downloadedBytes: 0,
  peakSpeedBytesPerSecond: 0,
  diskBytesPerSecond: 0,
};

function shiftSamples(samples: number[], nextValue: number): number[] {
  if (nextValue === 0 && samples.every((value) => value === 0)) {
    return samples;
  }
  return [...samples.slice(1), nextValue];
}

export function useDownloads() {
  const [snapshot, setSnapshot] = useState(emptySnapshot);
  const [networkSamples, setNetworkSamples] = useState<number[]>(() =>
    Array(36).fill(0),
  );
  const [diskSamples, setDiskSamples] = useState<number[]>(() =>
    Array(36).fill(0),
  );
  const [error, setError] = useState<string | null>(null);
  const liveRates = useRef({ network: 0, disk: 0 });
  const hasNonZeroHistory = useRef(false);

  const hasActiveActivity = snapshot.items.some(
    (item) =>
      item.status === "downloading" ||
      item.status === "installing" ||
      item.speedBytesPerSecond > 0,
  ) || snapshot.diskBytesPerSecond > 0;

  useEffect(() => {
    const network =
      snapshot.items.find((item) => item.status === "downloading")
        ?.speedBytesPerSecond ?? 0;
    const disk = snapshot.diskBytesPerSecond;
    liveRates.current = { network, disk };
    if (network > 0 || disk > 0) {
      hasNonZeroHistory.current = true;
    }
  }, [snapshot]);

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | undefined;
    void listenForDownloadUpdates((next) => {
      if (active) setSnapshot(next);
    })
      .then((stop) => {
        if (active) unlisten = stop;
        else stop();
      })
      .catch((reason: unknown) => {
        if (active)
          setError(reason instanceof Error ? reason.message : String(reason));
      });
    void getDownloadSnapshot()
      .then((next) => {
        if (active) setSnapshot(next);
      })
      .catch((reason: unknown) => {
        if (active)
          setError(reason instanceof Error ? reason.message : String(reason));
      });
    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    if (!hasActiveActivity && !hasNonZeroHistory.current) return;

    const timer = window.setInterval(() => {
      const { network, disk } = liveRates.current;
      let stillActive = network > 0 || disk > 0;

      setNetworkSamples((samples) => {
        const next = shiftSamples(samples, network);
        if (next !== samples && next.some((value) => value > 0)) {
          stillActive = true;
        }
        return next;
      });
      setDiskSamples((samples) => {
        const next = shiftSamples(samples, disk);
        if (next !== samples && next.some((value) => value > 0)) {
          stillActive = true;
        }
        return next;
      });

      if (!stillActive) {
        hasNonZeroHistory.current = false;
        window.clearInterval(timer);
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [hasActiveActivity]);

  return { snapshot, networkSamples, diskSamples, error, setError };
}
