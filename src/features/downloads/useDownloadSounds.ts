import { useEffect } from "react";
import { playUiSound } from "core/audio/uiSound";
import {
  getDownloadSnapshot,
  listenForDownloadUpdates,
  type DownloadSnapshot,
} from "core/native/downloads/downloadService";

export function useDownloadSounds() {
  useEffect(() => {
    let active = true;
    let initialized = false;
    let statuses = new Map<
      string,
      DownloadSnapshot["items"][number]["status"]
    >();
    let unlisten: (() => void) | undefined;
    const update = (snapshot: DownloadSnapshot) => {
      if (!initialized) {
        initialized = true;
        statuses = new Map(
          snapshot.items.map((item) => [item.id, item.status]),
        );
        return;
      }
      for (const item of snapshot.items) {
        const previous = statuses.get(item.id);
        if (item.status === "downloading" && previous !== "downloading")
          playUiSound("downloadStart");
        if (
          item.status === "completed" &&
          previous !== "completed" &&
          (previous === "installing" || previous === "downloading")
        )
          playUiSound("downloadFinish");
      }
      statuses = new Map(snapshot.items.map((item) => [item.id, item.status]));
    };
    void listenForDownloadUpdates((snapshot) => {
      if (active) update(snapshot);
    })
      .then((stop) => {
        if (active) unlisten = stop;
        else stop();
      })
      .catch(() => undefined);
    void getDownloadSnapshot()
      .then((snapshot) => {
        if (active) update(snapshot);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      unlisten?.();
    };
  }, []);
}
