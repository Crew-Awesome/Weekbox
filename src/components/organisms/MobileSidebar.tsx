import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { NAV_PAGES } from "core/constants/navigation";
import type {
  AppRouteId,
  NavPageId,
  NavSubItemId,
} from "core/types/navigation";
import type { Character } from "features/theme/useCharacterTheme";
import { SidebarNavGroup } from "components/molecules/SidebarNavGroup";
import { UiIcon } from "components/atoms/UiIcon";
import { useTranslation } from "react-i18next";

interface MobileSidebarProps {
  open: boolean;
  activePage: NavPageId;
  activeSubItem: NavSubItemId | null;
  character: Character;
  hasCharacterChanged: boolean;
  characterStyle: CSSProperties;
  onChangeCharacter: () => void;
  onClose: () => void;
  onNavigate: (route: AppRouteId) => void;
}

export function MobileSidebar({
  open,
  activePage,
  activeSubItem,
  character,
  hasCharacterChanged,
  characterStyle,
  onChangeCharacter,
  onClose,
  onNavigate,
}: MobileSidebarProps) {
  const { t } = useTranslation();
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  const [expandedGroup, setExpandedGroup] = useState<NavPageId | null>(
    activePage === "DISCOVER" ? "DISCOVER" : activePage,
  );

  useEffect(() => {
    let frame = 0;
    let frame2 = 0;
    let timeout = 0;
    if (open) {
      setMounted(true);
      frame = window.requestAnimationFrame(() => {
        frame2 = window.requestAnimationFrame(() => setShown(true));
      });
    } else {
      setShown(false);
      timeout = window.setTimeout(() => setMounted(false), 320);
    }
    return () => {
      window.cancelAnimationFrame(frame);
      window.cancelAnimationFrame(frame2);
      window.clearTimeout(timeout);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!mounted) return null;

  return (
    <div
      className={`fixed inset-0 z-[120] flex transition-opacity duration-[250ms] ${shown ? "opacity-100" : "opacity-0"} ${open ? "" : "pointer-events-none"}`}
      style={characterStyle}
      aria-hidden={!open}
    >
      <div
        className={`fixed inset-0 bg-black/50 transition-opacity duration-[250ms] ${shown ? "opacity-100" : "opacity-0"}`}
        aria-hidden="true"
        onClick={onClose}
      />
      <aside
        className={`relative z-[130] flex flex-col w-[min(18rem,82vw)] h-full pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)] bg-[var(--wb-bg-titlebar)] text-[var(--wb-text-topbar)] transition-[transform,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${shown ? "translate-x-0" : "-translate-x-full"}`}
        aria-label={t("nav.sidebar")}
      >
        <div className="flex items-center justify-between gap-[0.75rem] px-[1rem] h-[3.75rem]">
          <div className="flex items-center gap-[0.625rem] min-w-0">
            <button
              type="button"
              onClick={onChangeCharacter}
              aria-label={`${t("nav.changeCharacter")} (${character.name})`}
              className="grid flex-none w-[2.25rem] h-[2.25rem] place-items-center rounded-full border-0 bg-transparent p-0 cursor-pointer"
            >
              <img
                key={character.id}
                src={character.icon}
                alt=""
                draggable={false}
                className={`w-[2.25rem] h-[2.25rem] object-contain pointer-events-none${
                  hasCharacterChanged ? " wb-titlebar-logo-changing" : ""
                }`}
              />
            </button>
            <span className="text-[1.5rem] leading-none font-normal tracking-[0.04em] text-[var(--wb-text-topbar)] translate-y-[0.125rem] truncate">
              WeekBox
            </span>
          </div>

          <button
            type="button"
            aria-label={t("nav.closeNavigation")}
            onClick={onClose}
            className="grid flex-none w-[2rem] h-[2rem] place-items-center rounded-[0.375rem] border-0 bg-transparent text-[var(--wb-text-muted)] hover:text-[var(--wb-text-topbar)] hover:bg-[var(--wb-bg-control)] cursor-pointer transition-colors duration-150"
          >
            <UiIcon name="close" className="h-[1rem] w-[1rem]" />
          </button>
        </div>

        <nav
          className="wb-mobile-hide-y-scrollbar flex flex-col flex-1 gap-[0.375rem] p-[0.75rem] overflow-y-auto"
          aria-label={t("nav.mobileNavigation")}
        >
          {NAV_PAGES.map((page) => (
            <SidebarNavGroup
              key={page.id}
              page={page}
              isActive={activePage === page.id}
              isOpen={expandedGroup === page.id}
              activeSubItem={activeSubItem}
              onToggle={(id) =>
                setExpandedGroup((prev) => (prev === id ? null : id))
              }
              onSelectPage={(pageId) => {
                onNavigate(
                  pageId === "LIBRARY"
                    ? "MODS"
                    : pageId === "COMMUNITY"
                      ? "NEWS"
                      : "HOME",
                );
                if (pageId === "DISCOVER") onClose();
              }}
              onSelectSubItem={(subItemId) => {
                onNavigate(subItemId);
                onClose();
              }}
            />
          ))}
        </nav>
      </aside>
    </div>
  );
}
