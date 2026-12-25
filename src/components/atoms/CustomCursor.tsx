import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import cursorCell from "assets/img/cursor/cursor-cell.webp";
import cursorCross from "assets/img/cursor/cursor-cross.webp";
import cursorCrosshair from "assets/img/cursor/cursor-crosshair.webp";
import cursorDefault from "assets/img/cursor/cursor-default.webp";
import cursorEraser from "assets/img/cursor/cursor-eraser.webp";
import cursorGrabbing from "assets/img/cursor/cursor-grabbing.webp";
import cursorHourglass from "assets/img/cursor/cursor-hourglass.webp";
import cursorPointer from "assets/img/cursor/cursor-pointer.webp";
import cursorScroll from "assets/img/cursor/cursor-scroll.webp";
import cursorTextVertical from "assets/img/cursor/cursor-text-vertical.webp";
import cursorText from "assets/img/cursor/cursor-text.webp";
import cursorZoomIn from "assets/img/cursor/cursor-zoom-in.webp";
import cursorZoomOut from "assets/img/cursor/cursor-zoom-out.webp";
import type { CursorKind } from "core/types/cursor";

const CURSOR_IMAGES: Record<CursorKind, string> = {
  default: cursorDefault,
  pointer: cursorPointer,
  text: cursorText,
  "text-vertical": cursorTextVertical,
  grabbing: cursorGrabbing,
  crosshair: cursorCrosshair,
  cell: cursorCell,
  "zoom-in": cursorZoomIn,
  "zoom-out": cursorZoomOut,
  hourglass: cursorHourglass,
  scroll: cursorScroll,
  cross: cursorCross,
  eraser: cursorEraser,
};

const VALID_CURSORS = new Set<CursorKind>([
  "default",
  "pointer",
  "text",
  "text-vertical",
  "grabbing",
  "crosshair",
  "cell",
  "zoom-in",
  "zoom-out",
  "hourglass",
  "scroll",
  "cross",
  "eraser",
]);

function resolveCursorKind(target: EventTarget | null): CursorKind {
  if (!(target instanceof Element)) return "default";

  const explicit = target.closest("[data-cursor]")?.getAttribute("data-cursor");
  if (explicit && VALID_CURSORS.has(explicit as CursorKind)) {
    return explicit as CursorKind;
  }

  if (target.closest(":disabled, [aria-disabled='true']")) {
    return "cross";
  }

  if (target.closest("input, textarea, [contenteditable='true']")) {
    return "text";
  }

  if (
    target.closest(
      "button, a, [role='button'], [role='menuitem'], summary, select, label[for]",
    )
  ) {
    return "pointer";
  }

  return "default";
}

export function CustomCursor() {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const posRef = useRef({ x: 0, y: 0 });
  const visibleRef = useRef(false);
  const availableRef = useRef(true);
  const kindRef = useRef<CursorKind>("default");
  const frameRef = useRef(0);

  useEffect(() => {
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
    if (!finePointer.matches) return;

    const flush = () => {
      frameRef.current = 0;
      const el = imgRef.current;
      if (!el || !availableRef.current) return;
      el.style.transform = `translate3d(${posRef.current.x}px, ${posRef.current.y}px, 0)`;
      el.style.opacity = visibleRef.current ? "1" : "0";
      const nextSrc = CURSOR_IMAGES[kindRef.current];
      if (el.getAttribute("src") !== nextSrc) {
        el.src = nextSrc;
      }
    };

    const scheduleFlush = () => {
      if (!frameRef.current) {
        frameRef.current = window.requestAnimationFrame(flush);
      }
    };

    const handleMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      if (!availableRef.current) return;
      document.documentElement.classList.add("wb-custom-cursor-ready");
      posRef.current.x = event.clientX;
      posRef.current.y = event.clientY;
      visibleRef.current = true;
      kindRef.current = resolveCursorKind(event.target);
      scheduleFlush();
    };

    const handleLeave = () => {
      if (!visibleRef.current) return;
      visibleRef.current = false;
      document.documentElement.classList.remove("wb-custom-cursor-ready");
      scheduleFlush();
    };

    const handlePointerOver = (event: PointerEvent) => {
      if (event.target instanceof HTMLIFrameElement) handleLeave();
    };

    window.addEventListener("pointermove", handleMove, { passive: true });
    window.addEventListener("pointerover", handlePointerOver, {
      passive: true,
    });
    document.addEventListener("mouseleave", handleLeave);
    window.addEventListener("blur", handleLeave);

    return () => {
      if (frameRef.current) window.cancelAnimationFrame(frameRef.current);
      document.documentElement.classList.remove("wb-custom-cursor-ready");
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerover", handlePointerOver);
      document.removeEventListener("mouseleave", handleLeave);
      window.removeEventListener("blur", handleLeave);
    };
  }, []);

  return createPortal((
    <img
      ref={imgRef}
      src={CURSOR_IMAGES.default}
      alt=""
      draggable={false}
      aria-hidden="true"
      className="fixed top-0 left-0 z-[2147483647] w-6 h-6 object-contain pointer-events-none select-none will-change-transform"
      style={{ opacity: 0, transform: "translate3d(0, 0, 0)" }}
      onError={() => {
        availableRef.current = false;
        visibleRef.current = false;
        document.documentElement.classList.remove("wb-custom-cursor-ready");
      }}
    />
  ), document.body);
}
