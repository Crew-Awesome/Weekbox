import type { NavPageSpec } from "core/types/navigation";

export const NAV_PAGES: NavPageSpec[] = [
  {
    id: "DISCOVER",
    label: "HOME",
    items: [
      { id: "DISCOVERY", label: "DISCOVERY" },
      { id: "BROWSE", label: "BROWSE" },
    ],
  },
  {
    id: "LIBRARY",
    label: "LIBRARY",
    items: [
      { id: "MODS", label: "MODS" },
      { id: "ENGINES", label: "ENGINES" },
      { id: "DOWNLOADS", label: "DOWNLOADS" },
    ],
  },
  {
    id: "COMMUNITY",
    label: "COMMUNITY",
    items: [
      { id: "NEWS", label: "NEWS" },
      { id: "EVENTS", label: "EVENTS" },
    ],
  },
];
