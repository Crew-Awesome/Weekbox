import { useDebugConsole } from "features/debug/useDebugConsole";
import { DebugTerminal } from "ui/components/organisms/DebugTerminal";
import { DebugTitleBar } from "ui/components/organisms/DebugTitleBar";
import { AppShell } from "ui/components/templates/AppShell";

export function DebugConsoleFeature() {
  const { lines, input, setInput, submitCommand } = useDebugConsole();

  return (
    <AppShell header={<DebugTitleBar />}>
      <DebugTerminal
        lines={lines}
        input={input}
        onInputChange={setInput}
        onSubmit={() => void submitCommand()}
      />
    </AppShell>
  );
}
