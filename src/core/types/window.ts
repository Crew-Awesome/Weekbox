export type WindowAction = "minimize" | "maximize" | "close";

export interface WindowControlSpec {
  action: WindowAction;
  label: string;
  isMaximized?: boolean;
}
