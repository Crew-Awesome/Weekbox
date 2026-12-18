import type { FormEvent } from "react";
import { TerminalInput } from "ui/components/atoms/TerminalInput";

interface TerminalPromptProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
}

export function TerminalPrompt({
  value,
  onChange,
  onSubmit,
}: TerminalPromptProps) {
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit();
  };

  return (
    <form className="wb-terminal-prompt" onSubmit={handleSubmit}>
      <span className="wb-terminal-caret">&gt;</span>
      <TerminalInput value={value} onChange={onChange} />
    </form>
  );
}
