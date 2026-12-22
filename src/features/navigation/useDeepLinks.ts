import { useEffect, useRef } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrent, onOpenUrl } from "@tauri-apps/plugin-deep-link";

const WEEKBOX_MOD_DEEP_LINK = /^weekbox:\/\/\/?mod\/(\d+)(?:[/?#]|$)/i;

let initialDeepLinkHandled = false;

export function parseWeekboxModDeepLink(url: string): number | null {
  const match = url.trim().match(WEEKBOX_MOD_DEEP_LINK);
  if (!match) return null;
  const modId = Number(match[1]);
  return Number.isSafeInteger(modId) && modId > 0 ? modId : null;
}

export function useDeepLinks(onOpenMod: (modId: number) => void) {
  const onOpenModRef = useRef(onOpenMod);
  onOpenModRef.current = onOpenMod;

  useEffect(() => {
    if (!isTauri()) return;
    let cancelled = false;
    let unlisten: (() => void) | undefined;

    const handleUrls = (urls: string[] | null) => {
      if (!urls || urls.length === 0) return;
      for (const url of urls) {
        const modId = parseWeekboxModDeepLink(url);
        if (modId) {
          onOpenModRef.current(modId);
          return;
        }
      }
    };

    if (!initialDeepLinkHandled) {
      void getCurrent()
        .then((urls) => {
          if (cancelled || initialDeepLinkHandled) return;
          initialDeepLinkHandled = true;
          handleUrls(urls);
        })
        .catch(() => undefined);
    }

    void onOpenUrl((urls) => {
      if (!cancelled) handleUrls(urls);
    })
      .then((fn) => {
        if (cancelled) fn();
        else unlisten = fn;
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);
}
