interface FilterButtonProps {
  open: boolean;
  label?: string;
  iconOnly?: boolean;
  variant?: "default" | "bordered";
  onClick: () => void;
}

export function FilterButton({
  open,
  label = "Filters",
  iconOnly = false,
  variant = "default",
  onClick,
}: FilterButtonProps) {
  if (variant === "bordered") {
    return (
      <button
        type="button"
        aria-label={iconOnly ? label : undefined}
        title={iconOnly ? label : undefined}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={onClick}
        className={`inline-flex items-center justify-center gap-[0.625rem] h-[2.5rem] px-[0.875rem] rounded-[1px] border-[3px] border-white cursor-pointer text-[1rem] leading-none font-normal tracking-[0.04em] whitespace-nowrap transition-colors duration-150 ${
          open
            ? "bg-[var(--wb-bg-surface-hover)] text-[var(--wb-accent)]"
            : "bg-[var(--wb-border-card)] text-white hover:bg-[var(--wb-bg-surface-hover)]"
        }`}
      >
        <svg
          className="block flex-none w-[1.25rem] h-[1.25rem] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:2px]"
          viewBox="0 0 16 16"
          aria-hidden="true"
        >
          <path d="M2 4h12M4.5 8h7M7 12h2" />
        </svg>
        {!iconOnly && (
          <span className="inline-flex items-center leading-none translate-y-[0.125rem]">
            {label}
          </span>
        )}
        <svg
          className={`block flex-none w-[0.9375rem] h-[0.9375rem] fill-none stroke-current [stroke-linejoin:round] [stroke-width:1.8px] transition-transform duration-150 ${open ? "rotate-180" : ""}`}
          viewBox="0 0 16 16"
          aria-hidden="true"
        >
          <path d="M2.5 5 8 11.5 13.5 5Z" />
        </svg>
      </button>
    );
  }

  return (
    <button
      type="button"
      aria-label={iconOnly ? label : undefined}
      title={iconOnly ? label : undefined}
      aria-haspopup="menu"
      aria-expanded={open}
      onClick={onClick}
      className={`inline-flex items-center justify-center border-0 cursor-pointer text-[1rem] leading-none font-normal tracking-[0.04em] whitespace-nowrap transition-colors duration-150 ${
        iconOnly
          ? "h-[2.5rem] w-[2.5rem] p-0 shrink-0 rounded-[0.375rem]"
          : "gap-[0.625rem] h-[2.875rem] px-[1.125rem]"
      } ${
        open
          ? `${iconOnly ? "rounded-t-[0.375rem] rounded-b-none" : "rounded-t-[0.375rem] rounded-b-none"} bg-[var(--wb-bg-surface)] text-[var(--wb-accent)]`
          : "rounded-[0.375rem] bg-[var(--wb-bg-surface)] text-[var(--wb-text-topbar)] hover:bg-[var(--wb-bg-surface-hover)]"
      }`}
    >
      {!iconOnly && (
        <span className="inline-flex items-center leading-none uppercase translate-y-[0.125rem]">
          {label}
        </span>
      )}
      <svg
        className="block flex-none w-[1.25rem] h-[1.25rem] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.8px]"
        viewBox="0 0 16 16"
        aria-hidden="true"
      >
        <path d="M2 4h12M4.5 8h7M7 12h2" />
      </svg>
    </button>
  );
}
