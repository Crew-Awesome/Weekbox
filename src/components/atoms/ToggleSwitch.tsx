interface ToggleSwitchProps {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

export function ToggleSwitch({
  label,
  checked,
  disabled = false,
  onChange,
}: ToggleSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      disabled={disabled}
      className={`relative h-[1.375rem] w-[2.5rem] flex-none overflow-hidden rounded-full border-0 transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50 ${
        checked ? "bg-[var(--wb-accent)]" : "bg-[var(--wb-bg-control-hover)]"
      }`}
      onClick={() => onChange(!checked)}
    >
      <span
        className={`absolute left-[0.1875rem] top-[0.1875rem] h-[1rem] w-[1rem] rounded-full bg-[var(--wb-text-topbar)] transition-transform duration-200 ${
          checked ? "translate-x-[1.125rem]" : "translate-x-0"
        }`}
      />
    </button>
  );
}
