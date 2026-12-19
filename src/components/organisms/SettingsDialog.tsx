import { useEffect } from "react";
import { createPortal } from "react-dom";
import type { CSSProperties } from "react";
import type { Character } from "features/theme/useCharacterTheme";

interface SettingsDialogProps {
  character: Character;
  keepTheme: boolean;
  christmasThemeEnabled: boolean;
  onChangeCharacter: () => void;
  onToggleKeepTheme: (enabled: boolean) => void;
  onToggleChristmasTheme: (enabled: boolean) => void;
  onClose: () => void;
}

export function SettingsDialog({
  character,
  keepTheme,
  christmasThemeEnabled,
  onChangeCharacter,
  onToggleKeepTheme,
  onToggleChristmasTheme,
  onClose,
}: SettingsDialogProps) {
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-[999] grid place-items-center bg-black/65 p-[1rem]"
      style={{ "--wb-accent": character.accent } as CSSProperties}
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-dialog-title"
        className="w-full max-w-[32rem] rounded-[0.75rem] bg-[var(--wb-bg-surface)] p-[1.25rem] text-[var(--wb-text-topbar)] shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="mb-[1.5rem] flex items-center justify-between">
          <h2 id="settings-dialog-title" className="text-[1.25rem]">
            Settings
          </h2>
          <button
            type="button"
            aria-label="Close settings"
            className="grid h-[2rem] w-[2rem] place-items-center rounded-[0.375rem] border-0 bg-transparent text-[var(--wb-text-muted)] transition-colors hover:text-[var(--wb-text-topbar)]"
            onClick={onClose}
          >
            <svg
              viewBox="0 0 16 16"
              className="h-4 w-4 fill-none stroke-current"
              aria-hidden="true"
            >
              <path d="m4 4 8 8M12 4l-8 8" strokeWidth="1.5" />
            </svg>
          </button>
        </header>

        <section aria-labelledby="settings-general-title">
          <h3
            id="settings-general-title"
            className="mb-[0.75rem] text-[0.8125rem] uppercase tracking-[0.05em] text-[var(--wb-text-muted)]"
          >
            General
          </h3>
          <div className="flex items-center justify-between gap-[1rem] rounded-[0.5rem] bg-[var(--wb-bg-control)] p-[0.75rem]">
            <span className="text-[0.9375rem]">Keep theme</span>
            <button
              type="button"
              role="switch"
              aria-label="Keep character theme"
              aria-checked={keepTheme}
              className={`relative h-[1.375rem] w-[2.5rem] flex-none rounded-full border-0 transition-colors duration-200 ${
                keepTheme
                  ? "bg-[var(--wb-accent)]"
                  : "bg-[var(--wb-bg-control-hover)]"
              }`}
              onClick={() => onToggleKeepTheme(!keepTheme)}
            >
              <span
                className={`absolute top-[0.1875rem] h-[1rem] w-[1rem] rounded-full bg-[var(--wb-text-topbar)] transition-transform duration-200 ${
                  keepTheme ? "translate-x-[1.25rem]" : "translate-x-[0.1875rem]"
                }`}
              />
            </button>
          </div>
        </section>

        <section className="mt-[1.5rem]" aria-labelledby="settings-appearance-title">
          <h3
            id="settings-appearance-title"
            className="mb-[0.75rem] text-[0.8125rem] uppercase tracking-[0.05em] text-[var(--wb-text-muted)]"
          >
            Appearance
          </h3>
          <div className="flex items-center justify-between gap-[1rem] rounded-[0.5rem] bg-[var(--wb-bg-control)] p-[0.75rem]">
            <div className="flex min-w-0 items-center gap-[0.75rem]">
              <img
                src={character.icon}
                alt=""
                className="h-[2.25rem] w-[2.25rem] flex-none object-contain"
              />
              <span className="truncate text-[0.9375rem]">
                {character.name} theme
              </span>
            </div>
            <button
              type="button"
              className="flex-none rounded-[0.375rem] border-0 bg-[var(--wb-bg-control-hover)] px-[0.75rem] py-[0.5rem] text-[0.8125rem] text-[var(--wb-text-topbar)] transition-colors hover:text-[var(--wb-accent)]"
              onClick={onChangeCharacter}
            >
              Change
            </button>
          </div>
        </section>

        <section
          className="mt-[1.5rem]"
          aria-labelledby="settings-seasonal-title"
        >
          <h3
            id="settings-seasonal-title"
            className="mb-[0.75rem] text-[0.8125rem] uppercase tracking-[0.05em] text-[var(--wb-text-muted)]"
          >
            Seasonal theme
          </h3>
          <div className="flex items-center justify-between gap-[1rem] rounded-[0.5rem] bg-[var(--wb-bg-control)] p-[0.75rem]">
            <span className="text-[0.9375rem]">Christmas Browse theme</span>
            <button
              type="button"
              role="switch"
              aria-label="Christmas Browse theme"
              aria-checked={christmasThemeEnabled}
              className={`relative h-[1.375rem] w-[2.5rem] flex-none rounded-full border-0 transition-colors duration-200 ${
                christmasThemeEnabled
                  ? "bg-[var(--wb-accent)]"
                  : "bg-[var(--wb-bg-control-hover)]"
              }`}
              onClick={() =>
                onToggleChristmasTheme(!christmasThemeEnabled)
              }
            >
              <span
                className={`absolute top-[0.1875rem] h-[1rem] w-[1rem] rounded-full bg-[var(--wb-text-topbar)] transition-transform duration-200 ${
                  christmasThemeEnabled ? "translate-x-[1.25rem]" : "translate-x-[0.1875rem]"
                }`}
              />
            </button>
          </div>
        </section>
      </section>
    </div>,
    document.body,
  );
}
