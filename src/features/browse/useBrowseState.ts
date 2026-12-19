import { useState } from "react";

export function useBrowseState() {
  const [query, setQuery] = useState("");
  const [selectedFilter, setSelectedFilter] = useState<string | null>(null);

  return {
    query,
    selectedFilter,
    setQuery,
    setSelectedFilter,
  };
}
