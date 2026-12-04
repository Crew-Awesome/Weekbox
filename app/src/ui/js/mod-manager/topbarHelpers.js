import { formatBytes } from "../../../backend/utils/peo/formatters.js";
import { getEngineLabel, t } from "../i18n/index.js";
import { getModCover } from "./modImageLoader.js";

const SORT_ITEMS = [
  {
    id: "added-desc",
    labelKey: "modManager.lastAdded",
    fallback: "Recently added",
    icon: "schedule",
  },
  {
    id: "added-asc",
    labelKey: "modManager.firstAdded",
    fallback: "First added",
    icon: "history",
  },
  {
    id: "name-asc",
    labelKey: "modManager.nameAsc",
    fallback: "Name (A–Z)",
    icon: "sort_by_alpha",
  },
  {
    id: "name-desc",
    labelKey: "modManager.nameDesc",
    fallback: "Name (Z–A)",
    icon: "sort_by_alpha",
  },
  {
    id: "size-desc",
    labelKey: "modManager.sizeDesc",
    fallback: "Largest size",
    icon: "folder_zip",
  },
  {
    id: "engine-asc",
    labelKey: "modManager.engineAsc",
    fallback: "Engine (A–Z)",
    icon: "memory",
  },
];

const FALLBACK_ENGINE_ICONS = {
  vslice: "assets/icons/vslice.png",
  psych: "assets/icons/psych.png",
  codename: "assets/icons/codename.png",
  pslice: "assets/icons/pslice.png",
  fpsplus: "assets/icons/fpsplus.png",
  psychonline: "assets/icons/psychonline.png",
  kade: "assets/icons/kade.png",
};

function labelWithFallback(key, fallback) {
  const translated = t(key);
  return translated && translated !== key ? translated : fallback;
}

function createIconNode(iconName, imgSrc) {
  if (imgSrc) {
    const img = document.createElement("img");
    img.slot = "icon";
    img.className = "home-m3e-provider-img";
    img.src = imgSrc;
    img.alt = "";
    return img;
  }
  const icon = document.createElement("span");
  icon.slot = "icon";
  icon.className = "material-symbols-rounded home-m3e-menu-icon";
  icon.textContent = iconName;
  return icon;
}

function createMenuOption(tagName, { label, icon, img, checked, datasetKey, datasetValue }) {
  const item = document.createElement(tagName);
  item.dataset[datasetKey] = datasetValue;
  item.toggleAttribute("checked", Boolean(checked));
  item.checked = Boolean(checked);
  const text = document.createElement("span");
  text.className = "home-m3e-menu-label";
  text.textContent = label;
  item.append(createIconNode(icon, img), text);
  return item;
}

function renderSortList(sortMode) {
  const list = document.getElementById("mm-sort-list");
  if (!list) return;
  list.replaceChildren(
    ...SORT_ITEMS.map((item) =>
      createMenuOption("m3e-menu-item-radio", {
        label: labelWithFallback(item.labelKey, item.fallback),
        icon: item.icon,
        checked: sortMode === item.id,
        datasetKey: "sortValue",
        datasetValue: item.id,
      }),
    ),
  );
}

function renderKindList(mods, standaloneMods, includedFilters) {
  const list = document.getElementById("mm-kind-list");
  if (!list) return;
  const standaloneIds = new Set(standaloneMods.map((s) => String(s.id)));
  const activeSet = new Set(includedFilters);

  const candidates = [
    {
      id: "favorites",
      label: labelWithFallback("modManager.favorites", "Favorites"),
      icon: "favorite",
      present: true,
    },
    {
      id: "bookmarks",
      label: labelWithFallback("home.bookmarks", "Bookmarks"),
      icon: "bookmark",
      present: true,
    },
    {
      id: "kind:mod",
      label: labelWithFallback("common.mods", "Mods"),
      icon: "extension",
      present: mods.some(
        (m) =>
          !["dependency", "addon"].includes(m.kind) &&
          !standaloneIds.has(String(m.id)),
      ),
    },
    {
      id: "executable",
      label: labelWithFallback("home.executables", "Executables"),
      img: "assets/icons/exe.png",
      icon: "terminal",
      present: standaloneMods.length > 0,
    },
    {
      id: "kind:dependency",
      label: labelWithFallback("modManager.dependencies", "Dependencies"),
      icon: "deployed_code",
      present: mods.some((m) => m.kind === "dependency"),
    },
    {
      id: "kind:addon",
      label: labelWithFallback("modManager.addons", "Add-ons"),
      icon: "layers",
      present: mods.some((m) => m.kind === "addon"),
    },
    {
      id: "unassigned",
      label: labelWithFallback("import.unassigned", "Unassigned"),
      icon: "warning",
      present: mods.some((m) => !m.engineId && !standaloneIds.has(String(m.id))),
    },
  ];

  const visible = candidates.filter((item) => item.present || activeSet.has(item.id));
  list.replaceChildren(
    ...visible.map((item) =>
      createMenuOption("m3e-menu-item-checkbox", {
        label: item.label,
        icon: item.icon,
        img: item.img,
        checked: activeSet.has(item.id),
        datasetKey: "filterValue",
        datasetValue: item.id,
      }),
    ),
  );
}

