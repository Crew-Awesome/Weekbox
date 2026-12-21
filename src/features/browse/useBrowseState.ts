import { useState } from "react";
import type { GameBananaSort } from "core/native/gamebanana/gamebananaService";

export function useBrowseState() {
  const [query, setQuery] = useState("");
  const [selectedFilter, setSelectedFilter] = useState<string | null>(null);
  const [sort, setSort] = useState<GameBananaSort>("ripe");

  return {
    query,
    selectedFilter,
    sort,
    setQuery,
    setSelectedFilter,
    setSort,
  };
}
