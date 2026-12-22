import { useLayoutEffect, useState } from "react";
import type { CSSProperties, RefObject } from "react";

interface AnchoredMenuOptions {
  open: boolean;
  anchorRef: RefObject<HTMLElement | null>;
  menuRef: RefObject<HTMLElement | null>;
  align?: "start" | "end";
  side?: "left" | "right";
  gap?: number;
  mode?: "dropdown" | "submenu";
}

export function useAnchoredMenu({
  open,
  anchorRef,
  menuRef,
  align = "start",
  side = "right",
  gap = 4,
  mode,
}: AnchoredMenuOptions): CSSProperties {
  const [style, setStyle] = useState<CSSProperties>({
    position: "fixed",
    visibility: "hidden",
  });

  useLayoutEffect(() => {
    if (!open) return;

    const update = () => {
      const anchor = anchorRef.current?.getBoundingClientRect();
      const menu = menuRef.current;
      if (!anchor || !menu) return;

      const topbar = document.querySelector<HTMLElement>(
        '[aria-label="WeekBox title bar"]',
      );
      const topBoundary = Math.max(
        8,
        topbar?.getBoundingClientRect().bottom ?? 8,
      );
      const menuRect = menu.getBoundingClientRect();
      const naturalHeight = menu.scrollHeight;
      const maxWidth = Math.max(0, window.innerWidth - 16);
      const renderedWidth = Math.min(menuRect.width, maxWidth);

      let top: number;
      let left: number;
      let maxHeight: number;

      if (mode === "submenu") {
        const availableRight = window.innerWidth - anchor.right - 8;
        const availableLeft = anchor.left - 8;
        const preferLeft = side === "left";
        const openLeft = preferLeft
          ? menuRect.width > availableLeft && menuRect.width <= availableRight
            ? false
            : true
          : menuRect.width > availableRight && menuRect.width <= availableLeft;
        left = openLeft ? anchor.left - menuRect.width : anchor.right;
        maxHeight = Math.max(0, window.innerHeight - topBoundary - 8);
        const clampedHeight = Math.min(naturalHeight, maxHeight);
        top = Math.min(
          Math.max(topBoundary, anchor.top),
          Math.max(topBoundary, window.innerHeight - clampedHeight - 8),
        );
      } else {
        const downStart = Math.max(anchor.bottom, topBoundary);
        const availableDown = Math.max(
          0,
          window.innerHeight - downStart - gap - 8,
        );
        const availableUp = Math.max(0, anchor.top - topBoundary - gap);
        const fitsDown = naturalHeight <= availableDown;
        const fitsUp = naturalHeight <= availableUp;
        const openDown = fitsDown || (!fitsUp && availableDown >= availableUp);
        maxHeight = openDown ? availableDown : availableUp;
        top = openDown
          ? downStart + gap
          : Math.max(
              topBoundary,
              anchor.top - gap - Math.min(naturalHeight, maxHeight),
            );

        if (mode === "dropdown") {
          left =
            align === "end"
              ? anchor.right - menuRect.width
              : anchor.left;
        } else {
          const availableRight = window.innerWidth - anchor.right - 8;
          const availableLeft = anchor.left - 8;
          const preferLeft = side === "left";
          const openLeft = preferLeft
            ? menuRect.width > availableLeft && menuRect.width <= availableRight
              ? false
              : true
            : menuRect.width > availableRight &&
              menuRect.width <= availableLeft;
          left = openLeft ? anchor.left - menuRect.width : anchor.right;
          if (align === "end" && !openLeft) {
            left = anchor.right - menuRect.width;
          }
          if (openLeft && align === "start") {
            left = anchor.left - menuRect.width;
          }
        }
      }

      left = Math.min(
        Math.max(8, left),
        Math.max(8, window.innerWidth - renderedWidth - 8),
      );

      setStyle({
        position: "fixed",
        top,
        left,
        maxHeight,
        maxWidth,
        overflowY: naturalHeight > maxHeight ? "auto" : undefined,
        overflowX: "auto",
        visibility: "visible",
      });
    };

    update();
    const frame = window.requestAnimationFrame(update);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [align, anchorRef, gap, menuRef, mode, open, side]);

  return style;
}
