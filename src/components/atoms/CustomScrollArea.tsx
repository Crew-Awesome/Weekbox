import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent, ReactNode } from "react";
import { useTranslation } from "react-i18next";

interface CustomScrollAreaProps {
  children: ReactNode;
  viewportClassName?: string;
  onViewportReady?: (viewport: HTMLDivElement | null) => void;
}

export function CustomScrollArea({
  children,
  viewportClassName = "",
  onViewportReady,
}: CustomScrollAreaProps) {
  const { t } = useTranslation();
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const thumbRef = useRef<HTMLDivElement | null>(null);
  const dragStart = useRef<{ y: number; scrollTop: number } | null>(null);
  const metricsRef = useRef({
    clientHeight: 0,
    scrollHeight: 0,
    thumbHeight: 0,
    thumbTravel: 0,
    scrollTravel: 1,
  });
  const frameRef = useRef(0);
  const viewportId = useId();
  const [hasOverflow, setHasOverflow] = useState(false);

  const assignViewportRef = useCallback(
    (viewport: HTMLDivElement | null) => {
      viewportRef.current = viewport;
      onViewportReady?.(viewport);
    },
    [onViewportReady],
  );

  const syncThumb = useCallback(() => {
    frameRef.current = 0;
    const viewport = viewportRef.current;
    if (!viewport) return;

    const clientHeight = viewport.clientHeight;
    const scrollHeight = viewport.scrollHeight;
    const overflow = scrollHeight > clientHeight;
    const thumbHeight = overflow
      ? Math.min(
          clientHeight,
          Math.max(36, (clientHeight * clientHeight) / scrollHeight),
        )
      : clientHeight;
    const thumbTravel = Math.max(0, clientHeight - thumbHeight);
    const scrollTravel = Math.max(1, scrollHeight - clientHeight);
    const thumbTop = (viewport.scrollTop / scrollTravel) * thumbTravel;

    metricsRef.current = {
      clientHeight,
      scrollHeight,
      thumbHeight,
      thumbTravel,
      scrollTravel,
    };

    setHasOverflow((prev) => (prev === overflow ? prev : overflow));

    const thumb = thumbRef.current;
    if (thumb) {
      thumb.style.height = `${thumbHeight}px`;
      thumb.style.transform = `translate3d(-50%, ${thumbTop}px, 0)`;
      thumb.setAttribute(
        "aria-valuenow",
        String(Math.round((viewport.scrollTop / scrollTravel) * 100)),
      );
    }
  }, []);

  const scheduleSync = useCallback(() => {
    if (!frameRef.current) {
      frameRef.current = window.requestAnimationFrame(syncThumb);
    }
  }, [syncThumb]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    syncThumb();
    viewport.addEventListener("scroll", scheduleSync, { passive: true });
    const observer = new ResizeObserver(scheduleSync);
    observer.observe(viewport);
    if (viewport.firstElementChild)
      observer.observe(viewport.firstElementChild);

    return () => {
      if (frameRef.current) window.cancelAnimationFrame(frameRef.current);
      viewport.removeEventListener("scroll", scheduleSync);
      observer.disconnect();
    };
  }, [syncThumb, scheduleSync]);

  useEffect(() => {
    if (hasOverflow) syncThumb();
  }, [hasOverflow, syncThumb]);

  const handleThumbPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStart.current = { y: event.clientY, scrollTop: viewport.scrollTop };
  };

  const handleThumbPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragStart.current || !viewportRef.current) return;
    const { scrollTravel, thumbTravel } = metricsRef.current;
    const delta = event.clientY - dragStart.current.y;
    const ratio = scrollTravel / Math.max(1, thumbTravel);
    viewportRef.current.scrollTop = dragStart.current.scrollTop + delta * ratio;
  };

  const handleTrackPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget || !viewportRef.current) return;
    const { thumbHeight, thumbTravel, scrollTravel } = metricsRef.current;
    const track = event.currentTarget.getBoundingClientRect();
    const ratio =
      (event.clientY - track.top - thumbHeight / 2) / Math.max(1, thumbTravel);
    viewportRef.current.scrollTop =
      Math.max(0, Math.min(1, ratio)) * scrollTravel;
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
            ref={thumbRef}
            role="scrollbar"
            aria-label={t("nav.scrollPage")}
            aria-controls={viewportId}
            aria-orientation="vertical"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={0}
            tabIndex={0}
            className="absolute top-0 left-1/2 w-[0.5rem] rounded-full bg-[var(--wb-bg-control-hover)] transition-colors duration-150 hover:bg-[var(--wb-accent)] focus-visible:bg-[var(--wb-accent)] will-change-transform"
            style={{ transform: "translate3d(-50%, 0, 0)" }}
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