function renderEngineList(mods, installedEngines, includedFilters) {
  const list = document.getElementById("mm-engine-list");
  const triggerItem = document.getElementById("mm-engine-menu-item");
  if (!list) return;

  const activeSet = new Set(includedFilters);
  const iconMap = new Map(Object.entries(FALLBACK_ENGINE_ICONS));
  for (const engine of installedEngines || []) {
    if (engine?.id && engine?.icon) iconMap.set(engine.id, engine.icon);
  }

  const engineIds = new Set();
  for (const mod of mods) {
    if (mod.engineId && mod.engineId !== "executable") engineIds.add(mod.engineId);
  }
  for (const value of includedFilters) {
    if (value.startsWith("engine:")) engineIds.add(value.slice("engine:".length));
  }

  const sortedIds = [...engineIds].sort((a, b) =>
    getEngineLabel(a).localeCompare(getEngineLabel(b)),
  );
  if (triggerItem) triggerItem.disabled = sortedIds.length === 0;

  list.replaceChildren(
    ...sortedIds.map((engineId) => {
      const value = `engine:${engineId}`;
      return createMenuOption("m3e-menu-item-checkbox", {
        label: getEngineLabel(engineId),
        icon: "layers",
        img: iconMap.get(engineId) || "",
        checked: activeSet.has(value),
        datasetKey: "filterValue",
        datasetValue: value,
      });
    }),
  );
}

export function renderCriteriaMenus({
  mods = [],
  standaloneMods = [],
  installedEngines = [],
  typeFilters = { include: [], exclude: [] },
  sortMode = "added-desc",
}) {
  const included = typeFilters?.include || [];
  renderSortList(sortMode);
  renderKindList(mods, standaloneMods, included);
  renderEngineList(mods, installedEngines, included);
}

function setElementHidden(id, hidden) {
  const el = document.getElementById(id);
  if (el) el.hidden = hidden;
}

function updateInfoTooltip(mods) {
  const tooltip = document.getElementById("mod-manager-info-tooltip");
  if (!tooltip) return;
  const totalSize = mods.reduce((sum, m) => sum + (Number(m.fileSize) || 0), 0);
  const sizeSuffix = totalSize > 0 ? ` · ${formatBytes(totalSize)}` : "";
  const modsLabel = labelWithFallback("common.mods", "mods").toLowerCase();
  tooltip.textContent = `${mods.length} ${modsLabel}${sizeSuffix}`;
}

export function syncTopbarState({
  mods = [],
  filteredCount = 0,
  typeFilters = { include: [], exclude: [] },
  sortMode = "added-desc",
  searchQuery = "",
}) {
  const incLen = typeFilters?.include?.length || 0;
  const excLen = typeFilters?.exclude?.length || 0;
  const hasFilters = incLen + excLen > 0;
  const hasCriteria = hasFilters || (sortMode && sortMode !== "added-desc");

  const filterBtn = document.getElementById("mod-manager-filter-btn");
  filterBtn?.setAttribute("variant", hasCriteria ? "tonal" : "outlined");

  setElementHidden("mm-filter-active-dot", !hasCriteria);
  setElementHidden("mm-criteria-divider", !hasCriteria);
  setElementHidden("mm-clear-filters-item", !hasCriteria);

  const showBanner = Boolean(hasFilters || searchQuery.trim());
  setElementHidden("mm-filtered-banner", !showBanner);
  const summary = document.getElementById("mm-filtered-summary");
  if (summary && showBanner) {
    summary.textContent = `${filteredCount} / ${mods.length}`;
  }

  updateInfoTooltip(mods);
}

