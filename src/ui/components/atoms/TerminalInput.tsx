interface TerminalInputProps {
  value: string;
  onChange: (value: string) => void;
}

export function TerminalInput({ value, onChange }: TerminalInputProps) {
  return (
    <input
      type="text"
      className="wb-terminal-input"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder="Type a command (help)..."
      autoFocus
      spellCheck={false}
      autoComplete="off"
    />
  );
}
