export type CursorKind =
  | "default"
  | "pointer"
  | "text"
  | "text-vertical"
  | "grabbing"
  | "crosshair"
  | "cell"
  | "zoom-in"
  | "zoom-out"
  | "hourglass"
  | "scroll"
  | "cross"
  | "eraser";

export interface CursorState {
  x: number;
  y: number;
  visible: boolean;
  kind: CursorKind;
}
