import type { DebugLine } from "core/types/debug";
import { TerminalLine } from "ui/components/atoms/TerminalLine";
import { TerminalPrompt } from "ui/components/molecules/TerminalPrompt";

interface DebugTerminalProps {
  lines: DebugLine[];
  input: string;
  onInputChange: (value: string) => void;
  onSubmit: () => void;
}

export function DebugTerminal({
  lines,
  input,
  onInputChange,
  onSubmit,
}: DebugTerminalProps) {
  return (
    <section className="wb-terminal">
      <div className="wb-terminal-log">
        {lines.map((line) => (
          <TerminalLine key={line.id} kind={line.kind} text={line.text} />
        ))}
      </div>
      <TerminalPrompt
        value={input}
        onChange={onInputChange}
        onSubmit={onSubmit}
      />
    </section>
  );
}
