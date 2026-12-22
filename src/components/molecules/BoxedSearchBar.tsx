import { SearchBar } from "components/molecules/SearchBar";

interface BoxedSearchBarProps {
  value: string;
  placeholder?: string;
  className?: string;
  onChange: (value: string) => void;
}

export function BoxedSearchBar({
  value,
  placeholder = "Search...",
  className = "w-full md:w-1/2 max-w-[40rem]",
  onChange,
}: BoxedSearchBarProps) {
  return (
    <SearchBar
      value={value}
      placeholder={placeholder}
      className={className}
      heightClassName="h-[2.375rem]"
      paddingClassName="gap-[0.5rem] px-[0.625rem]"
      radiusClassName="rounded-[1px]"
      borderClassName="border-[3px] border-white"
      iconClassName="text-white"
      onChange={onChange}
    />
  );
}
