import type { CarouselSlot } from "features/carousel/useInfiniteCarousel";
import { SquareCarouselCard } from "components/atoms/SquareCarouselCard";

interface CarouselTrackProps {
  slots: CarouselSlot[];
  onStepToOffset: (offset: number) => void;
}

export function CarouselTrack({ slots, onStepToOffset }: CarouselTrackProps) {
  if (slots.length === 0) return null;

  return (
    <div className="relative w-full h-[clamp(10rem,36vw,34rem)] overflow-hidden">
      {slots.map(({ slotKey, offset, item }) => (
        <SquareCarouselCard
          key={slotKey}
          item={item}
          offset={offset}
          onSelect={() => onStepToOffset(offset)}
        />
      ))}
    </div>
  );
}
