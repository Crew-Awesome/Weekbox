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

  useEffect(() => {
    liveRates.current = {
      network:
        snapshot.items.find((item) => item.status === "downloading")
          ?.speedBytesPerSecond ?? 0,
      disk: snapshot.diskBytesPerSecond,
    };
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
    const timer = window.setInterval(() => {
      setNetworkSamples((samples) => [
        ...samples.slice(1),
        liveRates.current.network,
      ]);
      setDiskSamples((samples) => [
        ...samples.slice(1),
        liveRates.current.disk,
      ]);
    }, 500);
    return () => window.clearInterval(timer);
  }, []);

  return { snapshot, networkSamples, diskSamples, error, setError };
}
