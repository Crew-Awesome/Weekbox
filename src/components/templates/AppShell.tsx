import type { ReactNode } from "react";
import { mobile } from "core/native/display/device";
import type { AppRouteId, NavPageId, NavSubItemId } from "core/types/navigation";
import { useCharacterTheme } from "features/theme/useCharacterTheme";
import { CustomCursor } from "components/atoms/CustomCursor";
import { DownBar } from "components/organisms/DownBar";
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
  const { character, hasCharacterChanged, changeCharacter, characterStyle } =
    useCharacterTheme();

  return (
    <div className="flex flex-col h-full w-full bg-[var(--wb-bg-stage)]">
      <TitleBar
        activePage={activePage}
        activeSubItem={activeSubItem}
        character={character}
        hasCharacterChanged={hasCharacterChanged}
        characterStyle={characterStyle}
        mobileToolbar={mobileToolbar}
        onChangeCharacter={changeCharacter}
        onNavigate={onNavigate}
      />
      <main
        className={`flex flex-col flex-1 min-h-0 bg-[var(--wb-bg-stage)] pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)] ${
          mobile ? "" : "pb-[env(safe-area-inset-bottom,0px)]"
        }`}
        aria-label="WeekBox workspace"
      >
        {children}
      </main>
      {mobile && (
        <DownBar
          activePage={activePage}
          activeSubItem={activeSubItem}
          characterStyle={characterStyle}
          onNavigate={onNavigate}
        />
      )}
      <CustomCursor />
    </div>
  );
}
