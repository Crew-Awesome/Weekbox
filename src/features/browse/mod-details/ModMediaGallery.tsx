import { useEffect, useRef, useState } from "react";
import {
  isDirectVideoUrl,
  videoEmbedUrl,
  youtubeVideoId,
  type GalleryItem,
} from "features/browse/mod-details/modDetailsUtils";
import { EdgeArrowButton } from "components/atoms/EdgeArrowButton";

interface ModMediaGalleryProps {
  modId: number;
  modName: string;
  gallery: GalleryItem[];
  preserveAspectRatio?: boolean;
}

export function ModMediaGallery({
  modId,
  modName,
  gallery,
  preserveAspectRatio = false,
}: ModMediaGalleryProps) {
  const [virtualIndex, setVirtualIndex] = useState(0);
  const [galleryPaused, setGalleryPaused] = useState(false);
  const [videoPlaybackStarted, setVideoPlaybackStarted] = useState(false);
  const [rotationVersion, setRotationVersion] = useState(0);
  const galleryStripRef = useRef<HTMLDivElement | null>(null);
  const thumbnailRefs = useRef(new Map<string, HTMLButtonElement>());
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);

  useEffect(() => {
    setVirtualIndex(0);
    setGalleryPaused(false);
    setVideoPlaybackStarted(false);
  }, [modId]);

  const activeGalleryIndex = gallery.length
    ? ((virtualIndex % gallery.length) + gallery.length) % gallery.length
    : 0;
  const selectedMedia = gallery[activeGalleryIndex];
  const selectedMediaKey = selectedMedia
    ? `${selectedMedia.kind}:${selectedMedia.url}`
    : null;
  const youtubeId =
    selectedMedia?.kind === "video"
      ? youtubeVideoId(selectedMedia.url)
      : undefined;
  const directVideo =
    selectedMedia?.kind === "video" && isDirectVideoUrl(selectedMedia.url);
  const embedUrl =
    selectedMedia?.kind === "video"
      ? videoEmbedUrl(selectedMedia.url)
      : undefined;

  const stepGallery = (offset: number) => {
    if (offset === 0 || gallery.length <= 1) return;
    setVideoPlaybackStarted(false);
    setVirtualIndex((prev) => prev + offset);
    setRotationVersion((version) => version + 1);
  };

  const selectGalleryIndex = (targetIndex: number) => {
    if (gallery.length === 0) return;
    const diff = targetIndex - activeGalleryIndex;
    if (diff === 0) return;
    setVideoPlaybackStarted(false);
    setVirtualIndex((prev) => prev + diff);
    setRotationVersion((version) => version + 1);
  };

  useEffect(() => {
    if (gallery.length <= 1 || galleryPaused || videoPlaybackStarted) return;
    const timeout = window.setTimeout(() => {
      setVirtualIndex((prev) => prev + 1);
    }, 6000);
    return () => window.clearTimeout(timeout);
  }, [
    gallery.length,
    galleryPaused,
    videoPlaybackStarted,
    rotationVersion,
    virtualIndex,
  ]);

  useEffect(() => {
    const strip = galleryStripRef.current;
    const thumbnail = selectedMediaKey
      ? thumbnailRefs.current.get(selectedMediaKey)
      : undefined;
    if (!strip || !thumbnail) return;
    const stripBounds = strip.getBoundingClientRect();
    const thumbnailBounds = thumbnail.getBoundingClientRect();
    if (thumbnailBounds.left < stripBounds.left) {
      strip.scrollTo({
        left: strip.scrollLeft - (stripBounds.left - thumbnailBounds.left),
        behavior: "smooth",
      });
    } else if (thumbnailBounds.right > stripBounds.right) {
      strip.scrollTo({
        left: strip.scrollLeft + (thumbnailBounds.right - stripBounds.right),
        behavior: "smooth",
      });
    }
  }, [selectedMediaKey]);

  const scrollThumbnails = (direction: -1 | 1) => {
    const strip = galleryStripRef.current;
    if (!strip) return;
    const amount = Math.max(strip.clientWidth * 0.75, 160);
    strip.scrollBy({ left: direction * amount, behavior: "smooth" });
  };

  return (
    <div
      onMouseEnter={() => setGalleryPaused(true)}
      onMouseLeave={() => setGalleryPaused(false)}
      onPointerDown={() => setGalleryPaused(true)}
      onPointerUp={() => setGalleryPaused(false)}
      onPointerCancel={() => setGalleryPaused(false)}
      onFocusCapture={() => setGalleryPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setGalleryPaused(false);
        }
      }}
    >
      <div
        onPointerDown={(event) => {
          swipeStart.current = { x: event.clientX, y: event.clientY };
          swiped.current = false;
        }}
        onPointerUp={(event) => {
          if (!swipeStart.current) return;
          const dx = event.clientX - swipeStart.current.x;
          const dy = event.clientY - swipeStart.current.y;
          swipeStart.current = null;
          if (Math.abs(dx) > 32 && Math.abs(dx) > Math.abs(dy)) {
            swiped.current = true;
            stepGallery(dx < 0 ? 1 : -1);
          }
        }}
        onPointerCancel={() => {
          swipeStart.current = null;
        }}
        className={`relative w-full overflow-hidden touch-pan-y select-none ${
          preserveAspectRatio ? "" : "aspect-video"
        }`}
      >
        {!selectedMedia ? (
          <div className="grid h-full w-full place-items-center rounded-[0.5rem] bg-[var(--wb-bg-surface)] text-[0.875rem] text-[var(--wb-text-muted)]">
            No preview media available
          </div>
        ) : (
          <div
            key={virtualIndex}
            className={`wb-gallery-media-enter overflow-hidden rounded-[0.5rem] ${
              preserveAspectRatio
                ? "relative w-full"
                : "absolute inset-0 bg-[linear-gradient(135deg,var(--wb-bg-surface),var(--wb-bg-surface-hover))]"
            }`}
          >
            {selectedMedia.kind === "video" && youtubeId ? (
              <iframe
                title={`${modName} video`}
                src={`https://www.youtube-nocookie.com/embed/${youtubeId}`}
                referrerPolicy="strict-origin-when-cross-origin"
                className="h-full w-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
                onLoad={() => setVideoPlaybackStarted(true)}
              />
            ) : selectedMedia.kind === "video" && directVideo ? (
              <video
                poster={selectedMedia.thumbnailUrl}
                controls
                autoPlay={selectedMedia.loop}
                muted={selectedMedia.loop}
                loop={selectedMedia.loop}
                playsInline
                preload="metadata"
                onPlay={() => setVideoPlaybackStarted(true)}
                style={{
                  aspectRatio:
                    preserveAspectRatio &&
                    selectedMedia.width &&
                    selectedMedia.height
                      ? `${selectedMedia.width} / ${selectedMedia.height}`
                      : undefined,
                }}
                className={
                  preserveAspectRatio
                    ? "block h-auto max-h-[70vh] w-full bg-transparent object-contain"
                    : "h-full w-full bg-black object-contain"
                }
              >
                <source
                  src={selectedMedia.url}
                  type={selectedMedia.mimeType ?? "video/mp4"}
                />
              </video>
            ) : selectedMedia.kind === "video" && embedUrl ? (
              <iframe
                title={`${modName} video`}
                src={embedUrl}
                className="h-full w-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
                onLoad={() => setVideoPlaybackStarted(true)}
              />
            ) : selectedMedia.kind === "image" ? (
              <img
                src={selectedMedia.url}
                alt={`${modName} screenshot`}
                style={{
                  aspectRatio:
                    preserveAspectRatio &&
                    selectedMedia.width &&
                    selectedMedia.height
                      ? `${selectedMedia.width} / ${selectedMedia.height}`
                      : undefined,
                }}
                className={
                  preserveAspectRatio
                    ? "block h-auto max-h-[70vh] w-full object-contain"
                    : "block h-full w-full object-contain"
                }
              />
            ) : (
              <div className="grid h-full place-items-center text-[0.875rem] text-[var(--wb-text-muted)]">
                No preview media available
              </div>
            )}
          </div>
        )}
      </div>

      {gallery.length > 1 && (
        <div className="mt-[0.75rem] flex w-full items-stretch gap-[0.375rem]">
          <EdgeArrowButton
            direction="left"
            onClick={() => scrollThumbnails(-1)}
          />
          <div
            ref={galleryStripRef}
            className="wb-gallery-strip flex flex-1 min-w-0 gap-[0.625rem] overflow-x-hidden overflow-y-hidden scroll-smooth"
            role="group"
            aria-label="Mod media gallery"
          >
            {gallery.map((item, index) => {
              const key = `${item.kind}:${item.url}`;
              const selected = index === activeGalleryIndex;
              return (
                <button
                  key={key}
                  ref={(node) => {
                    if (node) thumbnailRefs.current.set(key, node);
                    else thumbnailRefs.current.delete(key);
                  }}
                  data-cursor="pointer"
                  type="button"
                  aria-label={`${item.kind === "video" ? "Play video" : "View screenshot"} ${index + 1}`}
                  aria-pressed={selected}
                  onClick={() => selectGalleryIndex(index)}
                  className="group/thumb relative flex h-[4.5rem] w-[7rem] flex-none flex-col items-center border-0 bg-transparent p-0"
                >
                  {item.thumbnailUrl ? (
                    <img
                      src={item.thumbnailUrl}
                      alt=""
                      className={`h-[4.25rem] w-full rounded-[0.375rem] object-cover transition-[filter,opacity] duration-200 ${
                        selected
                          ? "brightness-100 opacity-100"
                          : "brightness-[0.55] opacity-70 group-hover/thumb:brightness-100 group-hover/thumb:opacity-100"
                      }`}
                    />
                  ) : (
                    <span className="grid h-[4.25rem] w-full place-items-center text-[var(--wb-text-muted)]">
                      ▶
                    </span>
                  )}
                  {item.kind === "video" && (
                    <span
                      className={`absolute inset-x-0 top-0 grid h-[4.25rem] place-items-center rounded-[0.375rem] text-[var(--wb-text-topbar)] transition-colors duration-200 ${
                        selected
                          ? "bg-black/10"
                          : "bg-black/25 group-hover/thumb:bg-black/10"
                      }`}
                    >
                      ▶
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <EdgeArrowButton
            direction="right"
            onClick={() => scrollThumbnails(1)}
          />
        </div>
      )}
    </div>
  );
}
