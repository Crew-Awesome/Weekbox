export type DebugLineKind = "input" | "output" | "error";

export interface DebugLine {
  id: number;
  kind: DebugLineKind;
  text: string;
}

export interface DebugCommandOutput {
  ok: boolean;
  lines: string[];
}
