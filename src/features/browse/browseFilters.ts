import type { FilterMenuOption } from "core/types/filter";

export const BROWSE_FILTER_OPTIONS: FilterMenuOption[] = [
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
