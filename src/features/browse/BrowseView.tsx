import { useState } from "react";
import placeholderImg from "assets/img/placeholder.jpg";
import type { CarouselCardItem } from "core/types/carousel";
import type { FilterMenuOption } from "core/types/filter";
import { SearchBar } from "components/molecules/SearchBar";
import { FilterDropdown } from "components/organisms/FilterDropdown";
import { SquareCarousel } from "components/organisms/SquareCarousel";

const FILTER_OPTIONS: FilterMenuOption[] = [
  {
    id: "placeholder-1",
    label: "placeholder",
    children: [
      {
        id: "placeholder-1-1",
        label: "placeholder",
        children: [
          { id: "placeholder-1-1-1", label: "placeholder" },
          { id: "placeholder-1-1-2", label: "placeholder" },
        ],
      },
      {
        id: "placeholder-1-2",
        label: "placeholder",
        children: [
          { id: "placeholder-1-2-1", label: "placeholder" },
          { id: "placeholder-1-2-2", label: "placeholder" },
        ],
      },
    ],
  },
  {
    id: "placeholder-2",
    label: "placeholder",
    children: [
      {
        id: "placeholder-2-1",
        label: "placeholder",
        children: [
          { id: "placeholder-2-1-1", label: "placeholder" },
          { id: "placeholder-2-1-2", label: "placeholder" },
        ],
      },
      { id: "placeholder-2-2", label: "placeholder" },
    ],
  },
  {
    id: "placeholder-3",
    label: "placeholder",
  },
];

const CAROUSEL_ITEMS: CarouselCardItem[] = [
  { id: "item-1", title: "Title", author: "Anonymous", image: placeholderImg },
  { id: "item-2", title: "Title", author: "Anonymous", image: placeholderImg },
  { id: "item-3", title: "Title", author: "Anonymous", image: placeholderImg },
];

export function BrowseView() {
  const [query, setQuery] = useState("");
  const [selectedFilter, setSelectedFilter] = useState<string | null>(null);

  return (
    <section
      className="flex flex-col flex-1 gap-[1.25rem] w-full min-h-0 overflow-x-hidden overflow-y-auto p-[clamp(1rem,2.5vw,1.75rem)]"
      aria-label="Browse"
    >
      <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-[0.75rem] w-full">
        <SearchBar
          value={query}
          placeholder="Search mods, engines, weeks..."
          onChange={setQuery}
        />
        <FilterDropdown
          options={FILTER_OPTIONS}
          selectedId={selectedFilter}
          onSelect={(option) => setSelectedFilter(option.id)}
        />
      </div>

      <SquareCarousel items={CAROUSEL_ITEMS} />
    </section>
  );
}
