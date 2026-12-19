import type { CarouselCardItem } from "core/types/carousel";
import { InfiniteCardRow } from "components/molecules/InfiniteCardRow";

interface CardSectionRowProps {
  title: string;
  items: CarouselCardItem[];
  onSelect?: (item: CarouselCardItem) => void;
}

export function CardSectionRow({ title, items, onSelect }: CardSectionRowProps) {
  return (
    <section className="flex flex-col gap-[0.75rem] w-full" aria-label={title}>
      <h2 className="uppercase text-left text-[1.125rem] leading-[1.375rem] font-normal tracking-[0.04em] text-[var(--wb-text-primary)] translate-y-[0.0625rem]">
        {title}
      </h2>
      <InfiniteCardRow items={items} onSelect={onSelect} />
    </section>
  );
}
