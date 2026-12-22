import { useCallback, useEffect, useState } from "react";
import type { CarouselCardItem } from "core/types/carousel";

export type CarouselOffset = -3 | -2 | -1 | 0 | 1 | 2 | 3;

export interface CarouselSlot {
  slotKey: number;
  offset: CarouselOffset;
  item: CarouselCardItem;
}

const OFFSETS: readonly CarouselOffset[] = [-3, -2, -1, 0, 1, 2, 3];

export function useInfiniteCarousel(
  items: CarouselCardItem[],
  autoPlayMs = 5000,
) {
  const [virtualIndex, setVirtualIndex] = useState(items.length >= 3 ? 1 : 0);
  const [paused, setPaused] = useState(false);

  const stepToOffset = useCallback((offset: number) => {
    if (offset === 0) return;
    setVirtualIndex((prev) => prev + offset);
  }, []);

  const activeIndex =
    items.length === 0
      ? 0
      : ((virtualIndex % items.length) + items.length) % items.length;

  const goToIndex = useCallback(
    (targetIndex: number) => {
      if (items.length <= 1) return;
      let diff = targetIndex - activeIndex;
      if (diff > items.length / 2) diff -= items.length;
      if (diff < -items.length / 2) diff += items.length;
      if (diff === 0) return;
      setVirtualIndex((prev) => prev + diff);
    },
    [activeIndex, items.length],
  );

  useEffect(() => {
    if (paused || items.length <= 1 || autoPlayMs <= 0) return;

    const timer = window.setInterval(() => {
      setVirtualIndex((prev) => prev + 1);
    }, autoPlayMs);

    return () => window.clearInterval(timer);
  }, [paused, items.length, autoPlayMs, virtualIndex]);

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
    activeIndex,
    stepToOffset,
    goToIndex,
    setPaused,
  };
}
