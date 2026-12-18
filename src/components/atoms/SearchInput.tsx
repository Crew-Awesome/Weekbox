interface SearchInputProps {
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
}

export function SearchInput({
  value,
  placeholder = "Search...",
  onChange,
}: SearchInputProps) {
  return (
    <input
      type="search"
      value={value}
      placeholder={placeholder}
      aria-label={placeholder}
      onChange={(event) => onChange(event.target.value)}
      className="w-full min-w-0 h-full bg-transparent border-0 p-0 translate-y-[0.125rem] text-[1rem] leading-none font-normal text-[var(--wb-text-topbar)] placeholder:text-[var(--wb-text-muted)] focus:outline-none"
    />
  );
}
