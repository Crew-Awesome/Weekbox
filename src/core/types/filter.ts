export interface FilterMenuOption {
  id: string;
  label: string;
  children?: FilterMenuOption[];
}
