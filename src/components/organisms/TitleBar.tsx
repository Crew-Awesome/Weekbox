import { useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { NAV_PAGES } from "core/constants/navigation";
import { playUiSound } from "core/audio/uiSound";
import { windowService } from "core/native/window/windowService";
import type {
  AppRouteId,
  NavPageId,
  NavSubItemId,
} from "core/types/navigation";
import { useIsMobile } from "features/display/useIsMobile";
import type { Character } from "features/theme/useCharacterTheme";
import { useChristmasThemeSetting } from "features/theme/useChristmasThemeSetting";
import { useHideOnLaunchSetting } from "features/settings/useHideOnLaunchSetting";
import {
  useSoundSetting,
  useSoundVolumeSetting,
} from "features/settings/useSoundSetting";
import { useWindowControls } from "features/window/useWindowControls";
import { HamburgerButton } from "components/atoms/HamburgerButton";
import { NavDropdownItem } from "components/molecules/NavDropdownItem";
import { WindowControlsGroup } from "components/molecules/WindowControlsGroup";
import { SettingsDialog } from "features/settings/SettingsDialog";
import { useTranslation } from "react-i18next";

interface TitleBarProps {
  activePage: NavPageId;
  activeSubItem: NavSubItemId | null;
  character: Character;
  hasCharacterChanged: boolean;
  characterStyle: CSSProperties;
  keepTheme: boolean;
  sidebarOpen?: boolean;
  mobileToolbar?: ReactNode;
  mobileBackgroundImage?: string;
  onOpenSidebar?: () => void;
  onChangeCharacter: () => void;
  onToggleKeepTheme: (enabled: boolean) => void;
  carouselAutoPlay: boolean;
  onToggleCarouselAutoPlay: (enabled: boolean) => void;
  onNavigate: (route: AppRouteId) => void;
  canGoBack: boolean;
  canGoForward: boolean;
  onGoBack: () => void;
  onGoForward: () => void;
}

export function TitleBar({
  activePage,
  activeSubItem,
  character,
  hasCharacterChanged,
  characterStyle,
  sidebarOpen = false,
  mobileToolbar,
  mobileBackgroundImage,
  onOpenSidebar,
  onChangeCharacter,
  keepTheme,
  onToggleKeepTheme,
  carouselAutoPlay,
  onToggleCarouselAutoPlay,
  onNavigate,
  canGoBack,
  canGoForward,
  onGoBack,
  onGoForward,
}: TitleBarProps) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const { controls, triggerControl } = useWindowControls();
  const [christmasThemeEnabled, setChristmasThemeEnabled] =
    useChristmasThemeSetting();
  const [soundsMuted, setSoundsMuted] = useSoundSetting();
  const [soundVolume, setSoundVolume] = useSoundVolumeSetting();
  const [hideOnLaunch, setHideOnLaunch] = useHideOnLaunchSetting();
  const [openDropdown, setOpenDropdown] = useState<NavPageId | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <header
      className="relative z-50 flex items-center gap-[0.625rem] shrink-0 select-none h-[calc(clamp(3.5rem,7vh,4rem)+env(safe-area-inset-top,0px))] min-h-[calc(3.5rem+env(safe-area-inset-top,0px))] pt-[env(safe-area-inset-top,0px)] pl-[max(clamp(0.625rem,2.5vw,1.5rem),env(safe-area-inset-left,0px))] pr-[max(clamp(0.5rem,1.4vw,1rem),env(safe-area-inset-right,0px))] [@media(hover:hover)_and_(pointer:fine)]:pr-0 bg-[var(--wb-bg-titlebar)] text-[var(--wb-text-topbar)] max-[420px]:pl-[0.625rem] max-[420px]:pr-[0.5rem] transition-colors duration-500"
      aria-label={t("nav.titleBar")}
      data-character={character.id}
      style={characterStyle}
    >
      {isMobile ? (
        <>
          {mobileBackgroundImage && (
            <img
              src={mobileBackgroundImage}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 z-0 h-full w-[68%] object-cover object-left opacity-80 [mask-image:linear-gradient(to_right,#000_0%,#000_45%,transparent_100%)] [-webkit-mask-image:linear-gradient(to_right,#000_0%,#000_45%,transparent_100%)]"
            />
          )}
          <div className="relative z-10 flex-none">
            <HamburgerButton
              open={sidebarOpen}
              onClick={() => onOpenSidebar?.()}
            />
          </div>
          <div className="relative z-10 flex flex-1 items-center gap-[0.5rem] min-w-0">
            {mobileToolbar}
          </div>
        </>
      ) : (
        <>
          <div
            className="hidden sm:flex flex-none items-center gap-[0.125rem] h-full mr-[clamp(0.25rem,1vw,0.5rem)] text-[var(--wb-text-muted)]"
            aria-label={t("nav.history")}
          >
            <button
              type="button"
              aria-label={t("nav.goBack")}
              title={t("nav.goBack")}
              disabled={!canGoBack}
              onClick={onGoBack}
              className="wb-no-drag grid h-[2rem] w-[1.75rem] place-items-center rounded-[0.25rem] border-0 bg-transparent p-0 transition-colors enabled:hover:bg-[var(--wb-bg-control)] enabled:hover:text-[var(--wb-text-topbar)] disabled:cursor-default disabled:opacity-35"
            >
              <svg
                className="h-[0.875rem] w-[0.875rem] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.7px]"
                viewBox="0 0 14 14"
                aria-hidden="true"
              >
                <path d="M9 2.5 4.5 7 9 11.5" />
              </svg>
            </button>
            <button
              type="button"
              aria-label={t("nav.goForward")}
              title={t("nav.goForward")}
              disabled={!canGoForward}
              onClick={onGoForward}
              className="wb-no-drag grid h-[2rem] w-[1.75rem] place-items-center rounded-[0.25rem] border-0 bg-transparent p-0 transition-colors enabled:hover:bg-[var(--wb-bg-control)] enabled:hover:text-[var(--wb-text-topbar)] disabled:cursor-default disabled:opacity-35"
            >
              <svg
                className="h-[0.875rem] w-[0.875rem] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.7px]"
                viewBox="0 0 14 14"
                aria-hidden="true"
              >
                <path d="m5 2.5 4.5 4.5L5 11.5" />
              </svg>
            </button>
          </div>

          <button
            className="wb-no-drag grid flex-none w-[2.5rem] h-[2.5rem] max-[420px]:w-[2rem] max-[420px]:h-[2rem] place-items-center rounded-full border-0 bg-transparent p-0 cursor-pointer"
            type="button"
            aria-label={`${t("nav.changeCharacter")} (${character.name})`}
            title={t("nav.changeCharacter")}
            onClick={onChangeCharacter}
          >
            <img
              key={character.id}
              className={`w-[2.5rem] h-[2.5rem] max-[420px]:w-[2rem] max-[420px]:h-[2rem] object-contain pointer-events-none${hasCharacterChanged ? " wb-titlebar-logo-changing" : ""}`}
              src={character.icon}
              alt=""
              draggable={false}
            />
          </button>

          <nav
            className="absolute left-1/2 top-0 bottom-0 z-10 flex -translate-x-1/2 items-center h-full min-w-0 gap-[clamp(0.125rem,0.8vw,0.5rem)] max-sm:gap-1 max-[420px]:gap-0.5"
            aria-label={t("nav.pages")}
          >
            {NAV_PAGES.map((page) => (
              <NavDropdownItem
                key={page.id}
                page={page}
                isActive={activePage === page.id}
                isOpen={openDropdown === page.id}
                activeSubItem={activeSubItem}
                onOpen={setOpenDropdown}
                onClose={() => setOpenDropdown(null)}
                onSelectPage={(pageId) => {
                  onNavigate(
                    pageId === "LIBRARY"
                      ? "MODS"
                      : pageId === "COMMUNITY"
                        ? "NEWS"
                        : "HOME",
                  );
                }}
                onSelectSubItem={(_pageId, subItemId) => {
                  setOpenDropdown(null);
                  onNavigate(subItemId);
                }}
              />
            ))}
            <button
              type="button"
              className="inline-flex h-full items-center whitespace-nowrap border-0 bg-transparent px-2 pt-[0.125rem] text-[clamp(0.75rem,1.55vw,1rem)] font-normal uppercase leading-none tracking-[0.045em] text-[var(--wb-text-topbar)] transition-colors duration-150 hover:text-[var(--wb-accent)] max-[420px]:px-1 max-[420px]:text-[clamp(0.625rem,3vw,0.75rem)] max-[420px]:tracking-[0.025em]"
              onClick={() => {
                playUiSound("open");
                setSettingsOpen(true);
              }}
            >
              {t("nav.settings")}
            </button>
          </nav>

          <div
            className="flex-1 min-w-0 h-full"
            onMouseDown={(event) => {
              if (event.button === 0) void windowService.startDrag();
            }}
          />
          <WindowControlsGroup controls={controls} onTrigger={triggerControl} />
        </>
      )}
      {settingsOpen && (
        <SettingsDialog
          character={character}
          keepTheme={keepTheme}
          soundsMuted={soundsMuted}
          soundVolume={soundVolume}
          christmasThemeEnabled={christmasThemeEnabled}
          hideOnLaunch={hideOnLaunch}
          carouselAutoPlay={carouselAutoPlay}
          onChangeCharacter={onChangeCharacter}
          onToggleKeepTheme={onToggleKeepTheme}
          onToggleSoundsMuted={setSoundsMuted}
          onChangeSoundVolume={setSoundVolume}
          onToggleChristmasTheme={setChristmasThemeEnabled}
          onToggleHideOnLaunch={setHideOnLaunch}
          onToggleCarouselAutoPlay={onToggleCarouselAutoPlay}
          onClose={() => {
            playUiSound("close");
            setSettingsOpen(false);
          }}
        />
      )}
    </header>
  );
}
