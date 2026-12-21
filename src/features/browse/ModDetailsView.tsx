import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import dropboxIcon from "assets/icons/services/dropbox.svg";
import gamebananaServiceIcon from "assets/icons/services/gamebanana.png";
import githubIcon from "assets/icons/services/github.svg";
import googleDriveIcon from "assets/icons/services/google-drive.svg";
import linkIcon from "assets/icons/services/link.svg";
import mediaFireIcon from "assets/icons/services/mediafire.svg";
import megaIcon from "assets/icons/services/mega.svg";
import { enqueueDownload } from "core/native/downloads/downloadService";
import { formatFileSize, getGameBananaModName, getGameBananaModProfile, getGameBananaPublicFileMetadata } from "core/native/gamebanana/modProfile";
import type { GameBananaAlternateFileSource, GameBananaModFile, GameBananaModProfile } from "core/native/gamebanana/modProfile";
import { CustomScrollArea } from "components/atoms/CustomScrollArea";

interface ModDetailsViewProps {
  modId: number;
  onSelectMod: (modId: number) => void;
}

type GalleryItem =
  | { kind: "video"; url: string; thumbnailUrl?: string }
  | { kind: "image"; url: string; thumbnailUrl: string };

function safeExternalUrl(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

function gameBananaModId(url: string): number | undefined {
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== "gamebanana.com" && parsed.hostname !== "www.gamebanana.com") return undefined;
    const match = parsed.pathname.match(/^\/mods\/(\d+)(?:\/|$)/);
    const modId = match ? Number(match[1]) : undefined;
    return modId && Number.isSafeInteger(modId) ? modId : undefined;
  } catch {
    return undefined;
  }
}

function openExternalLink(event: React.MouseEvent<HTMLAnchorElement>, url: string) {
  if (!isTauri()) return;
  event.preventDefault();
  void openUrl(url).catch((error: unknown) => console.error("Could not open description link", error));
}

function ServiceIcon({ src, selected = false }: { src: string; selected?: boolean }) {
  const mask = `url("${src}")`;
  return <span aria-hidden="true" className={`inline-block h-6 w-6 flex-none ${selected ? "bg-[var(--wb-accent)]" : "bg-[var(--wb-text-muted)]"}`} style={{ maskImage: mask, WebkitMaskImage: mask, maskRepeat: "no-repeat", WebkitMaskRepeat: "no-repeat", maskPosition: "center", WebkitMaskPosition: "center", maskSize: "contain", WebkitMaskSize: "contain" }} />;
}

function DescriptionLink({
  href,
  children,
  onSelectMod,
}: {
  href: string;
  children: ReactNode;
  onSelectMod: (modId: number) => void;
}) {
  const modId = gameBananaModId(href);
  const [resolvedName, setResolvedName] = useState<{ modId: number; name: string }>();
  const [failedModId, setFailedModId] = useState<number>();
  const modName = resolvedName && resolvedName.modId === modId ? resolvedName.name : undefined;

  useEffect(() => {
    if (!modId) return;
    let active = true;
    void getGameBananaModName(modId).then((name) => {
      if (active) setResolvedName({ modId, name });
    }).catch(() => {
      if (active) setFailedModId(modId);
    });
    return () => {
      active = false;
    };
  }, [modId]);

  if (modId && failedModId !== modId) {
    return (
      <a
        href={href}
        onClick={(event) => {
          event.preventDefault();
          onSelectMod(modId);
        }}
        title={modName ?? href}
        className="inline-flex max-w-[18rem] translate-y-[-0.0625rem] items-center gap-[0.25rem] rounded-[0.25rem] bg-[var(--wb-bg-control)] px-[0.375rem] py-[0.125rem] align-middle text-[var(--wb-accent)] no-underline transition-colors hover:bg-[var(--wb-bg-control-hover)]"
      >
        <ServiceIcon src={gamebananaServiceIcon} selected />
        <span className="truncate">{modName ?? children}</span>
      </a>
    );
  }

  return <a href={href} target="_blank" rel="noopener noreferrer" onClick={(event) => openExternalLink(event, href)} className="text-[var(--wb-accent)] underline decoration-[var(--wb-accent-muted)] underline-offset-2">{children}</a>;
}

