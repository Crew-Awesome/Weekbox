import { useCallback, useState } from "react";
import type { CarouselCardItem } from "core/types/carousel";

export interface CarouselSlot {
  slotKey: number;
  offset: -2 | -1 | 0 | 1 | 2;
  item: CarouselCardItem;
}

const OFFSETS: readonly (-2 | -1 | 0 | 1 | 2)[] = [-2, -1, 0, 1, 2];

export function useInfiniteCarousel(items: CarouselCardItem[]) {
  const [virtualIndex, setVirtualIndex] = useState(items.length >= 3 ? 1 : 0);

  const stepToOffset = useCallback((offset: number) => {
    if (offset === 0) return;
    setVirtualIndex((prev) => prev + offset);
  }, []);

  const slots: CarouselSlot[] =
    items.length === 0
      ? []
      : OFFSETS.map((offset) => {
          const slotKey = virtualIndex + offset;
          const itemIndex =
            ((slotKey % items.length) + items.length) % items.length;
          return {
            slotKey,
            offset,
            item: items[itemIndex],
          };
        });

  return {
    slots,
    stepToOffset,
  };
}
