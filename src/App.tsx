import { ConstructionNotice } from "ui/components/status/ConstructionNotice";
import { AppShell } from "ui/layouts/AppShell";
import "ui/styles/theme.css";

export function App() {
  return (
    <AppShell>
      <ConstructionNotice />
    </AppShell>
  );
}

export default App;
