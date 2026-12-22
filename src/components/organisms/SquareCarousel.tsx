import { playUiSound } from "core/audio/uiSound";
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
      className="flex flex-col items-center gap-[0.625rem] w-full"
      aria-label="Featured"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <CarouselTrack
        slots={slots}
        onStepToOffset={stepToOffset}
        onSelect={onSelect}
      />
      {items.length > 1 && (
        <div
          className="flex h-[1.25rem] items-center justify-center gap-[0.5rem]"
          aria-label="Featured items"
        >
          {items.map((item, index) => {
            const isActive = index === activeIndex;
            return (
              <button
                key={item.id}
                type="button"
                aria-label={`Show ${item.title}`}
                aria-pressed={isActive}
                onClick={() => {
                  if (index !== activeIndex) playUiSound("toggleOn");
                  goToIndex(index);
                }}
                className={`h-[0.875rem] w-[0.875rem] flex-none rounded-full p-0 cursor-pointer transition-transform duration-200 focus:outline-none ${
                  isActive
                    ? "scale-100 border-2 border-white bg-[var(--wb-text-muted)]"
                    : "scale-[0.72] border border-[var(--wb-border-card-inactive)] bg-[var(--wb-border-card)] hover:bg-[var(--wb-text-muted)]"
                }`}
              />
            );
          })}
        </div>
      )}
      <div
        aria-hidden="true"
        className="w-full max-w-[100rem] h-[4px] bg-[var(--wb-border-divider)]"
      />
    </section>
  );
}