function videoEmbedUrl(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    if (parsed.hostname === "youtu.be") return `https://www.youtube-nocookie.com/embed/${parsed.pathname.slice(1)}`;
    if (["youtube.com", "www.youtube.com", "m.youtube.com"].includes(parsed.hostname)) {
      const id = parsed.searchParams.get("v");
      const pathParts = parsed.pathname.split("/").filter(Boolean);
      const videoId = id ?? (["embed", "shorts", "live"].includes(pathParts[0]) ? pathParts[1] : undefined);
      return videoId ? `https://www.youtube-nocookie.com/embed/${videoId}` : undefined;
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

function youtubeVideoId(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    if (parsed.hostname === "youtu.be") return parsed.pathname.split("/").filter(Boolean)[0];
    if (["youtube-nocookie.com", "www.youtube-nocookie.com"].includes(parsed.hostname)) {
      const parts = parsed.pathname.split("/").filter(Boolean);
      return parts[0] === "embed" ? parts[1] : undefined;
    }
    if (!["youtube.com", "www.youtube.com", "m.youtube.com"].includes(parsed.hostname)) return undefined;
    if (parsed.pathname === "/watch") return parsed.searchParams.get("v") ?? undefined;
    const parts = parsed.pathname.split("/").filter(Boolean);
    return ["embed", "shorts", "live"].includes(parts[0]) ? parts[1] : undefined;
  } catch {
    return undefined;
  }
}

function isDirectVideoUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && /\.(mp4|m4v|webm|ogv|ogg)$/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

function FormattedDescription({ html, onSelectMod }: { html: string; onSelectMod: (modId: number) => void }) {
  const content = useMemo(() => {
    if (typeof DOMParser === "undefined") return html.replace(/<[^>]*>/g, " ");
    const document = new DOMParser().parseFromString(html, "text/html");
    const renderNode = (node: Node, key: string): ReactNode => {
      if (node.nodeType === Node.TEXT_NODE) return node.textContent;
      if (!(node instanceof HTMLElement)) return null;
      const children = Array.from(node.childNodes).map((child, index) => renderNode(child, `${key}-${index}`));
      const tag = node.tagName.toLowerCase();
      const className = tag === "p" ? "mb-[0.875rem] last:mb-0" : undefined;
      if (tag === "a") {
        const href = safeExternalUrl(node.getAttribute("href") ?? "");
        return href
          ? <DescriptionLink key={key} href={href} onSelectMod={onSelectMod}>{children}</DescriptionLink>
          : <span key={key}>{children}</span>;
      }
      switch (tag) {
        case "p": return <p key={key} className={className}>{children}</p>;
        case "br": return <br key={key} />;
        case "strong": case "b": return <strong key={key} className="font-semibold">{children}</strong>;
        case "em": case "i": return <em key={key}>{children}</em>;
        case "ul": return <ul key={key} className="mb-[0.875rem] list-disc space-y-[0.375rem] pl-[1.5rem]">{children}</ul>;
        case "ol": return <ol key={key} className="mb-[0.875rem] list-decimal space-y-[0.375rem] pl-[1.5rem]">{children}</ol>;
        case "li": return <li key={key}>{children}</li>;
        case "h1": case "h2": case "h3": return <h3 key={key} className="mb-[0.625rem] mt-[1rem] text-[1.125rem] uppercase tracking-[0.04em]">{children}</h3>;
        case "blockquote": return <blockquote key={key} className="my-[0.75rem] border-l-2 border-[var(--wb-border-subtle)] pl-[1rem] text-[var(--wb-text-muted)]">{children}</blockquote>;
        default: return <span key={key}>{children}</span>;
      }
    };
    return Array.from(document.body.childNodes).map((node, index) => renderNode(node, `description-${index}`));
  }, [html, onSelectMod]);

  return <div className="text-[0.9375rem] leading-[1.65] text-[var(--wb-text-primary)]">{content}</div>;
}

function formatUpdated(timestamp?: number): string {
  if (!timestamp) return "Unknown";
  const date = new Date(timestamp * 1000);
  return Number.isNaN(date.getTime()) ? "Unknown" : new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="min-w-0 px-[0.5rem] text-center first:pl-0 last:pr-0">
      <p className="truncate text-[1rem] leading-tight text-[var(--wb-text-topbar)]">{new Intl.NumberFormat().format(value)}</p>
      <p className="mt-[0.25rem] truncate text-[0.6875rem] uppercase tracking-[0.04em] text-[var(--wb-text-muted)]">{label}</p>
    </div>
  );
}

