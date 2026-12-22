import type { MouseEvent } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { GameBananaModProfile } from "core/native/gamebanana/modProfile";

export type GalleryItem =
  | {
      kind: "video";
      url: string;
      thumbnailUrl?: string;
      mimeType?: string;
      width?: number;
      height?: number;
      loop?: boolean;
    }
  | {
      kind: "image";
      url: string;
      thumbnailUrl: string;
      width?: number;
      height?: number;
    };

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
  void openUrl(url).catch(() => undefined);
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

const EXECUTABLE_CATEGORY_ID = 3827;
const EXECUTABLE_FILE_PATTERN =
  /\.(exe|msi|bat|cmd|com|appimage|dmg|deb|rpm)$/i;

export function isExecutableMod(profile: GameBananaModProfile): boolean {
  if (
    profile.categoryId === EXECUTABLE_CATEGORY_ID ||
    profile.category.trim().toLowerCase().includes("executable")
  ) {
    return true;
  }
  return profile.files.some((file) =>
    EXECUTABLE_FILE_PATTERN.test(file.name.trim()),
  );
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
