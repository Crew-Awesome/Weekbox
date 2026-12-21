export const SETTINGS_PANEL_CLASS =
  "rounded-[0.5rem] bg-[var(--wb-bg-control)] p-[0.75rem]";

export const SETTINGS_ACTION_CLASS =
  "rounded-[0.375rem] bg-[var(--wb-bg-control-hover)] px-[0.75rem] py-[0.5rem] text-[0.8125rem] text-[var(--wb-text-primary)] hover:text-[var(--wb-accent)] disabled:opacity-50";

export const cleanPath = (path: string) =>
  path.replace(/^\\\\\?\\UNC\\/i, "\\\\").replace(/^\\\\\?\\/, "");

export const formatBytes = (bytes: number) => {
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(
    Math.floor(Math.log(Math.max(1, bytes)) / Math.log(1024)),
    4,
  );
  return `${(bytes / 1024 ** index).toFixed(index ? 1 : 0)} ${units[index]}`;
};
