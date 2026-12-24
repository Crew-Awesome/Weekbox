import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useAnchoredMenu } from "components/molecules/useAnchoredMenu";

export interface ChoiceMenuOption {
  value: string;
  label: string;
  icon?: ReactNode;
}

export function ChoiceMenu({
  value,
  options,
  onChange,
  ariaLabel,
  className = "",
}: {
  value: string;
  options: ChoiceMenuOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuStyle = useAnchoredMenu({
    open,
    anchorRef,
    menuRef,
    align: "end",
    mode: "dropdown",
  });
  const selected = options.find((option) => option.value === value);

  useEffect(() => {
    if (!open) return;
    menuRef.current
      ?.querySelector<HTMLButtonElement>('[role="option"][aria-selected="true"]')
      ?.focus();
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !anchorRef.current?.contains(event.target) &&
        !menuRef.current?.contains(event.target)
      ) {
        setOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        anchorRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <div className="min-w-0">
      <button
        ref={anchorRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className={`flex min-h-[2rem] min-w-0 items-center justify-between gap-[0.625rem] rounded-[0.375rem] border border-[var(--wb-border-subtle)] bg-[var(--wb-bg-control)] px-[0.625rem] py-[0.375rem] text-left font-[var(--wb-font-secondary)] text-[0.75rem] text-[var(--wb-text-primary)] transition-colors hover:bg-[var(--wb-bg-control-hover)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--wb-accent)] ${className}`}
      >
        <span className="flex min-w-0 items-center gap-[0.5rem]">
          {selected?.icon}
          <span className="min-w-0 truncate">{selected?.label ?? value}</span>
        </span>
        <span aria-hidden="true" className="flex-none text-[var(--wb-text-muted)]">⌄</span>
      </button>
      {open && (
        <div
          ref={menuRef}
          style={menuStyle}
          role="listbox"
          aria-label={ariaLabel}
          className="z-[1100] flex min-w-[9rem] flex-col overflow-y-auto rounded-[0.375rem] border border-[var(--wb-border-subtle)] bg-[var(--wb-bg-surface)] p-[0.25rem] font-[var(--wb-font-secondary)] shadow-lg"
        >
          {options.map((option) => {
            const isSelected = option.value === value;
            return (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onKeyDown={(event) => {
                  const buttons = Array.from(
                    menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? [],
                  );
                  const index = buttons.indexOf(event.currentTarget);
                  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                    event.preventDefault();
                    const delta = event.key === "ArrowDown" ? 1 : -1;
                    buttons[(index + delta + buttons.length) % buttons.length]?.focus();
                  } else if (event.key === "Home") {
                    event.preventDefault();
                    buttons[0]?.focus();
                  } else if (event.key === "End") {
                    event.preventDefault();
                    buttons[buttons.length - 1]?.focus();
                  }
                }}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                  anchorRef.current?.focus();
                }}
                className={`w-full rounded-[0.25rem] px-[0.5rem] py-[0.375rem] text-left text-[0.75rem] ${isSelected ? "bg-[var(--wb-bg-surface-active)] text-[var(--wb-accent)]" : "text-[var(--wb-text-primary)] hover:bg-[var(--wb-bg-surface-hover)]"}`}
              >
                <span className="flex items-center gap-[0.5rem]">
                  {option.icon}
                  <span className="min-w-0 flex-1 truncate">{option.label}</span>
                  {isSelected && <span aria-hidden="true">✓</span>}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
