import type { ReactNode } from "react";
import { TitleBar } from "ui/components/organisms/TitleBar";

interface AppShellProps {
  children?: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  return (
    <div className="wb-shell">
      <TitleBar />
      <main className="wb-stage" aria-label="WeekBox workspace">
        {children}
      </main>
    </div>
  );
}
