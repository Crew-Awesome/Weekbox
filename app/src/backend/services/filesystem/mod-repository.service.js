import { sameId } from "./identity.util.js";
import { getModFolderName } from "./path.util.js";

function normalizeTags(tags) {
  if (!Array.isArray(tags)) return [];
  return [
    ...new Set(
      tags
        .map((tag) =>
          String(tag || "")
            .trim()
            .replace(/^#+/, "")
            .replace(/\s+/g, " ")
            .toLocaleLowerCase(),
        )
        .filter((tag) => tag && tag.length <= 48),
    ),
  ].slice(0, 20);
}

function applyOptionalMetadata(mod, values, keys) {
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(values || {}, key)) {
      mod[key] = values[key] || null;
    }
  }
}

async function computeDirectorySize(rootPath, readDirectory) {
  if (!rootPath || typeof Neutralino === "undefined") return 0;
  let total = 0;
  const stack = [rootPath];
  while (stack.length) {
    const current = stack.pop();
    let entries;
    try {
      entries = await readDirectory(current);
    } catch {
      continue;
    }
    for (const entry of entries || []) {
      const name = entry?.entry;
      if (!name || name === "." || name === "..") continue;
      const fullPath = `${current}/${name}`;
      if (entry.type === "DIRECTORY") {
        stack.push(fullPath);
      } else if (entry.type === "FILE") {
        try {
          const stats = await Neutralino.filesystem.getStats(fullPath);
          total += Number(stats?.size) || 0;
        } catch {}
      }
    }
  }
  return total;
}

