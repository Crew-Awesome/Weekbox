import type { DebugLineKind } from "core/types/debug";

interface TerminalLineProps {
  kind: DebugLineKind;
  text: string;
}

export function TerminalLine({ kind, text }: TerminalLineProps) {
  return <div className={`wb-terminal-line wb-terminal-${kind}`}>{text}</div>;
}
