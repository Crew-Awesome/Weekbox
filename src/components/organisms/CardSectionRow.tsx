import type { CarouselCardItem } from "core/types/carousel";
import { InfiniteCardRow } from "components/molecules/InfiniteCardRow";

interface CardSectionRowProps {
  title: string;
  icon?: string;
  items: CarouselCardItem[];
  onSelect?: (item: CarouselCardItem) => void;
}

export function CardSectionRow({
  title,
  icon,
  items,
  onSelect,
}: CardSectionRowProps) {
  return (
    <section className="flex flex-col gap-[0.75rem] w-full" aria-label={title}>
      <div className="flex items-center justify-start gap-[0.625rem]">
        {icon && (
          <img
            src={icon}
            alt=""
            draggable={false}
            aria-hidden="true"
            className="block flex-none w-[1.5rem] h-[1.5rem] object-contain pointer-events-none"
          />
        )}
        <h2 className="uppercase text-left text-[1.125rem] leading-[1.375rem] font-normal tracking-[0.04em] text-[var(--wb-text-primary)] translate-y-[0.125rem]">
          {title}
        </h2>
      </div>
      <InfiniteCardRow items={items} onSelect={onSelect} />
    </section>
  );
}
