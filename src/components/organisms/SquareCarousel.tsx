import type { CarouselCardItem } from "core/types/carousel";
import { useInfiniteCarousel } from "features/carousel/useInfiniteCarousel";
import { CarouselTrack } from "components/molecules/CarouselTrack";

interface SquareCarouselProps {
  items: CarouselCardItem[];
}

export function SquareCarousel({ items }: SquareCarouselProps) {
  const { slots, stepToOffset, setPaused } = useInfiniteCarousel(items);

  return (
    <section
      className="flex flex-col w-full"
      aria-label="Featured"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <CarouselTrack slots={slots} onStepToOffset={stepToOffset} />
    </section>
  );
}
