import { TitleBar } from "ui/components/organisms/TitleBar";

export function AppShell() {
  return (
    <div className="wb-shell">
      <TitleBar />
      <main className="wb-stage" aria-label="WeekBox workspace" />
    </div>
  );
}
