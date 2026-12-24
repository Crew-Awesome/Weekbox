import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import type {
  AppRouteId,
  NavPageId,
  NavSubItemId,
} from "core/types/navigation";
import { playUiSound } from "core/audio/uiSound";
import { useIsMobile } from "features/display/useIsMobile";
import { useCharacterTheme } from "features/theme/useCharacterTheme";
import { CustomCursor } from "components/atoms/CustomCursor";
import { MobileSidebar } from "components/organisms/MobileSidebar";
import { TitleBar } from "components/organisms/TitleBar";
import { useTranslation } from "react-i18next";

interface AppShellProps {
  activePage: NavPageId;
  activeSubItem: NavSubItemId | null;
  mobileToolbar?: ReactNode;
  mobileBackgroundImage?: string;
  onNavigate: (route: AppRouteId) => void;
  carouselAutoPlay: boolean;
  onToggleCarouselAutoPlay: (enabled: boolean) => void;
  canGoBack: boolean;
  canGoForward: boolean;
  onGoBack: () => void;
  onGoForward: () => void;
  children?: ReactNode;
}

export function AppShell({
  activePage,
  activeSubItem,
  mobileToolbar,
  mobileBackgroundImage,
  onNavigate,
  carouselAutoPlay,
  onToggleCarouselAutoPlay,
  canGoBack,
  canGoForward,
  onGoBack,
  onGoForward,
  children,
}: AppShellProps) {
  const isMobile = useIsMobile();
  const { t } = useTranslation();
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
    <div className="flex h-full w-full flex-col overflow-hidden bg-[var(--wb-bg-stage)]">
      <TitleBar
        activePage={activePage}
        activeSubItem={activeSubItem}
        character={character}
        hasCharacterChanged={hasCharacterChanged}
        characterStyle={characterStyle}
        sidebarOpen={sidebarOpen}
        mobileToolbar={mobileToolbar}
        mobileBackgroundImage={mobileBackgroundImage}
        onOpenSidebar={() => {
          playUiSound("open");
          setSidebarOpen(true);
        }}
        onChangeCharacter={changeCharacter}
        keepTheme={keepTheme}
        onToggleKeepTheme={setKeepTheme}
        onNavigate={onNavigate}
        carouselAutoPlay={carouselAutoPlay}
        onToggleCarouselAutoPlay={onToggleCarouselAutoPlay}
        canGoBack={canGoBack}
        canGoForward={canGoForward}
        onGoBack={onGoBack}
        onGoForward={onGoForward}
      />
      <main
        className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--wb-bg-stage)] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)]"
        aria-label={t("nav.workspace")}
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
