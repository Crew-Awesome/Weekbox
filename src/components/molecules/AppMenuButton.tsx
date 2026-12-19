import { useEffect, useRef, useState } from "react";

interface AppMenuButtonProps {
  onOpenSettings: () => void;
  onExit: () => void;
}

const menuItemClass =
  "flex w-full items-center rounded-[0.375rem] bg-transparent px-[0.75rem] py-[0.5625rem] text-left text-[0.8125rem] leading-[1.125rem] text-[var(--wb-text-dropdown)] transition-colors duration-150 hover:text-[var(--wb-accent)] focus-visible:text-[var(--wb-accent)]";

export function AppMenuButton({ onOpenSettings, onExit }: AppMenuButtonProps) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const closeOnOutsideClick = (event: PointerEvent) => {
      if (
        menuRef.current &&
        event.target instanceof Node &&
        !menuRef.current.contains(event.target)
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
    <div ref={menuRef} className="relative flex-none wb-no-drag">
      <button
        type="button"
        aria-label="Open app menu"
        aria-haspopup="menu"
        aria-expanded={open}
        title="More options"
        className="group grid h-[1.875rem] w-[1.875rem] place-items-center rounded-full border-0 bg-[var(--wb-bg-control)] text-[var(--wb-text-muted)] transition-colors duration-150 hover:bg-[var(--wb-bg-control-hover)] hover:text-[var(--wb-text-topbar)] max-[420px]:h-6 max-[420px]:w-6"
        onClick={() => setOpen((current) => !current)}
      >
        <svg
          viewBox="0 0 16 16"
          className="h-[0.875rem] w-[0.875rem] fill-current opacity-60 transition-opacity group-hover:opacity-100"
          aria-hidden="true"
        >
          <circle cx="3" cy="8" r="1.25" />
          <circle cx="8" cy="8" r="1.25" />
          <circle cx="13" cy="8" r="1.25" />
        </svg>
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Application menu"
          className="absolute right-0 top-[calc(100%+0.5rem)] z-[110] flex w-[12rem] flex-col gap-[0.125rem] rounded-[0.5rem] bg-[var(--wb-bg-titlebar)] p-[0.375rem] shadow-[0_0.5rem_1.5rem_rgba(0,0,0,0.45)]"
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
            Settings
          </button>
          <a
            href="https://github.com/Crew-Awesome/Weekbox/issues"
            target="_blank"
            rel="noreferrer"
            role="menuitem"
            className={menuItemClass}
            onClick={() => setOpen(false)}
          >
            Give feedback
          </a>
          <button
            type="button"
            role="menuitem"
            className={`${menuItemClass} hover:text-[var(--wb-danger)] focus-visible:text-[var(--wb-danger)]`}
            onClick={onExit}
          >
            Exit
          </button>
        </div>
      )}
    </div>
  );
}