var _ModRepository = class _ModRepository {
  constructor({ api, getStoragePaths, readDirectory }) {
    this.api = api;
    this.getStoragePaths = getStoragePaths;
    this.readDirectory = readDirectory;
  }
  get filePath() {
    return this.getStoragePaths().installedModsFile;
  }
  async getAll() {
    if (!(await this.api.exists(this.filePath))) return [];
    try {
      const mods = JSON.parse(await this.api.read(this.filePath));
      return Array.isArray(mods) ? mods : [];
    } catch {
      return [];
    }
  }
  async getInstalled(modsPath) {
    let entries;
    try {
      entries = await this.readDirectory(modsPath);
    } catch (error) {
      throw new Error(
        `Could not inspect installed mods at ${modsPath}: ${error?.message || error}`,
        { cause: error },
      );
    }
    const mods = await this.getAll();
    let migrated = false;
    for (const mod of mods) {
      if (mod.kind === "dependency") {
        delete mod.kind;
        delete mod.consumers;
        migrated = true;
      }
      if (Array.isArray(mod.dependencies)) {
        delete mod.dependencies;
        migrated = true;
      }
    }
    const validFolders = new Set(
      entries
        .filter((entry) => entry.type === "DIRECTORY")
        .map((entry) => entry.entry),
    );
    const installedMods = mods.filter((mod) => {
      const folderName = getModFolderName(mod);
      return folderName && validFolders.has(folderName);
    });
    for (const mod of installedMods) {
      const folderName = getModFolderName(mod);
      const folderPath = `${modsPath}/${folderName}`;
      if (!(Number(mod.fileSize) > 0)) {
        const size = await computeDirectorySize(folderPath, this.readDirectory);
        if (size > 0) {
          mod.fileSize = size;
          migrated = true;
        }
      }
      if (!(Number(mod.installedAt) > 0)) {
        try {
          const stats = await Neutralino.filesystem.getStats(folderPath);
          const timestamp = Number(stats?.createdAt || stats?.modifiedAt) || 0;
          if (timestamp > 0) {
            mod.installedAt = timestamp;
            migrated = true;
          }
        } catch {}
      }
    }
    if (migrated) await this.saveAll(mods);
    return installedMods;
  }
  async saveAll(mods) {
    await this.api.writeAtomic(this.filePath, JSON.stringify(mods, null, 2));
  }
  async add(modId, modName, metadata = {}) {
    const mods = await this.getAll();
    if (mods.some((mod) => sameId(mod.id, modId))) return;
    const record = { name: modName, id: modId, hidden: false, ...metadata };
    if (!(Number(record.installedAt) > 0)) record.installedAt = Date.now();
    if (!(Number(record.fileSize) > 0)) {
      const modsDir = this.getStoragePaths?.()?.modsPath;
      const folderName = getModFolderName(record);
      if (modsDir && folderName) {
        const size = await computeDirectorySize(
          `${modsDir}/${folderName}`,
          this.readDirectory,
        );
        if (size > 0) record.fileSize = size;
      }
    }
    mods.push(record);
    await this.saveAll(mods);
  }
  async updateDescription(modId, description) {
    const mods = await this.getAll();
    const mod = mods.find((item) => sameId(item.id, modId));
    if (!mod) return null;
    mod.description = typeof description === "string" ? description.trim() : "";
    await this.saveAll(mods);
    return mod;
  }
  async mergeMetadata(modId, patch = {}) {
    if (!patch || typeof patch !== "object") return null;
    const mods = await this.getAll();
    const mod = mods.find((item) => sameId(item.id, modId));
    if (!mod) return null;
    let changed = false;
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined || value === null || value === "") continue;
      if (Array.isArray(value) && !value.length) continue;
      const current = mod[key];
      const missing =
        current === undefined ||
        current === null ||
        current === "" ||
        current === 0 ||
        (Array.isArray(current) && !current.length);
      if (missing) {
        mod[key] = value;
        changed = true;
      }
    }
    if (changed) await this.saveAll(mods);
    return mod;
  }
  async setHidden(modId, hidden) {
    const mods = await this.getAll();
    const mod = mods.find((item) => sameId(item.id, modId));
    if (!mod) return null;
    mod.hidden = Boolean(hidden);
    await this.saveAll(mods);
    return mod;
  }
  async setLastPlayed(modId, lastPlayedAt = Date.now()) {
    const mods = await this.getAll();
    const mod = mods.find((item) => sameId(item.id, modId));
    if (!mod) return null;
    mod.lastPlayedAt = Number(lastPlayedAt) || Date.now();
    await this.saveAll(mods);
    return mod;
  }
  async setEngineVersion(modId, engineVersion) {
    const mods = await this.getAll();
    const mod = mods.find((item) => sameId(item.id, modId));
    if (!mod) return null;
    mod.engineVersion = engineVersion || null;
    await this.saveAll(mods);
    return mod;
  }
  async setEngineCompatibility(modId, engineId, engineVersion) {
    const mods = await this.getAll();
    const mod = mods.find((item) => sameId(item.id, modId));
    if (!mod) return null;
    mod.engineId = engineId || null;
    mod.engineVersion = engineId ? engineVersion || null : null;
    await this.saveAll(mods);
    return mod;
  }
  async setTags(modId, tags) {
    const mods = await this.getAll();
    const mod = mods.find((item) => sameId(item.id, modId));
    if (!mod) return null;
    mod.tags = normalizeTags(tags);
    await this.saveAll(mods);
    return mod;
  }
  async setType(modId, type) {
    const mods = await this.getAll();
    const mod = mods.find((item) => sameId(item.id, modId));
    if (!mod) return null;
    if (!["mod", "dependency", "addon"].includes(type))
      throw new Error("Unknown mod type");
    if (type === "dependency") return this.moveToDependencies(modId);
    if (mod.kind === "dependency") {
      const consumers = mods.filter(
        (item) =>
          Array.isArray(item.dependencies) &&
          item.dependencies.some((dependencyId) => sameId(dependencyId, modId)),
      );
      if (consumers.length)
        throw new Error(
          `Remove ${consumers.map((item) => item.name).join(", ")} before changing ${mod.name}`,
        );
      delete mod.consumers;
    }
    if (type === "addon") mod.kind = "addon";
    else delete mod.kind;
    await this.saveAll(mods);
    return mod;
  }
  async moveToDependencies(modId) {
    const mods = await this.getAll();
    const mod = mods.find((item) => sameId(item.id, modId));
    if (!mod) return null;
    for (const dependencyId of mod.dependencies || []) {
      const dependency = mods.find((item) => sameId(item.id, dependencyId));
      if (!dependency) continue;
      dependency.consumers = (dependency.consumers || []).filter(
        (consumerId) => !sameId(consumerId, modId),
      );
    }
    mod.kind = "dependency";
    delete mod.dependencies;
    await this.saveAll(mods);
    return mod;
  }
  async moveToMods(modId) {
    const mods = await this.getAll();
    const mod = mods.find((item) => sameId(item.id, modId));
    if (!mod) return null;
    delete mod.kind;
    delete mod.consumers;
    await this.saveAll(mods);
    return mod;
  }
  async updateAppearance(modId, { name, coverPath, iconPath } = {}) {
    const mods = await this.getAll();
    const mod = mods.find((item) => sameId(item.id, modId));
    if (!mod) return null;
    if (typeof name === "string" && name.trim()) mod.name = name.trim();
    if (
      arguments[1] &&
      Object.prototype.hasOwnProperty.call(arguments[1], "folderName")
    ) {
      mod.folderName = arguments[1].folderName || null;
    }
    if (coverPath !== void 0) {
      mod.coverPath = coverPath || null;
      delete mod.coverFallback;
      delete mod.image;
      delete mod.imageBase64;
    }
    if (iconPath !== void 0) mod.iconPath = iconPath || null;
    applyOptionalMetadata(mod, arguments[1], [
      "gameBananaId",
      "gameBananaType",
      "providerSource",
      "providerId",
      "providerType",
      "providerUrl",
      "sourceUrl",
      "author",
    ]);
    await this.saveAll(mods);
    return mod;
  }
  async setExecutable(modId) {
    const mods = await this.getAll();
    const mod = mods.find((item) => sameId(item.id, modId));
    if (!mod) return null;
    mod.engineId = "executable";
    mod.engineVersion = null;
    mod.engineLocked = false;
    mod.kind = "mod";
    await this.saveAll(mods);
    return mod;
  }
  async addDependencyConsumer(dependencyId, consumerId) {
    const mods = await this.getAll();
    const dependency = mods.find((mod) => sameId(mod.id, dependencyId));
    if (!dependency) return null;
    const consumers = new Set(dependency.consumers || []);
    consumers.add(consumerId);
    dependency.consumers = [...consumers];
    await this.saveAll(mods);
    return dependency;
  }
  async removeDependencyConsumer(dependencyId, consumerId) {
    const mods = await this.getAll();
    const dependency = mods.find((mod) => sameId(mod.id, dependencyId));
    if (!dependency) return null;
    dependency.consumers = (dependency.consumers || []).filter(
      (id) => !sameId(id, consumerId),
    );
    await this.saveAll(mods);
    return dependency;
  }
  async remove(modId) {
    if (!(await this.api.exists(this.filePath))) return;
    const mods = await this.getAll();
    const remainingMods = mods.filter((mod) => !sameId(mod.id, modId));

    for (const mod of remainingMods) {
      if (Array.isArray(mod.dependencies)) {
        mod.dependencies = mod.dependencies.filter(
          (dependencyId) => !sameId(dependencyId, modId),
        );
        if (!mod.dependencies.length) delete mod.dependencies;
      }
      if (Array.isArray(mod.consumers)) {
        mod.consumers = mod.consumers.filter(
          (consumerId) => !sameId(consumerId, modId),
        );
        if (!mod.consumers.length) delete mod.consumers;
      }
    }
    if (remainingMods.length !== mods.length) await this.saveAll(remainingMods);
  }
  async has(modId) {
    return (await this.getAll()).some((mod) => sameId(mod.id, modId));
  }
};

var ModRepository = _ModRepository;

export { ModRepository };
