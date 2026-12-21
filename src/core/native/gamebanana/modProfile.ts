import { invoke } from "@tauri-apps/api/core";

export type GameBananaAiUsageLevel = "Minor" | "Moderate" | "Major";

export interface GameBananaAiUsage {
  category: string;
  level: GameBananaAiUsageLevel;
}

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

export interface GameBananaAlternateFileSource {
  url: string;
  description?: string;
}

export interface GameBananaPublicFileMetadata {
  filename?: string;
  size?: number;
  downloadable: boolean;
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
  author?: string;
  authorAvatar?: string;
  description: string;
  version?: string;
  category: string;
  categoryId?: number;
  updatedAt?: number;
  updateCount: number;
  aiUsage?: GameBananaAiUsage[];
  downloadCount: number;
  likeCount: number;
  commentCount: number;
  cover?: string;
  images: GameBananaModImage[];
  videos: GameBananaModVideo[];
  files: GameBananaModFile[];
  alternateFileSources: GameBananaAlternateFileSource[];
  credits: GameBananaModCredit[];
}

const modNameRequests = new Map<number, Promise<string>>();
const publicFileMetadataRequests = new Map<
  string,
  Promise<GameBananaPublicFileMetadata | undefined>
>();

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

interface GbAiUsageMetadata {
  _aAreas?: Record<string, string>;
  _aLevels?: Record<string, string>;
}

interface GbProfileFile {
  _idRow?: number;
  _sFile?: string;
  _nFilesize?: number;
  _sVersion?: string;
  _sDescription?: string;
  _sDownloadUrl?: string;
}

interface GbAlternateFileSource {
  url?: string;
  description?: string;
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
  _aPreviewContent?: { screenshots?: GbProfileImage[] };
  _aEmbeddedMedia?: string | (string | { _sUrl?: string })[];
  _aSubmitter?: GbProfileAuthor;
  _aCategory?: { _idRow?: number; _sName?: string };
  _aGame?: { _sName?: string };
  _aFiles?: GbProfileFile[] | GbProfileFile | Record<string, GbProfileFile>;
  _aAlternateFileSources?: GbAlternateFileSource[];
  _aCredits?: GbProfileCreditGroup[];
  _aMetadata?: { _aConfig?: { _aAiUsage?: GbAiUsageMetadata } };
  _aAiUsage?: Record<string, string>;
}

function getAiUsage(dto: GbModProfileDto): GameBananaAiUsage[] | undefined {
  const usage = dto._aAiUsage;
  const areas = dto._aMetadata?._aConfig?._aAiUsage?._aAreas;
  const levels = dto._aMetadata?._aConfig?._aAiUsage?._aLevels;
  if (!usage || !areas || !levels) return undefined;

  return Object.entries(usage).flatMap(([areaKey, levelKey]) => {
    const category = areas[areaKey];
    const level = levels[levelKey];
    return category &&
      (level === "Minor" || level === "Moderate" || level === "Major")
      ? [{ category, level }]
      : [];
  });
}

function fileRecords(
  value:
    GbProfileFile[] | GbProfileFile | Record<string, GbProfileFile> | undefined,
): GbProfileFile[] {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  if ("_idRow" in value || "_sFile" in value) return [value as GbProfileFile];
  return Object.values(value);
}

function imageUrl(
  image: GbProfileImage,
  size: "full" | "thumb",
): string | undefined {
  const base = image._sBaseUrl?.replace(/\/$/, "");
  const file =
    size === "full"
      ? image._sFile800 || image._sFile530 || image._sFile
      : image._sFile220 || image._sFile100 || image._sFile530 || image._sFile;
  return base && file ? `${base}/${file}` : undefined;
}

function getVideoUrl(value: string | { _sUrl?: string }): string | undefined {
  const url = typeof value === "string" ? value : value._sUrl;
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    const isKnownEmbed = [
      "youtube.com",
      "www.youtube.com",
      "m.youtube.com",
      "youtu.be",
      "youtube-nocookie.com",
      "www.youtube-nocookie.com",
      "vimeo.com",
      "www.vimeo.com",
    ].includes(parsed.hostname);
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
    return url.protocol === "https:" && url.hostname === "gamebanana.com"
      ? url.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

function safeProfileUrl(value?: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value, "https://gamebanana.com");
    return url.protocol === "https:" &&
      (url.hostname === "gamebanana.com" ||
        url.hostname.endsWith(".gamebanana.com"))
      ? url.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

function videoThumbnail(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    const videoId =
      parsed.hostname === "youtu.be"
        ? parsed.pathname.slice(1)
        : (parsed.searchParams.get("v") ??
          (parsed.pathname.split("/").filter(Boolean)[0] === "embed"
            ? parsed.pathname.split("/").filter(Boolean)[1]
            : undefined));
    return videoId
      ? `https://img.youtube.com/vi/${videoId}/mqdefault.jpg`
      : undefined;
  } catch {
    return undefined;
  }
}

