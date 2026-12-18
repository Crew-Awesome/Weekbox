import type { ReactNode } from "react";
import { CustomCursor } from "components/atoms/CustomCursor";
import { TitleBar } from "components/organisms/TitleBar";

interface AppShellProps {
  children?: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  return (
    <div className="flex flex-col h-full w-full bg-[var(--wb-bg-stage)]">
      <TitleBar />
      <main
        className="flex flex-col flex-1 min-h-0 bg-[var(--wb-bg-stage)] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)]"
        aria-label="WeekBox workspace"
      >
        {children}
      </main>
      <CustomCursor />
    </div>
  );
}
