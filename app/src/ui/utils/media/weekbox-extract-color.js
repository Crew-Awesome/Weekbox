const colorCache = new Map();
const MAX_COLOR_CACHE_SIZE = 150;
const inFlightExtractions = new Map();
const extractionQueue = [];
const MAX_CONCURRENT = 2;
let activeExtractions = 0;

function enqueueTask(task) {
  const run = () => {
    activeExtractions += 1;
    void task().finally(() => {
      activeExtractions = Math.max(0, activeExtractions - 1);
      const next = extractionQueue.shift();
      if (next) setTimeout(next, 16);
    });
  };
  if (activeExtractions < MAX_CONCURRENT) run();
  else extractionQueue.push(run);
}

function setCacheEntry(key, value) {
  if (colorCache.has(key)) colorCache.delete(key);
  else if (colorCache.size >= MAX_COLOR_CACHE_SIZE) {
    const oldest = colorCache.keys().next().value;
    if (oldest) colorCache.delete(oldest);
  }
  colorCache.set(key, value);
}

function isRemoteHttpUrl(url) {
  if (!url || typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
    return false;
  }
  return !(
    trimmed.includes("localhost") ||
    trimmed.includes("127.0.0.1") ||
    trimmed.startsWith("/api/")
  );
}

function getCorsFriendlyUrl(url) {
  if (!url || typeof url !== "string") return "";
  const cleanUrl = url.trim().replace(/\\/g, "/");
  if (!isRemoteHttpUrl(cleanUrl)) return cleanUrl;
  if (cleanUrl.includes("wsrv.nl")) return cleanUrl;
  return `https://wsrv.nl/?url=${encodeURIComponent(cleanUrl)}&output=webp&w=64`;
}

export function getWeekboxFallbackHoverColor() {
  return "color-mix(in srgb, var(--md-sys-color-primary) 8%, var(--md-sys-color-surface-container-high))";
}

function getSurfaceBgSamples() {
  const samples = [
    [14, 20, 21],
    [255, 255, 255],
    [240, 240, 240],
  ];
  if (typeof document === "undefined") return samples;
  const styles = getComputedStyle(document.documentElement);
  const raw = styles.getPropertyValue("--md-sys-color-surface").trim();
  const match = raw.match(/\d+/g);
  if (match && match.length >= 3) {
    samples.unshift([Number(match[0]), Number(match[1]), Number(match[2])]);
  }
  return samples;
}

export function extractWeekboxColor(imageUrl, opacity = 0.15) {
  if (typeof document === "undefined" || !imageUrl) {
    return Promise.resolve(getWeekboxFallbackHoverColor());
  }

  const cacheKey = `${imageUrl}:${opacity}`;
  if (colorCache.has(cacheKey)) {
    return Promise.resolve(colorCache.get(cacheKey));
  }
  if (inFlightExtractions.has(cacheKey)) {
    return inFlightExtractions.get(cacheKey);
  }

  const promise = new Promise((resolve) => {
    enqueueTask(
      () =>
        new Promise((releaseSlot) => {
          if (colorCache.has(cacheKey)) {
            resolve(colorCache.get(cacheKey));
            releaseSlot();
            return;
          }

          let settled = false;
          const finish = (result) => {
            if (settled) return;
            settled = true;
            resolve(result);
            releaseSlot();
          };

          const img = new Image();
          img.crossOrigin = "anonymous";
          img.decoding = "async";

          const cleanup = () => {
            img.onload = null;
            img.onerror = null;
            img.src = "";
          };

          const timeoutId = window.setTimeout(() => {
            cleanup();
            finish(getWeekboxFallbackHoverColor());
          }, 5000);

          img.onload = () => {
            window.clearTimeout(timeoutId);
            const canvas = document.createElement("canvas");
            try {
              const ctx = canvas.getContext("2d", {
                willReadFrequently: true,
              });
              if (!ctx || img.width <= 0 || img.height <= 0) {
                finish(getWeekboxFallbackHoverColor());
                return;
              }
              const maxDim = 24;
              let width = img.width;
              let height = img.height;
              if (width > height && width > maxDim) {
                height = Math.max(1, Math.round((height * maxDim) / width));
                width = maxDim;
              } else if (height > maxDim) {
                width = Math.max(1, Math.round((width * maxDim) / height));
                height = maxDim;
              }
              canvas.width = width;
              canvas.height = height;
              ctx.drawImage(img, 0, 0, width, height);

              const { data } = ctx.getImageData(0, 0, width, height);
              const counts = new Map();
              for (let i = 0; i < data.length; i += 16) {
                if (data[i + 3] < 128) continue;
                const r = Math.min(255, Math.round(data[i] / 16) * 16);
                const g = Math.min(255, Math.round(data[i + 1] / 16) * 16);
                const b = Math.min(255, Math.round(data[i + 2] / 16) * 16);
                const key = `${r},${g},${b}`;
                const entry = counts.get(key) || { count: 0, rgb: [r, g, b] };
                entry.count += 1;
                counts.set(key, entry);
              }

              const bgs = getSurfaceBgSamples();
              const sorted = [...counts.values()].sort(
                (a, b) => b.count - a.count,
              );
              let best = sorted[0]?.rgb || [255, 255, 255];
              for (const candidate of sorted) {
                const distinct = bgs.every(
                  (bg) =>
                    Math.hypot(
                      candidate.rgb[0] - bg[0],
                      candidate.rgb[1] - bg[1],
                      candidate.rgb[2] - bg[2],
                    ) >= 50,
                );
                if (distinct) {
                  best = candidate.rgb;
                  break;
                }
              }

              const result = `color-mix(in srgb, rgb(${best[0]}, ${best[1]}, ${best[2]}) ${Math.round(opacity * 100)}%, var(--md-sys-color-surface-container-high))`;
              setCacheEntry(cacheKey, result);
              finish(result);
            } catch {
              finish(getWeekboxFallbackHoverColor());
            } finally {
              canvas.width = 0;
              canvas.height = 0;
              cleanup();
            }
          };

          img.onerror = () => {
            window.clearTimeout(timeoutId);
            cleanup();
            finish(getWeekboxFallbackHoverColor());
          };

          img.src = getCorsFriendlyUrl(imageUrl);
        }),
    );
  }).finally(() => {
    inFlightExtractions.delete(cacheKey);
  });

  inFlightExtractions.set(cacheKey, promise);
  return promise;
}