type FileSelection = { type: "file"; id: number } | { type: "source"; url: string };

function alternateFileSourceIcon(url: string): string {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
    if (host === "gamebanana.com" || host.endsWith(".gamebanana.com")) return gamebananaServiceIcon;
    if (["drive.google.com", "docs.google.com"].includes(host)) return googleDriveIcon;
    if (host === "mediafire.com" || host.endsWith(".mediafire.com") || host === "mfi.re") return mediaFireIcon;
    if (host === "mega.nz" || host === "mega.co.nz") return megaIcon;
    if (host === "dropbox.com" || host.endsWith(".dropbox.com") || host === "dropboxusercontent.com") return dropboxIcon;
    if (host === "github.com" || host.endsWith(".github.com") || host === "githubusercontent.com") return githubIcon;
  } catch {
    return linkIcon;
  }
  return linkIcon;
}

function alternateFileSourceHost(source: GameBananaAlternateFileSource): string {
  try {
    const url = new URL(source.url);
    return url.hostname.replace(/^www\./, "") || "Magnet link";
  } catch {
    return "External source";
  }
}

function AlternateFileSourceRow({ source, selected, rowClass, selectIcon, onSelect }: {
  source: GameBananaAlternateFileSource;
  selected: boolean;
  rowClass: string;
  selectIcon: (selected: boolean) => ReactNode;
  onSelect: () => void;
}) {
  const [metadata, setMetadata] = useState<{ filename?: string; size?: number }>();

  useEffect(() => {
    let active = true;
    void getGameBananaPublicFileMetadata(source.url).then((result) => {
      if (active) setMetadata(result);
    });
    return () => { active = false; };
  }, [source.url]);

  const details = [metadata?.filename, metadata?.size !== undefined ? formatFileSize(metadata.size) : undefined]
    .filter(Boolean)
    .join(" · ");

  return (
    <button type="button" aria-pressed={selected} onClick={onSelect} className={rowClass + " " + (selected ? "bg-[var(--wb-accent)]/10 text-[var(--wb-text-topbar)]" : "bg-transparent text-[var(--wb-text-dropdown)] hover:bg-[var(--wb-bg-control)]")}>
      <ServiceIcon src={alternateFileSourceIcon(source.url)} selected={selected} />
      <span className="min-w-0 flex-1">
        <span className="block [overflow-wrap:anywhere] text-[0.875rem] leading-[1.35]">{source.description || alternateFileSourceHost(source)}</span>
        <span className="mt-[0.125rem] block [overflow-wrap:anywhere] text-[0.75rem] leading-[1.35] text-[var(--wb-text-muted)]">{details || alternateFileSourceHost(source)}</span>
      </span>
      {selectIcon(selected)}
    </button>
  );
}

