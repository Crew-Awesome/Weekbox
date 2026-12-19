import { useCallback, useEffect, useMemo, useRef } from "react";
import type { CarouselCardItem } from "core/types/carousel";

export function useInfiniteRowScroll(items: CarouselCardItem[]) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const wrappingRef = useRef(false);

  const repeatedItems = useMemo(() => {
    if (items.length === 0) return [];
    return [...items, ...items, ...items].map((item, index) => ({
      key: `${item.id}-${index}`,
      item,
    }));
  }, [items]);

  useEffect(() => {
    const el = trackRef.current;
    if (!el || items.length === 0) return;

    const singleWidth = el.scrollWidth / 3;
    if (singleWidth > 0) {
      el.scrollLeft = singleWidth;
    }
  }, [items.length, repeatedItems.length]);

  const handleScroll = useCallback(() => {
    const el = trackRef.current;
    if (!el || wrappingRef.current || items.length === 0) return;

    const singleWidth = el.scrollWidth / 3;
    if (singleWidth <= 0) return;

    if (el.scrollLeft < singleWidth * 0.5) {
      wrappingRef.current = true;
      el.scrollLeft += singleWidth;
      wrappingRef.current = false;
    } else if (el.scrollLeft > singleWidth * 1.5) {
      wrappingRef.current = true;
      el.scrollLeft -= singleWidth;
      wrappingRef.current = false;
    }
  }, [items.length]);

  const scrollByDirection = useCallback((direction: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    const distance = Math.max(el.clientWidth * 0.65, 220) * direction;
    el.scrollBy({ left: distance, behavior: "smooth" });
  }, []);

  return {
    trackRef,
    repeatedItems,
    handleScroll,
    scrollByDirection,
  };
}
