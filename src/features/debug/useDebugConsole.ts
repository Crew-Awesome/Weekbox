import { useCallback, useRef, useState } from "react";
import type { DebugLine } from "core/types/debug";
import { debugService } from "native/debug/debugService";

export function useDebugConsole() {
  const nextId = useRef(2);
  const [input, setInput] = useState("");
  const [lines, setLines] = useState<DebugLine[]>([
    { id: 1, kind: "output", text: "WeekBox Debug CLI ready. Type 'help'." },
  ]);

  const submitCommand = useCallback(async () => {
    const trimmed = input.trim();
    if (!trimmed) return;

    setInput("");

    if (trimmed === "clear") {
      setLines([]);
      return;
    }

    const inputLine: DebugLine = {
      id: nextId.current++,
      kind: "input",
      text: `> ${trimmed}`,
    };

    setLines((prev) => [...prev, inputLine]);

    try {
      const result = await debugService.runCommand(trimmed);
      const outputLines: DebugLine[] = result.lines.map((text) => ({
        id: nextId.current++,
        kind: result.ok ? "output" : "error",
        text,
      }));
      setLines((prev) => [...prev, ...outputLines]);
    } catch (error) {
      setLines((prev) => [
        ...prev,
        { id: nextId.current++, kind: "error", text: String(error) },
      ]);
    }
  }, [input]);

  return {
    lines,
    input,
    setInput,
    submitCommand,
  };
}
