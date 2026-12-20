import { invoke } from "@tauri-apps/api/core";

export interface GameBananaModImage {
  url: string;
  thumbnailUrl: string;
  type: string;
}

export interface GameBananaModVideo {
  url: string;
  thumbnailUrl?: string;
}

export interface GameBananaModFile {
  id: number;
  name: string;
  size: number;
  version?: string;
  description?: string;
  downloadUrl: string;
}

export interface GameBananaModCredit {
  group: string;
  members: GameBananaModCreditMember[];
}

export interface GameBananaModCreditMember {
  name: string;
  contribution?: string;
  profileUrl?: string;
  avatarUrl?: string;
}

export interface GameBananaModProfile {
  id: number;
  name: string;
  description: string;
  version?: string;
  author: string;
  category: string;
  game: string;
  updatedAt?: number;
  updateCount: number;
  downloadCount: number;
  likeCount: number;
  commentCount: number;
  cover?: string;
  images: GameBananaModImage[];
  videos: GameBananaModVideo[];
  files: GameBananaModFile[];
  credits: GameBananaModCredit[];
}

interface GbProfileImage {
  _sType?: string;
  _sBaseUrl?: string;
  _sFile?: string;
  _sFile100?: string;
  _sFile220?: string;
  _sFile530?: string;
  _sFile800?: string;
}

interface GbProfileAuthor {
  _sName?: string;
  _sRole?: string;
  _sProfileUrl?: string;
  _sAvatarUrl?: string;
  _sUpicUrl?: string;
}

interface GbProfileCreditGroup {
  _sGroupName?: string;
  _aAuthors?: GbProfileAuthor[];
}

interface GbProfileFile {
  _idRow?: number;
  _sFile?: string;
  _nFilesize?: number;
  _sVersion?: string;
  _sDescription?: string;
  _sDownloadUrl?: string;
}

interface GbModProfileDto {
  _idRow?: number;
  _sName?: string;
  _sText?: string;
  _sDescription?: string;
  _sVersion?: string;
  _tsDateUpdated?: number;
  _nUpdatesCount?: number;
  _nDownloadCount?: number;
  _nLikeCount?: number;
  _nPostCount?: number;
  _aPreviewMedia?: { _aImages?: GbProfileImage[] };
  _aEmbeddedMedia?: (string | { _sUrl?: string })[];
  _aSubmitter?: GbProfileAuthor;
  _aCategory?: { _sName?: string };
  _aGame?: { _sName?: string };
  _aFiles?: GbProfileFile[];
  _aCredits?: GbProfileCreditGroup[];
}

function imageUrl(image: GbProfileImage, size: "full" | "thumb"): string | undefined {
  const base = image._sBaseUrl?.replace(/\/$/, "");
  const file = size === "full"
    ? image._sFile800 || image._sFile530 || image._sFile
    : image._sFile220 || image._sFile100 || image._sFile530 || image._sFile;
  return base && file ? `${base}/${file}` : undefined;
}

function getVideoUrl(value: string | { _sUrl?: string }): string | undefined {
  const url = typeof value === "string" ? value : value._sUrl;
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    const isKnownEmbed = ["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "youtube-nocookie.com", "www.youtube-nocookie.com", "vimeo.com", "www.vimeo.com"].includes(parsed.hostname);
    const isDirectVideo = /\.(mp4|m4v|webm|ogv|ogg)$/i.test(parsed.pathname);
    return parsed.protocol === "https:" && (isKnownEmbed || isDirectVideo)
      ? url
      : undefined;
  } catch {
    return undefined;
  }
}

function safeDownloadUrl(value?: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "gamebanana.com" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function safeProfileUrl(value?: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value, "https://gamebanana.com");
    return url.protocol === "https:" && (url.hostname === "gamebanana.com" || url.hostname.endsWith(".gamebanana.com"))
      ? url.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

function videoThumbnail(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    const videoId = parsed.hostname === "youtu.be"
      ? parsed.pathname.slice(1)
      : parsed.searchParams.get("v") ?? (parsed.pathname.split("/").filter(Boolean)[0] === "embed" ? parsed.pathname.split("/").filter(Boolean)[1] : undefined);
    return videoId ? `https://img.youtube.com/vi/${videoId}/mqdefault.jpg` : undefined;
  } catch {
    return undefined;
  }
}

function mapProfile(dto: GbModProfileDto, requestedId: number): GameBananaModProfile {
  const allImages = (dto._aPreviewMedia?._aImages ?? []).flatMap((image) => {
    const url = imageUrl(image, "full");
    const thumbnailUrl = imageUrl(image, "thumb");
    return url ? [{ url, thumbnailUrl: thumbnailUrl ?? url, type: image._sType ?? "screenshot" }] : [];
  });
  const embeddedVideos = (dto._aEmbeddedMedia ?? []).flatMap((entry) => {
    const url = getVideoUrl(entry);
    return url ? [{ url, thumbnailUrl: videoThumbnail(url) }] : [];
  });
  const images = allImages.slice(1);
  const videos = embeddedVideos.map((video, index) => ({
    ...video,
    thumbnailUrl: video.thumbnailUrl ?? images[index]?.thumbnailUrl,
  }));

  return {
    id: dto._idRow ?? requestedId,
    name: dto._sName?.trim() || "Untitled mod",
    description: dto._sText || dto._sDescription || "No description provided.",
    version: dto._sVersion?.trim() || undefined,
    author: dto._aSubmitter?._sName?.trim() || "Unknown creator",
    category: dto._aCategory?._sName?.trim() || "Uncategorized",
    game: dto._aGame?._sName?.trim() || "Unknown game",
    updatedAt: dto._tsDateUpdated,
    updateCount: dto._nUpdatesCount ?? 0,
    downloadCount: dto._nDownloadCount ?? 0,
    likeCount: dto._nLikeCount ?? 0,
    commentCount: dto._nPostCount ?? 0,
    cover: allImages[0]?.url,
    images,
    videos,
    files: (dto._aFiles ?? []).flatMap((file) => {
      const downloadUrl = safeDownloadUrl(file._sDownloadUrl);
      if (!file._idRow || !downloadUrl) return [];
      return [{
        id: file._idRow,
        name: file._sFile || `File ${file._idRow}`,
        size: file._nFilesize ?? 0,
        version: file._sVersion || undefined,
        description: file._sDescription || undefined,
        downloadUrl,
      }];
    }),
    credits: (dto._aCredits ?? []).flatMap((group) => {
      const members = (group._aAuthors ?? []).flatMap((member) => {
        const name = member._sName?.trim();
        if (!name) return [];
        const avatarUrl = safeProfileUrl(member._sAvatarUrl) ?? safeProfileUrl(member._sUpicUrl);
        return [{
          name,
          contribution: member._sRole?.trim() || undefined,
          profileUrl: safeProfileUrl(member._sProfileUrl),
          avatarUrl,
        }];
      });
      return members.length ? [{ group: group._sGroupName?.trim() || "Credits", members }] : [];
    }),
  };
}

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function getGameBananaModProfile(modId: number): Promise<GameBananaModProfile> {
  let response: GbModProfileDto;
  if (isTauriRuntime()) {
    response = await invoke<GbModProfileDto>("get_gamebanana_mod_profile", { modId });
  } else {
    const result = await fetch(`https://gamebanana.com/apiv11/Mod/${modId}/ProfilePage`);
    if (!result.ok) throw new Error("Could not load this mod from GameBanana.");
    response = await result.json() as GbModProfileDto;
  }
  return mapProfile(response, modId);
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unit]}`;
}
