import { GAMEBANANA_BROWSE_CATEGORIES } from "core/constants/gamebananaCategories";
import type { GameBananaSort } from "core/native/gamebanana/gamebananaService";
import type { FilterMenuOption } from "core/types/filter";

export const BROWSE_SORT_OPTIONS: ReadonlyArray<{
  id: GameBananaSort;
  label: string;
}> = [
  { id: "ripe", label: "Ripe" },
  { id: "new", label: "New" },
  { id: "updated", label: "Updated" },
];

export function buildBrowseFilterOptions(
  sort: GameBananaSort,
): FilterMenuOption[] {
  const selectedSortLabel =
    BROWSE_SORT_OPTIONS.find((option) => option.id === sort)?.label ?? "Ripe";

  return [
    {
      id: "browse-category",
      label: "Category",
      children: [
        { id: "all", label: "All categories" },
        ...GAMEBANANA_BROWSE_CATEGORIES.map(({ id, title, icon }) => ({
          id: String(id),
          label: title,
          icon,
        })),
      ],
    },
    {
      id: "browse-sort",
      label: `Sort: ${selectedSortLabel}`,
      children: BROWSE_SORT_OPTIONS.map((option) => ({
        id: `sort:${option.id}`,
        label: option.label,
      })),
    },
  ];
}
