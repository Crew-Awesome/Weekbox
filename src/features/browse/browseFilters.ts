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

export const EXECUTABLES_CATEGORY_ID = 3827;

export function buildBrowseFilterOptions(
  sort: GameBananaSort,
  excludeExecutables = false,
): FilterMenuOption[] {
  const selectedSortLabel =
    BROWSE_SORT_OPTIONS.find((option) => option.id === sort)?.label ?? "Ripe";
  const categories = excludeExecutables
    ? GAMEBANANA_BROWSE_CATEGORIES.filter(
        ({ id }) => id !== EXECUTABLES_CATEGORY_ID,
      )
    : GAMEBANANA_BROWSE_CATEGORIES;

  return [
    {
      id: "browse-category",
      label: "Category",
      children: [
        { id: "all", label: "All categories" },
        ...categories.map(({ id, title, icon }) => ({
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
