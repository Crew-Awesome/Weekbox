import type { ReactNode } from "react";
import type { AppRouteId, NavPageId, NavSubItemId } from "core/types/navigation";
import { CustomCursor } from "components/atoms/CustomCursor";
import { TitleBar } from "components/organisms/TitleBar";

interface AppShellProps {
  activePage?: NavPageId;
  activeSubItem?: NavSubItemId | null;
  onNavigate?: (route: AppRouteId) => void;
  children?: ReactNode;
}

export function AppShell({
  activePage,
  activeSubItem,
  onNavigate,
  children,
}: AppShellProps) {
  return (
    <div className="flex flex-col h-full w-full bg-[var(--wb-bg-stage)]">
      <TitleBar
        activePage={activePage}
        activeSubItem={activeSubItem}
        onNavigate={onNavigate}
      />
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
