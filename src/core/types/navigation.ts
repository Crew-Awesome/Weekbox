export type NavPageId = "BROWSE" | "LIBRARY" | "COMMUNITY";

export type NavSubItemId = "MODS" | "ENGINES" | "NEWS" | "EVENTS";

export type AppRouteId = "BROWSE" | NavSubItemId;

export interface NavDropdownOption {
  id: NavSubItemId;
  label: string;
}

export interface NavPageSpec {
  id: NavPageId;
  label: string;
  items?: NavDropdownOption[];
}
