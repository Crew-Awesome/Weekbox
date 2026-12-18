import { useDebugConsole } from "features/debug/useDebugConsole";
import { DebugTerminal } from "ui/components/organisms/DebugTerminal";
import { AppShell } from "ui/components/templates/AppShell";

export function DebugConsoleFeature() {
  const { lines, input, setInput, submitCommand } = useDebugConsole();

  return (
    <AppShell>
      <DebugTerminal
        lines={lines}
        input={input}
        onInputChange={setInput}
        onSubmit={() => void submitCommand()}
      />
    </AppShell>
  );
}
