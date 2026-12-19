import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { AppRouteId, NavPageId, NavSubItemId } from "core/types/navigation";
import { playUiSound } from "core/audio/uiSound";
import { useIsMobile } from "features/display/useIsMobile";
import { useCharacterTheme } from "features/theme/useCharacterTheme";
import { CustomCursor } from "components/atoms/CustomCursor";
import { MobileSidebar } from "components/organisms/MobileSidebar";
import { TitleBar } from "components/organisms/TitleBar";

interface AppShellProps {
  activePage: NavPageId;
  activeSubItem: NavSubItemId | null;
  mobileToolbar?: ReactNode;
  onNavigate: (route: AppRouteId) => void;
  children?: ReactNode;
}

export function AppShell({
  activePage,
  activeSubItem,
  mobileToolbar,
  onNavigate,
  children,
}: AppShellProps) {
  const isMobile = useIsMobile();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const {
    character,
    hasCharacterChanged,
    keepTheme,
    setKeepTheme,
    changeCharacter,
    characterStyle,
  } = useCharacterTheme();

  useEffect(() => {
    if (!isMobile && sidebarOpen) {
      setSidebarOpen(false);
    }
  }, [isMobile, sidebarOpen]);

  return (
    <div className="flex flex-col h-full w-full bg-[var(--wb-bg-stage)]">
      <TitleBar
        activePage={activePage}
        activeSubItem={activeSubItem}
        character={character}
        hasCharacterChanged={hasCharacterChanged}
        characterStyle={characterStyle}
        sidebarOpen={sidebarOpen}
        mobileToolbar={mobileToolbar}
        onOpenSidebar={() => {
          playUiSound("open");
          setSidebarOpen(true);
        }}
        onChangeCharacter={changeCharacter}
        keepTheme={keepTheme}
        onToggleKeepTheme={setKeepTheme}
        onNavigate={onNavigate}
      />
      <main
        className="flex flex-col flex-1 min-h-0 bg-[var(--wb-bg-stage)] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)]"
        aria-label="WeekBox workspace"
      >
        {children}
      </main>
      {isMobile && (
        <MobileSidebar
          open={sidebarOpen}
          activePage={activePage}
          activeSubItem={activeSubItem}
          character={character}
          hasCharacterChanged={hasCharacterChanged}
          characterStyle={characterStyle}
          onChangeCharacter={changeCharacter}
          onClose={() => {
            playUiSound("close");
            setSidebarOpen(false);
          }}
          onNavigate={onNavigate}
        />
      )}
      <CustomCursor />
    </div>
  );
}
