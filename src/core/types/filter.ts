export interface FilterMenuOption {
  id: string;
  label: string;
  icon?: string;
  children?: FilterMenuOption[];
}
