import { useRef } from "react";
import type { PointerEvent } from "react";
import type { CarouselCardItem } from "core/types/carousel";
import { useInfiniteRowScroll } from "features/browse/useInfiniteRowScroll";
import { EdgeArrowButton } from "components/atoms/EdgeArrowButton";
import { MediaCard } from "components/atoms/MediaCard";

interface InfiniteCardRowProps {
  items: CarouselCardItem[];
  onSelect?: (item: CarouselCardItem) => void;
}

export function InfiniteCardRow({ items, onSelect }: InfiniteCardRowProps) {
  const {
    trackRef,
    repeatedItems,
    cardWidth,
    handleScroll,
    scrollByDirection,
  } = useInfiniteRowScroll(items);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);

  if (items.length === 0) return null;

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    swipeStart.current = { x: event.clientX, y: event.clientY };
    swiped.current = false;
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (!swipeStart.current) return;
    const dx = event.clientX - swipeStart.current.x;
    const dy = event.clientY - swipeStart.current.y;
    swipeStart.current = null;

    if (Math.abs(dx) > 32 && Math.abs(dx) > Math.abs(dy)) {
      swiped.current = true;
      scrollByDirection(dx < 0 ? 1 : -1);
    }
  };

  return (
    <div className="flex items-stretch gap-[0.375rem] w-full">
      <EdgeArrowButton direction="left" onClick={() => scrollByDirection(-1)} />
      <div
        ref={trackRef}
        onScroll={handleScroll}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          swipeStart.current = null;
        }}
        className="flex flex-1 min-w-0 items-stretch gap-[0.875rem] overflow-x-hidden overflow-y-hidden touch-pan-y select-none"
      >
        {repeatedItems.map(({ key, item }) => (
          <MediaCard
            key={key}
            item={item}
            widthPx={cardWidth > 0 ? cardWidth : undefined}
            onSelect={(selected) => {
              if (swiped.current) {
                swiped.current = false;
                return;
              }
              onSelect?.(selected);
            }}
          />
        ))}
      </div>
      <EdgeArrowButton direction="right" onClick={() => scrollByDirection(1)} />
    </div>
  );
}