function mapProfile(
  dto: GbModProfileDto,
  requestedId: number,
): GameBananaModProfile {
  const previewImages =
    dto._aPreviewMedia?._aImages ?? dto._aPreviewContent?.screenshots ?? [];
  const embeddedMedia = Array.isArray(dto._aEmbeddedMedia)
    ? dto._aEmbeddedMedia
    : dto._aEmbeddedMedia
      ? [dto._aEmbeddedMedia]
      : [];
  const allImages = previewImages.flatMap((image) => {
    const url = imageUrl(image, "full");
    const thumbnailUrl = imageUrl(image, "thumb");
    return url
      ? [
          {
            url,
            thumbnailUrl: thumbnailUrl ?? url,
            type: image._sType ?? "screenshot",
          },
        ]
      : [];
  });
  const embeddedVideos = embeddedMedia.flatMap((entry) => {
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
    author: dto._aSubmitter?._sName?.trim() || undefined,
    authorAvatar:
      safeProfileUrl(dto._aSubmitter?._sAvatarUrl) ??
      safeProfileUrl(dto._aSubmitter?._sUpicUrl),
    description: dto._sText || dto._sDescription || "No description provided.",
    version: dto._sVersion?.trim() || undefined,
    category: dto._aCategory?._sName?.trim() || "Uncategorized",
    categoryId: dto._aCategory?._idRow,
    updatedAt: dto._tsDateUpdated,
    updateCount: dto._nUpdatesCount ?? 0,
    aiUsage: getAiUsage(dto),
    downloadCount: dto._nDownloadCount ?? 0,
    likeCount: dto._nLikeCount ?? 0,
    commentCount: dto._nPostCount ?? 0,
    cover: allImages[0]?.url,
    images,
    videos,
    files: fileRecords(dto._aFiles).flatMap((file) => {
      const downloadUrl = safeDownloadUrl(file._sDownloadUrl);
      if (!file._idRow || !downloadUrl) return [];
      return [
        {
          id: file._idRow,
          name: file._sFile || `File ${file._idRow}`,
          size: file._nFilesize ?? 0,
          version: file._sVersion || undefined,
          description: file._sDescription || undefined,
          downloadUrl,
        },
      ];
    }),
    alternateFileSources: (dto._aAlternateFileSources ?? []).flatMap(
      (source) => {
        if (!source.url) return [];
        try {
          const url = new URL(source.url);
          const host = url.hostname.toLowerCase();
          const isYouTube =
            host === "youtube.com" ||
            host.endsWith(".youtube.com") ||
            host === "youtu.be" ||
            host === "youtube-nocookie.com" ||
            host.endsWith(".youtube-nocookie.com");
          const isSupportedProtocol =
            url.protocol === "https:" ||
            url.protocol === "http:" ||
            url.protocol === "magnet:";
          if (isYouTube || !isSupportedProtocol) return [];
          return [
            {
              url: url.toString(),
              description: source.description?.trim() || undefined,
            },
          ];
        } catch {
          return [];
        }
      },
    ),
    credits: (dto._aCredits ?? []).flatMap((group) => {
      const members = (group._aAuthors ?? []).flatMap((member) => {
        const name = member._sName?.trim();
        if (!name) return [];
        const avatarUrl =
          safeProfileUrl(member._sAvatarUrl) ??
          safeProfileUrl(member._sUpicUrl);
        return [
          {
            name,
            contribution: member._sRole?.trim() || undefined,
            profileUrl: safeProfileUrl(member._sProfileUrl),
            avatarUrl,
          },
        ];
      });
      return members.length
        ? [{ group: group._sGroupName?.trim() || "Credits", members }]
        : [];
    }),
  };
}

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function getGameBananaPublicFileMetadata(
  url: string,
): Promise<GameBananaPublicFileMetadata | undefined> {
  const cached = publicFileMetadataRequests.get(url);
  if (cached) return cached;
  if (!isTauriRuntime()) return Promise.resolve(undefined);

  const request = invoke<GameBananaPublicFileMetadata | null>(
    "get_public_file_metadata",
    { url },
  )
    .then((metadata) => metadata ?? undefined)
    .catch(() => {
      publicFileMetadataRequests.delete(url);
      return undefined;
    });
  publicFileMetadataRequests.set(url, request);
  return request;
}

export async function getGameBananaModProfile(
  modId: number,
): Promise<GameBananaModProfile> {
  let response: GbModProfileDto;
  if (isTauriRuntime()) {
    response = await invoke<GbModProfileDto>("get_gamebanana_mod_profile", {
      modId,
    });
  } else {
    const result = await fetch(
      `https://gamebanana.com/apiv13/Mod/${modId}/ProfilePage`,
    );
    if (!result.ok) throw new Error("Could not load this mod from GameBanana.");
    response = (await result.json()) as GbModProfileDto;
  }
  return mapProfile(response, modId);
}

export function getGameBananaModName(modId: number): Promise<string> {
  const cached = modNameRequests.get(modId);
  if (cached) return cached;

  const request = getGameBananaModProfile(modId)
    .then((profile) => profile.name)
    .catch((error: unknown) => {
      modNameRequests.delete(modId);
      throw error;
    });
  modNameRequests.set(modId, request);
  return request;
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
