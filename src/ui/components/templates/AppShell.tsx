import type { ReactNode } from "react";
import { TitleBar } from "ui/components/organisms/TitleBar";

interface AppShellProps {
  header?: ReactNode;
  children?: ReactNode;
}

export function AppShell({ header, children }: AppShellProps) {
  return (
    <div className="wb-shell">
      {header ?? <TitleBar />}
      <main className="wb-stage" aria-label="WeekBox workspace">
        {children}
      </main>
    </div>
  );
}
