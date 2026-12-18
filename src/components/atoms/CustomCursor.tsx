import cursorCell from "assets/img/cursor/cursor-cell.png";
import cursorCross from "assets/img/cursor/cursor-cross.png";
import cursorCrosshair from "assets/img/cursor/cursor-crosshair.png";
import cursorDefault from "assets/img/cursor/cursor-default.png";
import cursorEraser from "assets/img/cursor/cursor-eraser.png";
import cursorGrabbing from "assets/img/cursor/cursor-grabbing.png";
import cursorHourglass from "assets/img/cursor/cursor-hourglass.png";
import cursorPointer from "assets/img/cursor/cursor-pointer.png";
import cursorScroll from "assets/img/cursor/cursor-scroll.png";
import cursorTextVertical from "assets/img/cursor/cursor-text-vertical.png";
import cursorText from "assets/img/cursor/cursor-text.png";
import cursorZoomIn from "assets/img/cursor/cursor-zoom-in.png";
import cursorZoomOut from "assets/img/cursor/cursor-zoom-out.png";
import type { CursorKind } from "core/types/cursor";
import { useCustomCursor } from "features/cursor/useCustomCursor";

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

export function CustomCursor() {
  const { x, y, visible, kind } = useCustomCursor();

  if (!visible) return null;

  return (
    <img
      src={CURSOR_IMAGES[kind]}
      alt=""
      draggable={false}
      aria-hidden="true"
      className="fixed top-0 left-0 z-[9999] w-6 h-6 object-contain pointer-events-none select-none"
      style={{ transform: `translate3d(${x}px, ${y}px, 0)` }}
    />
  );
}
