import type { CarouselCardItem } from "core/types/carousel";
import { InfiniteCardRow } from "components/molecules/InfiniteCardRow";
import { useTranslation } from "react-i18next";

interface CardSectionRowProps {
  title: string;
  icon?: string;
  items: CarouselCardItem[];
  onSelect?: (item: CarouselCardItem) => void;
  onViewAll?: () => void;
}

export function CardSectionRow({
  title,
  icon,
  items,
  onSelect,
  onViewAll,
}: CardSectionRowProps) {
  const { t } = useTranslation();
  return (
    <section className="flex flex-col gap-[0.75rem] w-full" aria-label={title}>
      <div className="flex w-full items-center justify-between gap-[0.75rem]">
        <div className="flex min-w-0 items-center justify-start gap-[0.625rem]">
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
        {onViewAll && (
          <button
            type="button"
            className="flex-none border-0 bg-transparent px-[0.5rem] py-[0.375rem] text-[0.8125rem] text-[var(--wb-text-muted)] transition-colors hover:text-[var(--wb-accent)]"
            onClick={onViewAll}
          >
            {t("common.showAll")}
          </button>
        )}
      </div>
      <InfiniteCardRow items={items} onSelect={onSelect} />
    </section>
  );
}
