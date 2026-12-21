import { useEffect, useMemo, useRef, useState } from "react";
import { useIsMobile } from "features/display/useIsMobile";
import {
  GALLERY_OFFSETS,
  galleryOffsetClass,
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
}

export function ModMediaGallery({
  modId,
  modName,
  gallery,
}: ModMediaGalleryProps) {
  const isMobile = useIsMobile();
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

  const gallerySlots = useMemo(() => {
    if (gallery.length === 0) return [];
    const offsets = gallery.length === 1 ? ([0] as const) : GALLERY_OFFSETS;
    return offsets.map((offset) => {
      const slotKey = virtualIndex + offset;
      const itemIndex =
        ((slotKey % gallery.length) + gallery.length) % gallery.length;
      return { slotKey, offset, item: gallery[itemIndex] };
    });
  }, [gallery, virtualIndex]);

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
          isMobile
            ? "h-[clamp(11rem,52vw,20rem)]"
            : "h-[clamp(16rem,28vw,26rem)]"
        }`}
      >
        {gallerySlots.length === 0 ? (
          <div className="grid h-full w-full place-items-center rounded-[0.5rem] bg-[var(--wb-bg-surface)] text-[0.875rem] text-[var(--wb-text-muted)]">
            No preview media available
          </div>
        ) : (
          gallerySlots.map(({ slotKey, offset, item }) => {
            const focused = offset === 0;
            const youtubeId =
              item.kind === "video" ? youtubeVideoId(item.url) : undefined;
            const directVideo =
              item.kind === "video" && isDirectVideoUrl(item.url);
            const embedUrl =
              item.kind === "video" ? videoEmbedUrl(item.url) : undefined;
            const previewSrc =
              item.kind === "image" ? item.url : item.thumbnailUrl;

            return (
              <div
                key={slotKey}
                className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[0.5rem] bg-[linear-gradient(135deg,var(--wb-bg-surface),var(--wb-bg-surface-hover))] transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${galleryOffsetClass(offset, isMobile)}`}
              >
                {focused ? (
                  item.kind === "video" && youtubeId ? (
                    <iframe
                      title={`${modName} video`}
                      src={`https://www.youtube-nocookie.com/embed/${youtubeId}`}
                      referrerPolicy="strict-origin-when-cross-origin"
                      className="h-full w-full border-0"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                      allowFullScreen
                      onLoad={() => setVideoPlaybackStarted(true)}
                    />
                  ) : item.kind === "video" && directVideo ? (
                    <video
                      src={item.url}
                      poster={item.thumbnailUrl}
                      controls
                      playsInline
                      preload="metadata"
                      onPlay={() => setVideoPlaybackStarted(true)}
                      className="h-full w-full bg-black object-contain"
                    />
                  ) : item.kind === "video" && embedUrl ? (
                    <iframe
                      title={`${modName} video`}
                      src={embedUrl}
                      className="h-full w-full border-0"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                      allowFullScreen
                      onLoad={() => setVideoPlaybackStarted(true)}
                    />
                  ) : item.kind === "image" ? (
                    <img
                      src={item.url}
                      alt={`${modName} screenshot`}
                      className="block h-full w-full object-cover"
                    />
                  ) : (
                    <div className="grid h-full place-items-center text-[0.875rem] text-[var(--wb-text-muted)]">
                      No preview media available
                    </div>
                  )
                ) : (
                  <button
                    type="button"
                    tabIndex={Math.abs(offset) <= 1 ? 0 : -1}
                    aria-label={offset < 0 ? "Previous media" : "Next media"}
                    onClick={() => {
                      if (swiped.current) {
                        swiped.current = false;
                        return;
                      }
                      stepGallery(offset);
                    }}
                    className="relative block h-full w-full border-0 bg-transparent p-0 outline-none cursor-pointer"
                  >
                    {previewSrc ? (
                      <img
                        src={previewSrc}
                        alt=""
                        draggable={false}
                        aria-hidden="true"
                        className="block h-full w-full object-cover pointer-events-none"
                      />
                    ) : (
                      <span className="grid h-full w-full place-items-center text-[var(--wb-text-muted)]">
                        ▶
                      </span>
                    )}
                    {item.kind === "video" && (
                      <span className="absolute inset-0 grid place-items-center bg-black/25 text-[var(--wb-text-topbar)] pointer-events-none">
                        ▶
                      </span>
                    )}
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>

      {gallery.length > 0 && (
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
