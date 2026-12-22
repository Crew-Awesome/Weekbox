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
      [-3]: "left-[-6%] z-0 w-[6%] h-[66%] opacity-0 pointer-events-none",
      [-2]: "left-[3%] z-[5] w-[6%] h-[66%] opacity-50 hover:opacity-85",
      [-1]: "left-[10%] z-10 w-[8%] h-[82%] opacity-75 hover:opacity-100",
      [0]: "left-1/2 z-20 w-[72%] aspect-video opacity-100",
      [1]: "left-[90%] z-10 w-[8%] h-[82%] opacity-75 hover:opacity-100",
      [2]: "left-[97%] z-[5] w-[6%] h-[66%] opacity-50 hover:opacity-85",
      [3]: "left-[106%] z-0 w-[6%] h-[66%] opacity-0 pointer-events-none",
    };
    return mobileClasses[offset];
  }

  const desktopClasses: Record<CarouselOffset, string> = {
    [-3]: "left-[-6%] z-0 w-[10%] h-[66%] opacity-0 pointer-events-none",
    [-2]: "left-[5%] z-[5] w-[10%] h-[66%] opacity-55 hover:opacity-90",
    [-1]: "left-[16%] z-10 w-[12%] h-[82%] opacity-80 hover:opacity-100",
    [0]: "left-1/2 z-20 w-[56%] aspect-video opacity-100",
    [1]: "left-[84%] z-10 w-[12%] h-[82%] opacity-80 hover:opacity-100",
    [2]: "left-[95%] z-[5] w-[10%] h-[66%] opacity-55 hover:opacity-90",
    [3]: "left-[106%] z-0 w-[10%] h-[66%] opacity-0 pointer-events-none",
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
      className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[0.5rem] border-0 p-0 bg-[linear-gradient(135deg,var(--wb-bg-surface),var(--wb-bg-surface-hover))] outline-none focus:outline-none focus-visible:outline-none cursor-pointer transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${getOffsetClass(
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
            <span className="absolute top-[clamp(0.75rem,2vw,1.25rem)] right-[clamp(0.75rem,2vw,1.25rem)] px-[0.625rem] py-[0.25rem] rounded-none bg-[var(--wb-bg-surface)]/90 uppercase text-[0.75rem] leading-none font-normal tracking-[0.05em] text-[var(--wb-text-topbar)] pointer-events-none">
              <span className="inline-block translate-y-[0.0625rem]">
                {item.period}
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
