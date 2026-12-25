import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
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
    align: "start",
    mode: "dropdown",
  });
  const selected = options.find((option) => option.value === value);

  useEffect(() => {
    if (!open) return;
    menuRef.current
      ?.querySelector<HTMLButtonElement>(
        '[role="option"][aria-selected="true"]',
      )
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
          if (
            event.key === "ArrowDown" ||
            event.key === "Enter" ||
            event.key === " "
          ) {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className={`flex min-h-[2.5rem] min-w-0 items-center justify-between gap-[0.75rem] rounded-[0.5rem] border-0 bg-[var(--wb-bg-control)] px-[0.75rem] py-[0.5rem] text-left font-[var(--wb-font-secondary)] text-[0.8125rem] text-[var(--wb-text-primary)] transition-colors hover:bg-[var(--wb-bg-control-hover)] focus-visible:outline-none focus-visible:bg-[var(--wb-bg-control-hover)] ${className}`}
      >
        <span className="flex min-w-0 items-center gap-[0.5rem]">
          {selected?.icon}
          <span className="min-w-0 truncate">{selected?.label ?? value}</span>
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 12 12"
          className={`h-[0.75rem] w-[0.75rem] flex-none fill-none stroke-current text-[var(--wb-text-muted)] transition-transform ${open ? "rotate-180" : ""}`}
        >
          <path
            d="m2.5 4.5 3.5 3 3.5-3"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {open && createPortal((
        <div
          ref={menuRef}
          style={{
            ...menuStyle,
            width: anchorRef.current?.getBoundingClientRect().width,
          }}
          role="listbox"
          aria-label={ariaLabel}
          className="z-[1100] flex max-h-[min(20rem,calc(100vh-4rem))] min-w-[9rem] flex-col gap-[0.125rem] overflow-x-hidden overflow-y-auto rounded-[0.5rem] bg-[var(--wb-bg-surface)] p-[0.375rem] font-[var(--wb-font-secondary)] shadow-lg"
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
                    menuRef.current?.querySelectorAll<HTMLButtonElement>(
                      '[role="option"]',
                    ) ?? [],
                  );
                  const index = buttons.indexOf(event.currentTarget);
                  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                    event.preventDefault();
                    const delta = event.key === "ArrowDown" ? 1 : -1;
                    buttons[
                      (index + delta + buttons.length) % buttons.length
                    ]?.focus();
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
                className={`min-h-[2.25rem] w-full rounded-[0.375rem] px-[0.625rem] py-[0.5rem] text-left text-[0.8125rem] transition-colors ${isSelected ? "bg-[var(--wb-bg-surface-active)] text-[var(--wb-accent)]" : "text-[var(--wb-text-primary)] hover:bg-[var(--wb-bg-surface-hover)]"}`}
              >
                <span className="flex items-center gap-[0.5rem]">
                  {option.icon}
                  <span className="min-w-0 flex-1 truncate">
                    {option.label}
                  </span>
                  {isSelected && (
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 16 16"
                      className="h-4 w-4 flex-none fill-none stroke-current"
                    >
                      <path d="m3 8 3.25 3.25L13 4.5" strokeWidth="1.7" />
                    </svg>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      ), document.body)}
    </div>
  );
}
