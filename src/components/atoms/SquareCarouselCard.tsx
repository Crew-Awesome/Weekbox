import { memo, useEffect, useRef, useState } from "react";
import type { CarouselCardItem } from "core/types/carousel";
import { CreatorAvatar } from "components/atoms/CreatorAvatar";

import type { CarouselOffset } from "features/carousel/useInfiniteCarousel";

interface SquareCarouselCardProps {
  item: CarouselCardItem;
  offset: CarouselOffset;
  isMobile?: boolean;
  onSelect?: () => void;
}

function getOffsetClass(offset: CarouselOffset, isMobile: boolean): string {
  if (isMobile) {
    const mobileClasses: Record<CarouselOffset, string> = {
      [-3]: "left-[-2%] z-0 scale-[0.52] opacity-0 pointer-events-none brightness-[0.4] ring-[6px] ring-[var(--wb-border-card-inactive)]",
      [-2]: "left-[11%] z-[5] scale-[0.66] opacity-100 brightness-[0.45] hover:brightness-[0.75] ring-[6px] ring-[var(--wb-border-card-inactive)]",
      [-1]: "left-[27%] z-10 scale-[0.82] opacity-100 brightness-[0.65] hover:brightness-[0.9] ring-[6px] ring-[var(--wb-border-card-inactive)]",
      [0]: "left-1/2 z-20 scale-100 opacity-100 brightness-100 ring-[6px] ring-white",
      [1]: "left-[73%] z-10 scale-[0.82] opacity-100 brightness-[0.65] hover:brightness-[0.9] ring-[6px] ring-[var(--wb-border-card-inactive)]",
      [2]: "left-[89%] z-[5] scale-[0.66] opacity-100 brightness-[0.45] hover:brightness-[0.75] ring-[6px] ring-[var(--wb-border-card-inactive)]",
      [3]: "left-[102%] z-0 scale-[0.52] opacity-0 pointer-events-none brightness-[0.4] ring-[6px] ring-[var(--wb-border-card-inactive)]",
    };
    return mobileClasses[offset];
  }

  const desktopClasses: Record<CarouselOffset, string> = {
    [-3]: "left-[2%] z-0 scale-[0.52] opacity-0 pointer-events-none brightness-[0.4] ring-[6px] ring-[var(--wb-border-card-inactive)]",
    [-2]: "left-[14%] z-[5] scale-[0.66] opacity-100 brightness-[0.45] hover:brightness-[0.75] ring-[6px] ring-[var(--wb-border-card-inactive)]",
    [-1]: "left-[29%] z-10 scale-[0.82] opacity-100 brightness-[0.65] hover:brightness-[0.9] ring-[6px] ring-[var(--wb-border-card-inactive)]",
    [0]: "left-1/2 z-20 scale-100 opacity-100 brightness-100 ring-[6px] ring-white",
    [1]: "left-[71%] z-10 scale-[0.82] opacity-100 brightness-[0.65] hover:brightness-[0.9] ring-[6px] ring-[var(--wb-border-card-inactive)]",
    [2]: "left-[86%] z-[5] scale-[0.66] opacity-100 brightness-[0.45] hover:brightness-[0.75] ring-[6px] ring-[var(--wb-border-card-inactive)]",
    [3]: "left-[98%] z-0 scale-[0.52] opacity-0 pointer-events-none brightness-[0.4] ring-[6px] ring-[var(--wb-border-card-inactive)]",
  };
  return desktopClasses[offset];
}

