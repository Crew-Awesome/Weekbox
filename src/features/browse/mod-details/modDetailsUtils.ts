import type { MouseEvent } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";

export type GalleryItem =
  | { kind: "video"; url: string; thumbnailUrl?: string }
  | { kind: "image"; url: string; thumbnailUrl: string };

export const GALLERY_OFFSETS = [-2, -1, 0, 1, 2] as const;
export type GalleryOffset = (typeof GALLERY_OFFSETS)[number];

export function galleryOffsetClass(
  offset: GalleryOffset,
  isMobile: boolean,
): string {
  if (isMobile) {
    const mobileClasses: Record<GalleryOffset, string> = {
      [-2]: "left-[-6%] z-0 w-[12%] h-[82%] opacity-0 pointer-events-none",
      [-1]: "left-[6%] z-10 w-[12%] h-[82%] opacity-75 hover:opacity-100",
      [0]: "left-1/2 z-20 w-[86%] aspect-video opacity-100",
      [1]: "left-[94%] z-10 w-[12%] h-[82%] opacity-75 hover:opacity-100",
      [2]: "left-[106%] z-0 w-[12%] h-[82%] opacity-0 pointer-events-none",
    };
    return mobileClasses[offset];
  }

  const desktopClasses: Record<GalleryOffset, string> = {
    [-2]: "left-[-9%] z-0 w-[16%] h-[82%] opacity-0 pointer-events-none",
    [-1]: "left-[6.5%] z-10 w-[13%] h-[82%] opacity-75 hover:opacity-100",
    [0]: "left-1/2 z-20 w-[72%] aspect-video opacity-100",
    [1]: "left-[93.5%] z-10 w-[13%] h-[82%] opacity-75 hover:opacity-100",
    [2]: "left-[109%] z-0 w-[16%] h-[82%] opacity-0 pointer-events-none",
  };
  return desktopClasses[offset];
}

export function safeExternalUrl(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

export function gameBananaModId(url: string): number | undefined {
  try {
    const parsed = new URL(url);
    if (
      parsed.hostname !== "gamebanana.com" &&
      parsed.hostname !== "www.gamebanana.com"
    ) {
      return undefined;
    }
    const match = parsed.pathname.match(/^\/mods\/(\d+)(?:\/|$)/);
    const modId = match ? Number(match[1]) : undefined;
    return modId && Number.isSafeInteger(modId) ? modId : undefined;
  } catch {
    return undefined;
  }
}

export function openExternalLink(
  event: MouseEvent<HTMLAnchorElement>,
  url: string,
) {
  if (!isTauri()) return;
  event.preventDefault();
  void openUrl(url).catch((error: unknown) =>
    console.error("Could not open description link", error),
  );
}

export function videoEmbedUrl(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    if (parsed.hostname === "youtu.be") {
      return `https://www.youtube-nocookie.com/embed/${parsed.pathname.slice(1)}`;
    }
    if (
      ["youtube.com", "www.youtube.com", "m.youtube.com"].includes(
        parsed.hostname,
      )
    ) {
      const id = parsed.searchParams.get("v");
      const pathParts = parsed.pathname.split("/").filter(Boolean);
      const videoId =
        id ??
        (["embed", "shorts", "live"].includes(pathParts[0])
          ? pathParts[1]
          : undefined);
      return videoId
        ? `https://www.youtube-nocookie.com/embed/${videoId}`
        : undefined;
    }
    if (["vimeo.com", "www.vimeo.com"].includes(parsed.hostname)) {
      const pathParts = parsed.pathname.split("/").filter(Boolean);
      return `https://player.vimeo.com/video/${pathParts[pathParts.length - 1]}`;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function youtubeVideoId(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    if (parsed.hostname === "youtu.be") {
      return parsed.pathname.split("/").filter(Boolean)[0];
    }
    if (
      ["youtube-nocookie.com", "www.youtube-nocookie.com"].includes(
        parsed.hostname,
      )
    ) {
      const parts = parsed.pathname.split("/").filter(Boolean);
      return parts[0] === "embed" ? parts[1] : undefined;
    }
    if (
      !["youtube.com", "www.youtube.com", "m.youtube.com"].includes(
        parsed.hostname,
      )
    ) {
      return undefined;
    }
    if (parsed.pathname === "/watch") {
      return parsed.searchParams.get("v") ?? undefined;
    }
    const parts = parsed.pathname.split("/").filter(Boolean);
    return ["embed", "shorts", "live"].includes(parts[0])
      ? parts[1]
      : undefined;
  } catch {
    return undefined;
  }
}

export function isDirectVideoUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "https:" &&
      /\.(mp4|m4v|webm|ogv|ogg)$/i.test(parsed.pathname)
    );
  } catch {
    return false;
  }
}

export function formatUpdated(timestamp?: number): string {
  if (!timestamp) return "Unknown";
  const date = new Date(timestamp * 1000);
  return Number.isNaN(date.getTime())
    ? "Unknown"
    : new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
}

export function inferEngineFamilyId(categoryName: string): string | undefined {
  const category = categoryName.toLowerCase();
  if (category.includes("psych online")) return "psychonline";
  if (category.includes("psych")) return "psych";
  if (category.includes("codename")) return "codename";
  if (category.includes("p-slice") || category.includes("pslice"))
    return "pslice";
  if (category.includes("fps plus")) return "fpsplus";
  if (category.includes("base game") || category.includes("vanilla"))
    return "vslice";
  return undefined;
}
