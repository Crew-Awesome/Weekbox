import { GAMEBANANA_BROWSE_CATEGORIES } from "core/constants/gamebananaCategories";
import type { GameBananaSort } from "core/native/gamebanana/gamebananaService";
import type { FilterMenuOption } from "core/types/filter";
import type { TFunction } from "i18next";

const BROWSE_SORT_OPTIONS: ReadonlyArray<{
  id: GameBananaSort;
  key: string | null;
}> = [
  { id: "ripe", key: null },
  { id: "new", key: "browse.filters.new" },
  { id: "updated", key: "browse.filters.updated" },
];

const CATEGORY_KEYS: Record<number, string> = {
  3827: "browse.filters.executables",
  29202: "browse.filters.baseGame",
  34764: "browse.filters.codename",
  43798: "browse.filters.pSlice",
  43850: "browse.filters.fpsPlus",
  28367: "browse.filters.psychOnline",
};

export const EXECUTABLES_CATEGORY_ID = 3827;

export function buildBrowseFilterOptions(
  sort: GameBananaSort,
  excludeExecutables = false,
  t: TFunction,
): FilterMenuOption[] {
  const sortOption = BROWSE_SORT_OPTIONS.find((option) => option.id === sort);
  const selectedSortLabel = sortOption?.key ? t(sortOption.key) : "Ripe";
  const categories = excludeExecutables
    ? GAMEBANANA_BROWSE_CATEGORIES.filter(
        ({ id }) => id !== EXECUTABLES_CATEGORY_ID,
      )
    : GAMEBANANA_BROWSE_CATEGORIES;

  return [
    {
      id: "browse-category",
      label: t("browse.filters.category"),
      children: [
        { id: "all", label: t("browse.filters.allCategories") },
        ...categories.map(({ id, title, icon }) => ({
          id: String(id),
          label: CATEGORY_KEYS[id] ? t(CATEGORY_KEYS[id]) : title,
          icon,
        })),
      ],
    },
    {
      id: "browse-sort",
      label: t("browse.filters.sort", { sort: selectedSortLabel }),
      children: BROWSE_SORT_OPTIONS.map((option) => ({
        id: `sort:${option.id}`,
        label: option.key ? t(option.key) : "Ripe",
      })),
    },
  ];
}
