const FAVORITES_KEY = "weekbox_mod_favorites";

function readSet() {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    const parsed = JSON.parse(raw || "[]");
    return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch {
    return new Set();
  }
}

function writeSet(set) {
  try {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify([...set]));
  } catch {}
}

function candidateKeys(mod) {
  if (!mod) return [];
  if (typeof mod === "string" || typeof mod === "number") {
    const id = String(mod);
    return [`gamebanana:${id}`, id];
  }
  const source = mod.providerSource || mod.source || "gamebanana";
  const ids = [mod.originalId, mod.providerId, mod.id]
    .filter((v) => v !== undefined && v !== null && v !== "")
    .map(String);
  const keys = [];
  for (const id of ids) {
    keys.push(`${source}:${id}`, id);
  }
  return [...new Set(keys)];
}

function primaryKey(mod) {
  const keys = candidateKeys(mod);
  return keys[0] || "";
}

let favoritesSet = readSet();

export const modFavorites = {
  getAll() {
    return [...favoritesSet];
  },
  has(mod) {
    return candidateKeys(mod).some((key) => favoritesSet.has(key));
  },
  toggle(mod) {
    const keys = candidateKeys(mod);
    if (!keys.length) return false;
    const existed = keys.some((key) => favoritesSet.has(key));
    if (existed) {
      keys.forEach((key) => favoritesSet.delete(key));
    } else {
      favoritesSet.add(primaryKey(mod));
    }
    writeSet(favoritesSet);
    document.dispatchEvent(new CustomEvent("mod-favorites-changed"));
    return !existed;
  },
};
