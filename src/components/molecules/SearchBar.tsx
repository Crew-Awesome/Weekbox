import { SearchInput } from "components/atoms/SearchInput";

interface SearchBarProps {
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
}

export function SearchBar({
  value,
  placeholder = "Search...",
  onChange,
}: SearchBarProps) {
  return (
    <div className="flex items-center gap-[0.75rem] w-full md:w-1/2 h-[2.875rem] px-[1.125rem] rounded-[0.375rem] border-0 bg-[var(--wb-bg-surface)] transition-colors duration-150">
      <svg
        className="block flex-none w-[1.25rem] h-[1.25rem] text-[var(--wb-text-muted)] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.8px]"
        viewBox="0 0 16 16"
        aria-hidden="true"
      >
        <circle cx="7" cy="7" r="4.75" />
        <path d="m10.5 10.5 3 3" />
      </svg>
      <SearchInput value={value} placeholder={placeholder} onChange={onChange} />
    </div>
  );
}
