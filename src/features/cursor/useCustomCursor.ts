import { useEffect, useState } from "react";
import type { CursorKind, CursorState } from "core/types/cursor";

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

export function useCustomCursor(): CursorState {
  const [state, setState] = useState<CursorState>({
    x: 0,
    y: 0,
    visible: false,
    kind: "default",
  });

  useEffect(() => {
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
    if (!finePointer.matches) return;

    const handleMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const kind = resolveCursorKind(event.target);
      setState({
        x: event.clientX,
        y: event.clientY,
        visible: true,
        kind,
      });
    };

    const handleLeave = () => {
      setState((prev) => (prev.visible ? { ...prev, visible: false } : prev));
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
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerover", handlePointerOver);
      document.removeEventListener("mouseleave", handleLeave);
      window.removeEventListener("blur", handleLeave);
    };
  }, []);

  return state;
}
