import { useEffect, useRef, useState } from "react";
import { useAnchoredMenu } from "components/molecules/useAnchoredMenu";

interface AppMenuButtonProps {
  onOpenSettings: () => void;
  onExit: () => void;
}

const menuItemClass =
  "flex w-full items-center gap-[0.5rem] rounded-[0.375rem] bg-transparent px-[0.75rem] py-[0.5625rem] text-left text-[0.8125rem] leading-[1.125rem] text-[var(--wb-text-dropdown)] transition-colors duration-150 hover:text-[var(--wb-accent)] focus-visible:text-[var(--wb-accent)]";

export function AppMenuButton({ onOpenSettings, onExit }: AppMenuButtonProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const menuStyle = useAnchoredMenu({
    open,
    anchorRef,
    menuRef,
    align: "end",
  });

  useEffect(() => {
    if (!open) return;

    const closeOnOutsideClick = (event: PointerEvent) => {
      if (
        containerRef.current &&
        event.target instanceof Node &&
        !containerRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };

    document.addEventListener("pointerdown", closeOnOutsideClick);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative h-full flex-none wb-no-drag">
      <button
        ref={anchorRef}
        type="button"
        aria-label="Open app menu"
        aria-haspopup="menu"
        aria-expanded={open}
        title="More options"
        className="group grid h-full aspect-square place-items-center rounded-none border-0 bg-transparent text-[var(--wb-text-muted)] transition-colors duration-150 hover:bg-[var(--wb-bg-control-hover)] hover:text-[var(--wb-text-topbar)]"
        onClick={() => setOpen((current) => !current)}
      >
        <svg
          viewBox="0 0 16 16"
          className="h-[0.875rem] w-[0.875rem] fill-current opacity-60 transition-opacity group-hover:opacity-100"
          aria-hidden="true"
        >
          <circle cx="8" cy="3" r="1.25" />
          <circle cx="8" cy="8" r="1.25" />
          <circle cx="8" cy="13" r="1.25" />
        </svg>
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Application menu"
          ref={menuRef}
          style={menuStyle}
          className="z-[110] flex w-[12rem] flex-col gap-[0.125rem] overflow-y-auto rounded-b-[0.375rem] rounded-t-none bg-[var(--wb-bg-titlebar)] p-[0.375rem]"
        >
          <button
            type="button"
            role="menuitem"
            className={menuItemClass}
            onClick={() => {
              setOpen(false);
              onOpenSettings();
            }}
          >
            <span>Settings</span>
          </button>
          <a
            href="https://github.com/Crew-Awesome/Weekbox/issues"
            target="_blank"
            rel="noreferrer"
            role="menuitem"
            className={menuItemClass}
            onClick={() => setOpen(false)}
          >
            <span>Give feedback</span>
          </a>
          <button
            type="button"
            role="menuitem"
            className={`${menuItemClass} hover:text-[var(--wb-danger)] focus-visible:text-[var(--wb-danger)]`}
            onClick={onExit}
          >
            <span>Exit</span>
          </button>
        </div>
      )}
    </div>
  );
}