function getTagSuggestions(mods, query, limit = 5) {
  const tagCounts = new Map();
  for (const mod of mods) {
    for (const tag of Array.isArray(mod.tags) ? mod.tags : []) {
      const normalized = String(tag || "").trim().replace(/^#+/, "").toLocaleLowerCase();
      if (normalized) tagCounts.set(normalized, (tagCounts.get(normalized) || 0) + 1);
    }
  }
  const normalizedQuery = query.replace(/^#+/, "");
  return [...tagCounts.entries()]
    .filter(([tag]) => !normalizedQuery || tag.includes(normalizedQuery))
    .sort(([aTag, aCount], [bTag, bCount]) => bCount - aCount || aTag.localeCompare(bTag))
    .slice(0, limit)
    .map(([tag]) => tag);
}

function createSearchModRow(mod, standaloneIds, generation, getGeneration) {
  const row = document.createElement("div");
  row.className = "mm-search-item";
  row.setAttribute("role", "option");
  row.tabIndex = 0;
  row.dataset.modId = String(mod.id);

  const thumb = document.createElement("img");
  thumb.className = "mm-search-item-thumb";
  thumb.alt = "";
  thumb.loading = "lazy";
  if (mod.thumbnail) thumb.src = mod.thumbnail;
  void getModCover(mod, false)
    .then((src) => {
      if (getGeneration() === generation && src) thumb.src = src;
    })
    .catch(() => {});

  const copy = document.createElement("div");
  copy.className = "mm-search-item-copy";

  const title = document.createElement("div");
  title.className = "mm-search-item-title";
  title.textContent = mod.name || "";

  const isExecutable = standaloneIds.has(String(mod.id));
  const engineText = isExecutable
    ? labelWithFallback("home.executables", "Executable")
    : mod.engineId
      ? getEngineLabel(mod.engineId)
      : labelWithFallback("import.unassigned", "Unassigned");
  const sizeText = mod.fileSize > 0 ? formatBytes(mod.fileSize) : "";
  const metaParts = [mod.author || "Local", engineText, sizeText].filter(Boolean);

  const meta = document.createElement("div");
  meta.className = "mm-search-item-meta";
  meta.textContent = metaParts.join(" · ");

  copy.append(title, meta);
  row.append(thumb, copy);

  if (!mod.hidden && (isExecutable || mod.engineId)) {
    const playBtn = document.createElement("button");
    playBtn.type = "button";
    playBtn.className = "mm-search-item-play";
    playBtn.dataset.playModId = String(mod.id);
    playBtn.setAttribute("aria-label", `${labelWithFallback("modManager.launchMod", "Launch")} ${mod.name || ""}`);
    playBtn.innerHTML =
      '<span class="material-symbols-rounded" aria-hidden="true">play_arrow</span>';
    row.append(playBtn);
  }

  return row;
}

export function renderSearchDropdown({
  container,
  mods = [],
  standaloneMods = [],
  query = "",
  generation = 0,
  getGeneration,
}) {
  if (!container) return;
  container.hidden = false;
  const q = String(query || "").trim().toLocaleLowerCase();
  const standaloneIds = new Set(standaloneMods.map((s) => String(s.id)));

  if (q.startsWith("#")) {
    const tags = getTagSuggestions(mods, q, 8);
    if (!tags.length) {
      const empty = document.createElement("div");
      empty.className = "mm-search-item-meta";
      empty.style.padding = "10px 12px";
      empty.textContent = labelWithFallback("modManager.noModsFound", "No matching tags");
      container.replaceChildren(empty);
      return;
    }
    container.replaceChildren(
      ...tags.map((tag) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.dataset.tag = `#${tag}`;
        btn.setAttribute("role", "option");
        const icon = document.createElement("span");
        icon.className = "material-symbols-rounded";
        icon.setAttribute("aria-hidden", "true");
        icon.textContent = "tag";
        const span = document.createElement("span");
        span.textContent = `#${tag}`;
        btn.append(icon, span);
        return btn;
      }),
    );
    return;
  }

  const matched = q
    ? mods.filter((mod) => {
        const hay = [
          mod.name,
          mod.author,
          mod.engineId ? getEngineLabel(mod.engineId) : "",
          ...(Array.isArray(mod.tags) ? mod.tags.map((tag) => `#${tag}`) : []),
        ]
          .filter(Boolean)
          .join(" ")
          .toLocaleLowerCase();
        return hay.includes(q);
      })
    : mods;

  const slice = matched.slice(0, 8);
  if (!slice.length) {
    const empty = document.createElement("div");
    empty.className = "mm-search-item-meta";
    empty.style.padding = "10px 12px";
    empty.textContent = labelWithFallback("modManager.noModsFound", "No mods found");
    container.replaceChildren(empty);
    return;
  }

  container.replaceChildren(
    ...slice.map((mod) =>
      createSearchModRow(mod, standaloneIds, generation, getGeneration),
    ),
  );
}
