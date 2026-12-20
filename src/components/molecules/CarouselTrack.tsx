import { useRef } from "react";
import type { PointerEvent } from "react";
import type { CarouselCardItem } from "core/types/carousel";
import { useIsMobile } from "features/display/useIsMobile";
import type { CarouselSlot } from "features/carousel/useInfiniteCarousel";
import { SquareCarouselCard } from "components/atoms/SquareCarouselCard";

interface CarouselTrackProps {
  slots: CarouselSlot[];
  onStepToOffset: (offset: number) => void;
  onSelect: (item: CarouselCardItem) => void;
}

export function CarouselTrack({ slots, onStepToOffset, onSelect }: CarouselTrackProps) {
  const isMobile = useIsMobile();
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);

  if (slots.length === 0) return null;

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
      onStepToOffset(dx < 0 ? 1 : -1);
    }
  };

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        swipeStart.current = null;
      }}
      className={`relative w-full overflow-hidden touch-pan-y select-none ${
        isMobile
          ? "h-[clamp(12rem,55vw,22rem)]"
          : "h-[clamp(10rem,36vw,34rem)]"
      }`}
    >
      {slots.map(({ slotKey, offset, item }) => (
        <SquareCarouselCard
          key={slotKey}
          item={item}
          offset={offset}
          isMobile={isMobile}
          onSelect={() => {
            if (swiped.current) {
              swiped.current = false;
              return;
            }
            if (offset === 0) onSelect(item);
            else onStepToOffset(offset);
          }}
        />
      ))}
    </div>
  );
}
