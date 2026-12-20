import { SearchBar } from "components/molecules/SearchBar";

interface BrowseMobileToolbarProps {
  query: string;
  onQueryChange: (query: string) => void;
}

export function BrowseMobileToolbar({
  query,
  onQueryChange,
}: BrowseMobileToolbarProps) {
  return (
    <>
      <SearchBar
        value={query}
        placeholder="Search..."
        className="flex-1 min-w-0"
        onChange={onQueryChange}
      />
    </>
  );
}
