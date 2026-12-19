interface FilterButtonProps {
  open: boolean;
  onClick: () => void;
}

export function FilterButton({ open, onClick }: FilterButtonProps) {
  return (
    <button
      type="button"
      aria-haspopup="menu"
      aria-expanded={open}
      onClick={onClick}
      className={`inline-flex items-center gap-[0.625rem] h-[2.875rem] px-[1.125rem] max-sm:h-[2.5rem] max-sm:px-[0.75rem] border-0 cursor-pointer text-[1rem] max-sm:text-[0.875rem] leading-none font-normal tracking-[0.04em] whitespace-nowrap transition-colors duration-150 ${
        open
          ? "rounded-t-[0.375rem] rounded-b-none bg-[var(--wb-bg-surface)] text-[var(--wb-accent)]"
          : "rounded-[0.375rem] bg-[var(--wb-bg-surface)] text-[var(--wb-text-topbar)] hover:bg-[var(--wb-bg-surface-hover)]"
      }`}
    >
      <span className="inline-flex items-center leading-none translate-y-[0.125rem]">
        Filters
      </span>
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
