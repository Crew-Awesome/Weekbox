const BYTE_UNITS = ["Bytes", "KB", "MB", "GB", "TB"];
const TIME_UNITS = [
  [31536000, "y"],
  [2592000, "mo"],
  [86400, "d"],
  [3600, "h"],
  [60, "m"],
];

export function formatBytes(bytes, decimals = 2, fallback = "0 Bytes") {
  const value = Number(bytes);
  if (!value) return fallback;
  const precision = decimals < 0 ? 0 : decimals;
  const index = Math.floor(Math.log(value) / Math.log(1024));
  return `${parseFloat((value / 1024 ** index).toFixed(precision))} ${BYTE_UNITS[index]}`;
}

const LONG_TIME_UNITS = [
  [31536000, "year", "years"],
  [2592000, "month", "months"],
  [604800, "week", "weeks"],
  [86400, "day", "days"],
  [3600, "hour", "hours"],
  [60, "minute", "minutes"],
];

function normalizeEpochMs(value) {
  if (value === null || value === undefined || value === "") return 0;
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value <= 0) return 0;
    return value < 1e12 ? value * 1000 : value;
  }
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric > 0) {
    return numeric < 1e12 ? numeric * 1000 : numeric;
  }
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function formatTimeAgo(seconds, fallback = "N/A", inclusive = true) {
  if (!Number.isFinite(seconds)) return fallback;
  const elapsed = Math.max(0, Math.floor(seconds));
  const match = TIME_UNITS.find(([amount]) =>
    inclusive ? elapsed >= amount : elapsed / amount > 1,
  );
  return match ? `${Math.floor(elapsed / match[0])}${match[1]}` : `${elapsed}s`;
}

export function formatLongTimeAgo(timestamp, fallback = "") {
  const ms = normalizeEpochMs(timestamp);
  if (!ms) return fallback;
  const elapsed = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (elapsed < 60) return "just now";
  const match = LONG_TIME_UNITS.find(([amount]) => elapsed >= amount);
  if (!match) return "just now";
  const count = Math.floor(elapsed / match[0]);
  return `${count} ${count === 1 ? match[1] : match[2]} ago`;
}

export function formatExactDate(timestamp, locale) {
  const ms = normalizeEpochMs(timestamp);
  if (!ms) return "";
  try {
    return new Intl.DateTimeFormat(locale || undefined, {
      year: "numeric",
      month: "long",
      day: "numeric",
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleDateString();
  }
}
