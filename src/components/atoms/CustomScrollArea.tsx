import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent, ReactNode } from "react";

interface ScrollMetrics {
  clientHeight: number;
  scrollHeight: number;
  scrollTop: number;
}

interface CustomScrollAreaProps {
  children: ReactNode;
  viewportClassName?: string;
  onViewportReady?: (viewport: HTMLDivElement | null) => void;
}

const INITIAL_METRICS: ScrollMetrics = {
  clientHeight: 0,
  scrollHeight: 0,
  scrollTop: 0,
};

export function CustomScrollArea({
  children,
  viewportClassName = "",
  onViewportReady,
}: CustomScrollAreaProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const dragStart = useRef<{ y: number; scrollTop: number } | null>(null);
  const viewportId = useId();
  const [metrics, setMetrics] = useState(INITIAL_METRICS);
  const assignViewportRef = useCallback(
    (viewport: HTMLDivElement | null) => {
      viewportRef.current = viewport;
      onViewportReady?.(viewport);
    },
    [onViewportReady],
  );

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const updateMetrics = () => {
      setMetrics({
        clientHeight: viewport.clientHeight,
        scrollHeight: viewport.scrollHeight,
        scrollTop: viewport.scrollTop,
      });
    };

    updateMetrics();
    viewport.addEventListener("scroll", updateMetrics, { passive: true });
    const observer = new ResizeObserver(updateMetrics);
    observer.observe(viewport);
    if (viewport.firstElementChild) observer.observe(viewport.firstElementChild);

    return () => {
      viewport.removeEventListener("scroll", updateMetrics);
      observer.disconnect();
    };
  }, []);

  const hasOverflow = metrics.scrollHeight > metrics.clientHeight;
  const trackHeight = metrics.clientHeight;
  const thumbHeight = hasOverflow
    ? Math.min(
        trackHeight,
        Math.max(36, (trackHeight * trackHeight) / metrics.scrollHeight),
      )
    : trackHeight;
  const thumbTravel = Math.max(0, trackHeight - thumbHeight);
  const scrollTravel = Math.max(1, metrics.scrollHeight - metrics.clientHeight);
  const thumbTop = (metrics.scrollTop / scrollTravel) * thumbTravel;
  const scrollPercent = Math.round((metrics.scrollTop / scrollTravel) * 100);

  const handleThumbPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStart.current = { y: event.clientY, scrollTop: metrics.scrollTop };
  };

  const handleThumbPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragStart.current || !viewportRef.current) return;
    const delta = event.clientY - dragStart.current.y;
    const ratio = scrollTravel / Math.max(1, thumbTravel);
    viewportRef.current.scrollTop = dragStart.current.scrollTop + delta * ratio;
  };

  const handleTrackPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget || !viewportRef.current) return;
    const track = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientY - track.top - thumbHeight / 2) / thumbTravel;
    viewportRef.current.scrollTop = Math.max(0, Math.min(1, ratio)) * scrollTravel;
  };

  const handleThumbKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const page = viewport.clientHeight * 0.9;

    if (event.key === "ArrowDown") viewport.scrollTop += 40;
    else if (event.key === "ArrowUp") viewport.scrollTop -= 40;
    else if (event.key === "PageDown") viewport.scrollTop += page;
    else if (event.key === "PageUp") viewport.scrollTop -= page;
    else if (event.key === "Home") viewport.scrollTop = 0;
    else if (event.key === "End") viewport.scrollTop = viewport.scrollHeight;
    else return;

    event.preventDefault();
  };

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1">
      <div
        ref={assignViewportRef}
        id={viewportId}
        className={`wb-hide-native-scrollbar wb-mobile-hide-y-scrollbar flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-y-contain ${viewportClassName}`}
      >
        {children}
      </div>
      {hasOverflow && (
        <div
          className="wb-custom-scrollbar absolute inset-y-0 right-0 z-30 flex w-[0.75rem] justify-center py-[0.125rem]"
          onPointerDown={handleTrackPointerDown}
        >
          <div
            role="scrollbar"
            aria-label="Page scroll"
            aria-controls={viewportId}
            aria-orientation="vertical"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={scrollPercent}
            tabIndex={0}
            className="absolute left-1/2 w-[0.5rem] -translate-x-1/2 rounded-full bg-[var(--wb-bg-control-hover)] transition-colors duration-150 hover:bg-[var(--wb-accent)] focus-visible:bg-[var(--wb-accent)]"
            style={{ height: `${thumbHeight}px`, top: `${thumbTop}px` }}
            onPointerDown={handleThumbPointerDown}
            onPointerMove={handleThumbPointerMove}
            onPointerUp={() => {
              dragStart.current = null;
            }}
            onPointerCancel={() => {
              dragStart.current = null;
            }}
            onKeyDown={handleThumbKeyDown}
          />
        </div>
      )}
    </div>
  );
}
