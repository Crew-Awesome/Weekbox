export type NavPageId = "DISCOVER" | "LIBRARY" | "COMMUNITY";

export type NavSubItemId =
  "BROWSE" | "HOME" | "MODS" | "ENGINES" | "DOWNLOADS" | "NEWS" | "EVENTS";

export type AppRouteId = NavSubItemId | "MOD_DETAILS";

export interface NavDropdownOption {
  id: NavSubItemId;
  label: string;
}

export interface NavPageSpec {
  id: NavPageId;
  label: string;
  items?: NavDropdownOption[];
}
