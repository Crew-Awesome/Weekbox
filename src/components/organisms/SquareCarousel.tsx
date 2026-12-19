import type { CarouselCardItem } from "core/types/carousel";
import { useInfiniteCarousel } from "features/carousel/useInfiniteCarousel";
import { CarouselTrack } from "components/molecules/CarouselTrack";

interface SquareCarouselProps {
  items: CarouselCardItem[];
}

export function SquareCarousel({ items }: SquareCarouselProps) {
  const { slots, stepToOffset } = useInfiniteCarousel(items);

  return (
    <section className="flex flex-col w-full" aria-label="Featured">
      <CarouselTrack slots={slots} onStepToOffset={stepToOffset} />
    </section>
  );
}
