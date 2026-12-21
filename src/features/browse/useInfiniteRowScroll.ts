import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CarouselCardItem } from "core/types/carousel";

const GAP_REM = 0.875;

function getRootFontSize(): number {
  const raw = parseFloat(getComputedStyle(document.documentElement).fontSize);
  return Number.isFinite(raw) && raw > 0 ? raw : 16;
}

export function useInfiniteRowScroll(items: CarouselCardItem[]) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [layout, setLayout] = useState<{
    cardWidth: number;
    visibleCount: number;
    gapPx: number;
    repeatCount: number;
  }>({
    cardWidth: 0,
    visibleCount: 1,
    gapPx: 14,
    repeatCount: 3,
  });

  const repeatedItems = useMemo(() => {
    if (items.length === 0) return [];
    const out: { key: string; item: CarouselCardItem }[] = [];
    for (let copy = 0; copy < layout.repeatCount; copy++) {
      for (let i = 0; i < items.length; i++) {
        out.push({ key: `${items[i].id}-${copy}-${i}`, item: items[i] });
      }
    }
    return out;
  }, [items, layout.repeatCount]);

  const recomputeLayout = useCallback(() => {
    const el = trackRef.current;
    if (!el || items.length === 0) return;

    const containerWidth = el.clientWidth;
    if (containerWidth <= 0) return;

    const rootSize = getRootFontSize();
    const gapPx = GAP_REM * rootSize;
    const targetCardWidth =
      window.innerWidth < 640 ? 10.5 * rootSize : 14.5 * rootSize;

    const visibleCount = Math.max(
      1,
      Math.floor((containerWidth + gapPx) / (targetCardWidth + gapPx)),
    );
    const cardWidth =
      (containerWidth - gapPx * (visibleCount - 1)) / visibleCount;
    const repeatCount = Math.max(
      3,
      Math.ceil((visibleCount * 2) / items.length),
    );

    setLayout({ cardWidth, visibleCount, gapPx, repeatCount });

    const singleWidth = items.length * (cardWidth + gapPx);
    const middleOffset = Math.floor(repeatCount / 2) * singleWidth;
    requestAnimationFrame(() => {
      if (trackRef.current && middleOffset > 0) {
        trackRef.current.scrollLeft = middleOffset;
      }
    });
  }, [items.length]);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;

    recomputeLayout();
    const observer = new ResizeObserver(() => recomputeLayout());
    observer.observe(el);

    return () => observer.disconnect();
  }, [recomputeLayout]);

  const scrollByDirection = useCallback(
    (direction: -1 | 1) => {
      const el = trackRef.current;
      if (!el || layout.cardWidth <= 0 || items.length === 0) return;

      const step = layout.cardWidth + layout.gapPx;
      const singleWidth = items.length * step;
      const maxScroll = el.scrollWidth - el.clientWidth;

      if (direction === 1 && el.scrollLeft + step > maxScroll - 2) {
        el.scrollLeft -= singleWidth;
        requestAnimationFrame(() => {
          trackRef.current?.scrollBy({ left: step, behavior: "smooth" });
        });
        return;
      }

      if (direction === -1 && el.scrollLeft - step < 2) {
        el.scrollLeft += singleWidth;
        requestAnimationFrame(() => {
          trackRef.current?.scrollBy({ left: -step, behavior: "smooth" });
        });
        return;
      }

      el.scrollBy({ left: step * direction, behavior: "smooth" });
    },
    [items.length, layout.cardWidth, layout.gapPx],
  );

  return {
    trackRef,
    repeatedItems,
    cardWidth: layout.cardWidth,
    handleScroll: () => {},
    scrollByDirection,
  };
}