export function FilePicker({ files, sources, modName, artwork, onClose, title = "Choose a file", actionLabel = "Download selected file", providerIcon = gamebananaServiceIcon, onSelectFile, modMetadata }: { files: GameBananaModFile[]; sources: GameBananaAlternateFileSource[]; modName: string; artwork?: string; onClose: () => void; title?: string; actionLabel?: string; providerIcon?: string; onSelectFile?: (file: GameBananaModFile) => Promise<void>; modMetadata?: { version?: string; source?: string; gamebananaId?: string; gamebananaType?: string; sourceUrl?: string; engineFamilyId?: string; engineFamilyName?: string; creator?: string; creatorAvatar?: string } }) {
  const [queueing, setQueueing] = useState(false);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [selection, setSelection] = useState<FileSelection | null>(() => files[0]
    ? { type: "file", id: files[0].id }
    : sources[0] ? { type: "source", url: sources[0].url } : null);
  const selectedFile = selection?.type === "file" ? files.find((file) => file.id === selection.id) : undefined;
  const selectedSource = selection?.type === "source" ? sources.find((source) => source.url === selection.url) : undefined;
  const rowClass = "flex w-full items-center gap-[0.75rem] rounded-[0.375rem] border-0 px-[0.625rem] py-[0.625rem] text-left transition-colors";
  const selectIcon = (selected: boolean) => (
    <span aria-hidden="true" className={"grid h-[1.125rem] w-[1.125rem] flex-none place-items-center rounded-full " + (selected ? "bg-[var(--wb-accent)] text-[var(--wb-bg-stage)]" : "bg-[var(--wb-bg-control)] text-transparent")}>
      <svg viewBox="0 0 16 16" className="h-[0.75rem] w-[0.75rem] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:2px]"><path d="m3.25 8.25 3 3 6.5-6.5" /></svg>
    </span>
  );

  return (
    <div className="fixed inset-0 z-[300] grid place-items-center bg-black/65 p-[1rem]" onClick={onClose}>
      <section role="dialog" aria-modal="true" aria-labelledby="get-mod-title" onClick={(event) => event.stopPropagation()} className="flex max-h-[min(85vh,40rem)] w-full max-w-[35rem] flex-col overflow-hidden rounded-[0.75rem] bg-[var(--wb-bg-surface)] text-[var(--wb-text-topbar)] shadow-2xl">
        <header className="flex items-center justify-between gap-[1rem] px-[1.25rem] pb-[0.75rem] pt-[1rem]">
          <h2 id="get-mod-title" className="text-[1.125rem] uppercase tracking-[0.04em]">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="grid h-[2rem] w-[2rem] place-items-center rounded-[0.375rem] border-0 bg-transparent text-[var(--wb-text-muted)] hover:text-[var(--wb-text-topbar)]">×</button>
        </header>
        <div className="wb-mobile-hide-y-scrollbar min-h-0 flex-1 space-y-[0.25rem] overflow-y-auto px-[1rem] pb-[1rem]">
          {files.map((file) => {
            const isSelected = selection?.type === "file" && selection.id === file.id;
            return <button key={file.id} type="button" aria-pressed={isSelected} onClick={() => setSelection({ type: "file", id: file.id })} className={rowClass + " " + (isSelected ? "bg-[var(--wb-accent)]/10 text-[var(--wb-text-topbar)]" : "bg-transparent text-[var(--wb-text-dropdown)] hover:bg-[var(--wb-bg-control)]")}>
              <ServiceIcon src={providerIcon} selected={isSelected} />
              <span className="min-w-0 flex-1">
                <span className="block [overflow-wrap:anywhere] text-[0.875rem] leading-[1.35]">{file.name}</span>
                <span className="mt-[0.125rem] block text-[0.75rem] leading-[1.35] text-[var(--wb-text-muted)]">{file.version ? file.version + " (" + formatFileSize(file.size) + ")" : formatFileSize(file.size)}</span>
                {file.description && <span className="mt-[0.25rem] block [overflow-wrap:anywhere] text-[0.75rem] leading-[1.35] text-[var(--wb-text-muted)]">{file.description}</span>}
              </span>
              {selectIcon(isSelected)}
            </button>;
          })}
          {sources.map((source) => <AlternateFileSourceRow key={source.url} source={source} selected={selection?.type === "source" && selection.url === source.url} rowClass={rowClass} selectIcon={selectIcon} onSelect={() => setSelection({ type: "source", url: source.url })} />)}
          {!files.length && !sources.length && <p className="px-[0.625rem] py-[0.5rem] text-[0.875rem] text-[var(--wb-text-muted)]">No downloadable files are available.</p>}
        </div>
        {(selectedFile || selectedSource) && (
          <footer className="flex justify-end px-[1.25rem] pb-[1rem] pt-[0.5rem]">
            {queueError && <p role="alert" className="mr-auto self-center text-[0.75rem] text-[var(--wb-danger)]">{queueError}</p>}
            {selectedFile ? (
              <button type="button" disabled={queueing} onClick={() => {
                setQueueing(true);
                setQueueError(null);
                const operation = onSelectFile
                  ? onSelectFile(selectedFile)
                  : enqueueDownload({ kind: "mod", name: modName, url: selectedFile.downloadUrl, artwork, fileName: selectedFile.name, expectedSize: selectedFile.size, mod: modMetadata }).then(() => undefined);
                void operation.then(onClose).catch((reason: unknown) => {
                  setQueueing(false);
                  setQueueError(reason instanceof Error ? reason.message : String(reason));
                });
              }} className="rounded-[0.375rem] bg-[var(--wb-accent)] px-[1rem] py-[0.625rem] text-[0.875rem] text-[var(--wb-bg-app)] transition-opacity hover:opacity-85 disabled:cursor-wait disabled:opacity-60">{queueing ? "Adding to Downloads…" : actionLabel}</button>
            ) : selectedSource ? (
              <a href={selectedSource.url} target="_blank" rel="noreferrer" onClick={(event) => openExternalLink(event, selectedSource.url)} className="rounded-[0.375rem] bg-[var(--wb-accent)] px-[1rem] py-[0.625rem] text-[0.875rem] text-[#0e141b] no-underline transition-opacity hover:opacity-85">Open external source</a>
            ) : null}
          </footer>
        )}
      </section>
    </div>
  );
}
export function ModDetailsView({ modId, onSelectMod }: ModDetailsViewProps) {
  const [profile, setProfile] = useState<GameBananaModProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"overview" | "credits">("overview");
  const [selectedMediaKey, setSelectedMediaKey] = useState<string | null>(null);
  const [filePickerOpen, setFilePickerOpen] = useState(false);
  const [galleryPaused, setGalleryPaused] = useState(false);
  const [videoPlaybackStarted, setVideoPlaybackStarted] = useState(false);
  const [rotationVersion, setRotationVersion] = useState(0);
  const galleryStripRef = useRef<HTMLDivElement | null>(null);
  const thumbnailRefs = useRef(new Map<string, HTMLButtonElement>());

  useEffect(() => {
    let cancelled = false;
    setProfile(null);
    setError(null);
    setActiveTab("overview");
    setSelectedMediaKey(null);
    setGalleryPaused(false);
    setVideoPlaybackStarted(false);
    void getGameBananaModProfile(modId).then((result) => {
      if (!cancelled) setProfile(result);
    }).catch((reason: unknown) => {
      if (!cancelled) setError(reason instanceof Error ? reason.message : String(reason));
    });
    return () => { cancelled = true; };
  }, [modId]);

  const gallery = useMemo<GalleryItem[]>(() => profile ? [
    ...profile.videos.map((item) => ({ kind: "video" as const, ...item })),
    ...profile.images.map((item) => ({ kind: "image" as const, ...item })),
  ] : [], [profile]);
  useEffect(() => {
    if (!gallery.length) return;
    if (!selectedMediaKey || !gallery.some((item) => `${item.kind}:${item.url}` === selectedMediaKey)) {
      const first = gallery.find((item) => item.kind === "video") ?? gallery[0];
      setSelectedMediaKey(`${first.kind}:${first.url}`);
    }
  }, [gallery, selectedMediaKey]);
  const selectedMedia = gallery.find((item) => `${item.kind}:${item.url}` === selectedMediaKey) ?? gallery[0];
  const selectedYoutubeId = selectedMedia?.kind === "video" ? youtubeVideoId(selectedMedia.url) : undefined;
  const selectedDirectVideo = selectedMedia?.kind === "video" && isDirectVideoUrl(selectedMedia.url);
  useEffect(() => {
    if (!gallery.length || galleryPaused || videoPlaybackStarted) return;
    const timeout = window.setTimeout(() => {
      const currentIndex = gallery.findIndex((item) => `${item.kind}:${item.url}` === selectedMediaKey);
      const nextItem = gallery[(currentIndex + 1 + gallery.length) % gallery.length];
      setSelectedMediaKey(`${nextItem.kind}:${nextItem.url}`);
    }, 6000);
    return () => window.clearTimeout(timeout);
  }, [gallery, galleryPaused, selectedMediaKey, videoPlaybackStarted, rotationVersion]);

  useEffect(() => {
    const strip = galleryStripRef.current;
    const thumbnail = selectedMediaKey ? thumbnailRefs.current.get(selectedMediaKey) : undefined;
    if (!strip || !thumbnail) return;
    const stripBounds = strip.getBoundingClientRect();
    const thumbnailBounds = thumbnail.getBoundingClientRect();
    if (thumbnailBounds.left < stripBounds.left) {
      strip.scrollTo({ left: strip.scrollLeft - (stripBounds.left - thumbnailBounds.left), behavior: "smooth" });
    } else if (thumbnailBounds.right > stripBounds.right) {
      strip.scrollTo({ left: strip.scrollLeft + (thumbnailBounds.right - stripBounds.right), behavior: "smooth" });
    }
  }, [selectedMediaKey]);

  return (
    <section className="flex min-h-0 w-full flex-1 flex-col" aria-label="Mod details">
      <CustomScrollArea>
        <div className="mx-auto flex w-full max-w-[80rem] flex-col px-[clamp(1rem,2.5vw,1.75rem)] pb-[2rem] pt-[clamp(1rem,2.5vw,1.75rem)]">
          {error ? (
            <div className="py-[3rem] text-center">
              <h1 className="text-[1.5rem] uppercase tracking-[0.04em] text-[var(--wb-text-topbar)]">Could not load mod</h1>
              <p className="mt-[0.75rem] text-[0.875rem] text-[var(--wb-text-muted)]">{error}</p>
              <button type="button" onClick={() => window.location.reload()} className="mt-[1rem] rounded-[0.375rem] bg-[var(--wb-bg-control)] px-[0.875rem] py-[0.5rem] text-[0.875rem] text-[var(--wb-text-topbar)] hover:text-[var(--wb-accent)]">Try again</button>
            </div>
          ) : !profile ? (
            <p className="py-[3rem] text-center text-[0.9375rem] text-[var(--wb-text-muted)]" role="status">Loading mod details…</p>
          ) : (
            <>
              <header className="mb-[1.25rem]">
                <h1 className="text-[clamp(1.5rem,3vw,2.25rem)] leading-[1.12] uppercase tracking-[0.035em] text-[var(--wb-text-topbar)]">{profile.name}</h1>
              </header>

              <div className="grid grid-cols-1 items-start gap-[1.5rem] lg:grid-cols-[minmax(0,7fr)_minmax(17rem,3fr)]">
                <div className="min-w-0">
                  <div className="mb-[0.875rem] flex h-[2.75rem] items-stretch gap-[1.25rem] border-b border-[var(--wb-border-subtle)]" role="tablist" aria-label="Mod details sections">
                    {(["overview", "credits"] as const).map((tab) => (
                      <button key={tab} type="button" role="tab" aria-selected={activeTab === tab} onClick={() => setActiveTab(tab)} className={`relative -mb-px border-0 border-b-2 bg-transparent px-[0.25rem] text-[0.8125rem] uppercase tracking-[0.05em] transition-colors ${activeTab === tab ? "border-[var(--wb-accent)] text-[var(--wb-accent)]" : "border-transparent text-[var(--wb-text-muted)] hover:text-[var(--wb-text-topbar)]"}`}>{tab}</button>
                    ))}
                  </div>

                  {activeTab === "overview" ? (
                    <>
                      <div
                        onMouseEnter={() => setGalleryPaused(true)}
                        onMouseLeave={() => setGalleryPaused(false)}
                        onPointerDown={() => setGalleryPaused(true)}
                        onPointerUp={() => setGalleryPaused(false)}
                        onPointerCancel={() => setGalleryPaused(false)}
                        onFocusCapture={() => setGalleryPaused(true)}
                        onBlurCapture={(event) => {
                          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setGalleryPaused(false);
                        }}
                      >
                      <div className="aspect-video overflow-hidden rounded-[0.5rem] bg-[var(--wb-bg-surface)]">
                        {selectedMedia?.kind === "video" && selectedYoutubeId ? (
                          <iframe
                            key={selectedMedia.url}
                            title={`${profile.name} video`}
                            src={`https://www.youtube-nocookie.com/embed/${selectedYoutubeId}`}
                            referrerPolicy="strict-origin-when-cross-origin"
                            className="h-full w-full border-0"
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                            allowFullScreen
                            onLoad={() => setVideoPlaybackStarted(true)}
                          />
                        ) : selectedMedia?.kind === "video" && selectedDirectVideo ? (
                          <video
                            key={selectedMedia.url}
                            src={selectedMedia.url}
                            poster={selectedMedia.thumbnailUrl}
                            controls
                            playsInline
                            preload="metadata"
                            onPlay={() => setVideoPlaybackStarted(true)}
                            className="h-full w-full bg-black object-contain"
                          />
                        ) : selectedMedia?.kind === "video" && videoEmbedUrl(selectedMedia.url) ? (
                          <iframe
                            key={selectedMedia.url}
                            title={`${profile.name} video`}
                            src={videoEmbedUrl(selectedMedia.url)}
                            className="h-full w-full border-0"
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                            allowFullScreen
                            onLoad={() => setVideoPlaybackStarted(true)}
                          />
                        ) : selectedMedia?.kind === "image" ? (
                          <img src={selectedMedia.url} alt={`${profile.name} screenshot`} className="h-full w-full object-contain" />
                        ) : <div className="grid h-full place-items-center text-[0.875rem] text-[var(--wb-text-muted)]">No preview media available</div>}
                      </div>
                      {gallery.length > 0 && (
                        <div ref={galleryStripRef} className="wb-gallery-strip mt-[0.75rem] flex gap-[0.625rem] overflow-x-auto pb-[0.375rem]" role="group" aria-label="Mod media gallery">
                          {gallery.map((item, index) => {
                            const key = `${item.kind}:${item.url}`;
                            const selected = key === selectedMediaKey;
                            return (
                              <button key={key} ref={(node) => { if (node) thumbnailRefs.current.set(key, node); else thumbnailRefs.current.delete(key); }} data-cursor="pointer" type="button" aria-label={`${item.kind === "video" ? "Play video" : "View screenshot"} ${index + 1}`} aria-pressed={selected} onClick={() => { if (key !== selectedMediaKey) setVideoPlaybackStarted(false); setSelectedMediaKey(key); setRotationVersion((version) => version + 1); }} className="group/thumb relative flex h-[4.5rem] w-[7rem] flex-none flex-col items-center border-0 bg-transparent p-0">
                                {item.thumbnailUrl ? <img src={item.thumbnailUrl} alt="" className={`h-[4.25rem] w-full rounded-[0.375rem] object-cover transition-[filter,opacity] duration-200 ${selected ? "brightness-100 opacity-100" : "brightness-[0.55] opacity-70 group-hover/thumb:brightness-100 group-hover/thumb:opacity-100"}`} /> : <span className="grid h-[4.25rem] w-full place-items-center text-[var(--wb-text-muted)]">▶</span>}
                                {item.kind === "video" && <span className={`absolute inset-x-0 top-0 grid h-[4.25rem] place-items-center rounded-[0.375rem] text-[var(--wb-text-topbar)] transition-colors duration-200 ${selected ? "bg-black/10" : "bg-black/25 group-hover/thumb:bg-black/10"}`}>▶</span>}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      </div>
                      <div className="mt-[1.5rem]"><FormattedDescription html={profile.description} onSelectMod={onSelectMod} /></div>
                    </>
                  ) : profile.credits.length ? (
                    <div>
                      {profile.credits.map((group, index) => (
                        <section key={`${group.group}-${index}`} className="mb-[1.5rem] last:mb-0">
                          <h2 className="mb-[0.75rem] text-[0.75rem] uppercase tracking-[0.05em] text-[var(--wb-accent)]">{group.group}</h2>
                          <div className="grid grid-cols-1 gap-[0.75rem] sm:grid-cols-2 lg:grid-cols-3">
                            {group.members.map((member, memberIndex) => (
                              <div key={`${member.name}-${memberIndex}`} className="flex min-w-0 items-start gap-[0.625rem]">
                                {member.avatarUrl ? (
                                  <img src={member.avatarUrl} alt="" loading="lazy" className="h-[40px] w-[40px] flex-none rounded-[0.25rem] object-cover" />
                                ) : (
                                  <span aria-hidden="true" className="grid h-[40px] w-[40px] flex-none place-items-center rounded-[0.25rem] bg-[var(--wb-bg-control)] text-[0.75rem] text-[var(--wb-text-muted)]">{member.name.slice(0, 1).toUpperCase()}</span>
                                )}
                                <div className="min-w-0 pt-[0.125rem]">
                                  {member.profileUrl ? (
                                    <a href={member.profileUrl} target="_blank" rel="noreferrer" className="block truncate text-[0.875rem] text-[var(--wb-text-topbar)] underline-offset-2 hover:text-[var(--wb-accent)] hover:underline">{member.name}</a>
                                  ) : (
                                    <span className="block truncate text-[0.875rem] text-[var(--wb-text-topbar)]">{member.name}</span>
                                  )}
                                  {member.contribution && <p className="mt-[0.125rem] text-[0.75rem] leading-[1.35] text-[var(--wb-text-muted)]">{member.contribution}</p>}
                                </div>
                              </div>
                            ))}
                          </div>
                        </section>
                      ))}
                    </div>
                  ) : <p className="py-[1rem] text-[0.875rem] text-[var(--wb-text-muted)]">No credits were provided.</p>}
                </div>

                <aside className="min-w-0 lg:sticky lg:top-[1rem]">
                  {profile.cover && <div className="mb-[0.875rem] aspect-video overflow-hidden rounded-[0.5rem] bg-[var(--wb-bg-surface)]"><img src={profile.cover} alt={`${profile.name} cover artwork`} className="h-full w-full object-cover" /></div>}
                  <button type="button" onClick={() => setFilePickerOpen(true)} className="flex h-[2.875rem] w-full items-center justify-center gap-[0.625rem] rounded-[0.375rem] border-0 bg-[var(--wb-accent)] px-[1rem] text-[0.9375rem] text-[#0e141b] transition-opacity hover:opacity-85">
                    <svg aria-hidden="true" viewBox="0 0 20 20" className="h-[1.125rem] w-[1.125rem] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.7px]"><path d="M10 2.75v9m0 0 3.25-3.25M10 11.75 6.75 8.5M3.5 12.75v3.5h13v-3.5" /></svg>
                    Get Mod
                  </button>
                  <div className="mt-[1.125rem] grid grid-cols-3 border-b border-dotted border-[var(--wb-border-subtle)] pb-[1rem]">
                    <Stat label="Downloads" value={profile.downloadCount} />
                    <Stat label="Likes" value={profile.likeCount} />
                    <Stat label="Comments" value={profile.commentCount} />
                  </div>
                  <dl className="mt-[0.75rem] grid grid-cols-2 gap-[0.5rem] text-[0.8125rem]">
                    {[
                      ["Version", profile.version || "Not specified"],
                      ["Category", profile.category],
                      ...(profile.updateCount > 0 ? [["Updated", formatUpdated(profile.updatedAt)], ["Updates", String(profile.updateCount)]] : []),
                    ].map(([label, value]) => <div key={label} className="min-w-0 rounded-[0.375rem] bg-[var(--wb-bg-control)] px-[0.625rem] py-[0.5rem]"><dt className="text-[0.625rem] uppercase tracking-[0.05em] text-[var(--wb-text-muted)]">{label}</dt><dd className="m-0 mt-[0.125rem] break-words text-[var(--wb-text-dropdown)]">{value}</dd></div>)}
                  </dl>
                  {!!profile.aiUsage?.length && <section aria-label="AI usage disclosure" className="mt-[0.75rem] rounded-[0.375rem] bg-amber-400/[0.08] p-[0.625rem]">
                    <h2 className="flex items-center gap-[0.375rem] text-[0.6875rem] uppercase tracking-[0.05em] text-[var(--wb-text-topbar)]">
                      <svg aria-hidden="true" viewBox="0 0 20 20" className="h-[0.875rem] w-[0.875rem] flex-none fill-none stroke-amber-300/75 [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.5px]"><path d="M10 2.75 18 17H2L10 2.75Z" /><path d="M10 7v4.25M10 14.25v.1" /></svg>
                      AI-assisted content
                    </h2>
                    <div className="mt-[0.375rem] grid grid-cols-1 gap-y-[0.25rem]">
                      {profile.aiUsage.map(({ category, level }) => {
                        const severityColor = level === "Minor" ? "text-[var(--wb-text-muted)]" : level === "Moderate" ? "text-amber-200/75" : "text-orange-200/75";
                        return <div key={category} className="flex min-w-0 items-center justify-between gap-[0.75rem] text-[0.75rem]"><span className="min-w-0 truncate text-[var(--wb-text-dropdown)]">{category}</span><span className={`flex-none ${severityColor}`}>{level}</span></div>;
                      })}
                    </div>
                  </section>}
                </aside>
              </div>
            </>
          )}
        </div>
      </CustomScrollArea>
        {filePickerOpen && profile && <FilePicker files={profile.files} sources={profile.alternateFileSources} modName={profile.name} artwork={profile.cover} modMetadata={{ version: profile.version, source: "gamebanana", gamebananaId: String(profile.id), gamebananaType: "Mod", sourceUrl: `https://gamebanana.com/mods/${profile.id}`, creator: profile.author, creatorAvatar: profile.authorAvatar, engineFamilyId: (() => { const category = profile.category.toLowerCase(); return category.includes("psych online") ? "psychonline" : category.includes("psych") ? "psych" : category.includes("codename") ? "codename" : category.includes("p-slice") || category.includes("pslice") ? "pslice" : category.includes("fps plus") ? "fpsplus" : category.includes("base game") || category.includes("vanilla") ? "vslice" : undefined; })(), engineFamilyName: profile.category }} onClose={() => setFilePickerOpen(false)} />}
    </section>
  );
}
