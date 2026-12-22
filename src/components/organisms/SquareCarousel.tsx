import type { CarouselCardItem } from "core/types/carousel";
import { useInfiniteCarousel } from "features/carousel/useInfiniteCarousel";
import { CarouselTrack } from "components/molecules/CarouselTrack";

interface SquareCarouselProps {
  items: CarouselCardItem[];
  onSelect: (item: CarouselCardItem) => void;
  autoPlay?: boolean;
}

export function SquareCarousel({
  items,
  onSelect,
  autoPlay = true,
}: SquareCarouselProps) {
  const { slots, stepToOffset, setPaused } = useInfiniteCarousel(
    items,
    autoPlay ? 5000 : 0,
  );

  return (
    <section
      className="flex w-full flex-col"
      aria-label="Featured"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <CarouselTrack
        slots={slots}
        onStepToOffset={stepToOffset}
        onSelect={onSelect}
      />
    </section>
  );
}
