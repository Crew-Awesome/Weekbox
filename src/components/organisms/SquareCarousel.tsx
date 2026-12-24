import type { CarouselCardItem } from "core/types/carousel";
import { useInfiniteCarousel } from "features/carousel/useInfiniteCarousel";
import { CarouselTrack } from "components/molecules/CarouselTrack";
import { useTranslation } from "react-i18next";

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
  const { t } = useTranslation();
  const { slots, stepToOffset, setPaused } = useInfiniteCarousel(
    items,
    autoPlay ? 5000 : 0,
  );

  return (
    <section
      className="flex w-full flex-col"
      aria-label={t("nav.featured")}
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
