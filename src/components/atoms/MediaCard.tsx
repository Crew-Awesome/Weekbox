import { useEffect, useRef, useState } from "react";
import type { CarouselCardItem } from "core/types/carousel";
import { CreatorAvatar } from "components/atoms/CreatorAvatar";

interface MediaCardProps {
  item: CarouselCardItem;
  widthPx?: number;
  layout?: "row" | "grid";
  fill?: boolean;
  onSelect?: (item: CarouselCardItem) => void;
}

export function MediaCard({
  item,
  widthPx,
  layout = "row",
  fill = false,
  onSelect,
}: MediaCardProps) {
  const titleViewportRef = useRef<HTMLSpanElement | null>(null);
  const titleTextRef = useRef<HTMLSpanElement | null>(null);
  const [titleOverflow, setTitleOverflow] = useState(0);
  const [titleHovered, setTitleHovered] = useState(false);

  useEffect(() => {
    const viewport = titleViewportRef.current;
    const text = titleTextRef.current;
    if (!viewport || !text) return;

    const measureOverflow = () => {
      const textWidth = Math.max(text.scrollWidth, text.getBoundingClientRect().width);
      const overflow = Math.ceil(textWidth - viewport.clientWidth);
      setTitleOverflow((current) => (current === overflow ? current : overflow));
    };

    measureOverflow();
    const observer = new ResizeObserver(measureOverflow);
    observer.observe(viewport);
    observer.observe(text);
    return () => observer.disconnect();
  }, [item.title]);

  useEffect(() => {
    const text = titleTextRef.current;
    if (
      !titleHovered ||
      titleOverflow <= 0 ||
      !text ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const animation = text.animate(
      [
        { transform: "translateX(0)" },
        { transform: `translateX(-${titleOverflow}px)` },
      ],
      {
        duration: 3500,
        easing: "ease-in-out",
        direction: "alternate",
        iterations: Infinity,
      },
    );

    return () => animation.cancel();
  }, [titleHovered, titleOverflow]);

  return (
    <button
      type="button"
      onClick={() => onSelect?.(item)}
      onMouseEnter={() => setTitleHovered(true)}
      onMouseLeave={() => setTitleHovered(false)}
      onFocus={() => setTitleHovered(true)}
      onBlur={() => setTitleHovered(false)}
      style={layout === "row" && widthPx ? { width: `${widthPx}px` } : undefined}
      className={`group ${fill ? "absolute inset-0 h-full w-full" : "relative aspect-video"} overflow-hidden border-0 p-0 rounded-[0.5rem] bg-[linear-gradient(135deg,var(--wb-bg-surface),var(--wb-bg-surface-hover))] cursor-pointer ${
        layout === "grid"
          ? "w-full min-w-0"
          : "flex-none w-[clamp(14rem,62vw,20rem)] sm:w-[clamp(15rem,28vw,21rem)]"
      }`}
    >
      {item.image && (
        <img
          src={item.image}
          alt=""
          draggable={false}
          aria-hidden="true"
          className="block w-full h-full object-cover pointer-events-none"
        />
      )}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[45%] bg-gradient-to-t from-[var(--wb-bg-titlebar)]/90 via-[var(--wb-bg-titlebar)]/45 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200"
        aria-hidden="true"
      />
      <div className="absolute z-10 bottom-[0.625rem] left-[0.875rem] right-[0.875rem] flex flex-col gap-[0.25rem] text-left pointer-events-none">
        <span className="wb-media-card-title block w-full overflow-hidden uppercase text-[clamp(1rem,1.8vw,1.375rem)] leading-[1.1] font-normal tracking-[0.04em] text-[var(--wb-text-topbar)] [-webkit-text-stroke:0.099rem_#000000] [paint-order:stroke_fill]">
          <span
            ref={titleViewportRef}
            className="block w-full overflow-hidden"
          >
            <span
              ref={titleTextRef}
              className="wb-media-card-title-text inline-block w-max whitespace-nowrap"
            >
              {item.title}
            </span>
          </span>
        </span>
        {item.author && (
          <div className={`wb-media-card-author flex items-center gap-[0.375rem] ${item.authorSubdued ? "text-[0.6875rem] text-[var(--wb-text-muted)]" : "text-[var(--wb-text-dropdown)]"}`}>
            <CreatorAvatar
              key={item.authorAvatar ?? "creator-fallback"}
              src={item.authorAvatar}
              className={`block flex-none ${item.authorSubdued ? "h-[0.6875rem] w-[0.6875rem]" : "h-[0.9375rem] w-[0.9375rem]"}`}
            />
            <span className={`wb-media-card-author-name leading-none font-normal truncate ${item.authorSubdued ? "text-[0.6875rem]" : "text-[0.875rem] translate-y-[0.09375rem] [-webkit-text-stroke:0.035rem_#000] [paint-order:stroke_fill]"}`}>
              {item.author}
            </span>
          </div>
        )}
      </div>
    </button>
  );
}