export const SquareCarouselCard = memo(function SquareCarouselCard({
  item,
  offset,
  isMobile = false,
  onSelect,
}: SquareCarouselCardProps) {
  const focused = offset === 0;
  const titleViewportRef = useRef<HTMLSpanElement | null>(null);
  const titleTextRef = useRef<HTMLSpanElement | null>(null);
  const [titleOverflow, setTitleOverflow] = useState(0);
  const [titleHovered, setTitleHovered] = useState(false);

  useEffect(() => {
    const viewport = titleViewportRef.current;
    const text = titleTextRef.current;
    if (!focused || !viewport || !text) {
      setTitleOverflow(0);
      return;
    }

    const measureOverflow = () => {
      const textWidth = Math.max(
        text.scrollWidth,
        text.getBoundingClientRect().width,
      );
      const overflow = Math.ceil(textWidth - viewport.clientWidth);
      setTitleOverflow((current) =>
        current === overflow ? current : overflow,
      );
    };

    measureOverflow();
    const observer = new ResizeObserver(measureOverflow);
    observer.observe(viewport);
    observer.observe(text);
    return () => observer.disconnect();
  }, [focused, item.title]);

  useEffect(() => {
    const text = titleTextRef.current;
    if (
      !focused ||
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
  }, [focused, titleHovered, titleOverflow]);

  return (
    <button
      type="button"
      onClick={onSelect}
      onMouseEnter={() => setTitleHovered(true)}
      onMouseLeave={() => setTitleHovered(false)}
      onFocus={() => setTitleHovered(true)}
      onBlur={() => setTitleHovered(false)}
      tabIndex={Math.abs(offset) <= 2 ? 0 : -1}
      className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 ${
        isMobile ? "w-[72%]" : "w-[56%]"
      } aspect-video overflow-hidden rounded-none border-[6px] border-[var(--wb-border-card)] p-0 bg-[linear-gradient(135deg,var(--wb-bg-surface),var(--wb-bg-surface-hover))] outline-none focus:outline-none focus-visible:outline-none cursor-pointer transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${getOffsetClass(
        offset,
        isMobile,
      )}`}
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
      {focused && (
        <>
          {item.period && (
            <span className="absolute top-0 right-0 px-[1rem] py-[0.5rem] rounded-none bg-[var(--wb-bg-surface)]/90 uppercase text-[clamp(0.9375rem,1.25vw,1.125rem)] leading-none font-normal tracking-[0.05em] text-[var(--wb-text-topbar)] pointer-events-none">
              <span className="inline-block translate-y-[0.0625rem]">
                {item.period.toUpperCase()}
              </span>
            </span>
          )}
          <div className="absolute bottom-[clamp(0.75rem,2vw,1.5rem)] left-[clamp(1rem,2.2vw,1.75rem)] right-[clamp(1rem,2.2vw,1.75rem)] flex flex-col items-start gap-0 text-left pointer-events-none">
            <span className="inline-block max-w-full px-[0.875rem] py-[0.375rem] rounded-none bg-[var(--wb-bg-surface)]/90 uppercase text-[clamp(1.25rem,3vw,2.25rem)] leading-[1.1] font-normal tracking-[0.04em] text-[var(--wb-text-topbar)]">
              <span
                ref={titleViewportRef}
                className="block max-w-full overflow-hidden"
              >
                <span
                  ref={titleTextRef}
                  className="inline-block w-max whitespace-nowrap"
                >
                  {item.title}
                </span>
              </span>
            </span>
            {item.author && (
              <div className="inline-flex items-center max-w-full gap-[0.5rem] px-[0.5rem] py-[0.1875rem] rounded-none bg-[var(--wb-bg-surface)]/90 text-[var(--wb-text-dropdown)]">
                <CreatorAvatar
                  key={item.authorAvatar ?? "creator-fallback"}
                  src={item.authorAvatar}
                  className="block flex-none w-[clamp(1rem,1.8vw,1.375rem)] h-[clamp(1rem,1.8vw,1.375rem)]"
                />
                <span className="wb-media-card-author-name text-[clamp(0.9375rem,1.6vw,1.25rem)] leading-none font-normal truncate translate-y-[0.125rem] [-webkit-text-stroke:0.045rem_#000] [paint-order:stroke_fill]">
                  {item.author}
                </span>
              </div>
            )}
          </div>
        </>
      )}
    </button>
  );
});
