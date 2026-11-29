import { gridState } from "./gridState.js";
import { gridRender } from "./gridRender.js";
import { t } from "../../i18n/index.js";
import { BACKSTAGE_ENGINES } from "../../../../backend/providers/backstage/backstage.provider.js";
import { backstageFilters } from "./backstageFilters.js";
import { gameJoltFilters } from "./gamejoltFilters.js";
import { GAMEJOLT_SECTIONS } from "../../../../backend/providers/gamejolt/gamejolt.provider.js";

const GB_SORTS = [
  { id: "ripe", labelKey: "home.ripe", fallback: "Ripe", icon: "favorite" },
  {
    id: "popular",
    labelKey: "home.discovery",
    fallback: "Discovery",
    icon: "trending_up",
  },
  { id: "new", labelKey: "home.newest", fallback: "New", icon: "new_releases" },
  {
    id: "updated",
    labelKey: "home.updated",
    fallback: "Updated",
    icon: "update",
  },
];

const GB_ENGINES = [
  { id: "", labelKey: "home.allEngines", fallback: "All engines", icon: "apps" },
  {
    id: "29202",
    labelKey: "home.baseGame",
    fallback: "Base Game",
    img: "assets/icons/vslice.png",
  },
  {
    id: "28367",
    labelKey: "home.psychEngine",
    fallback: "Psych Engine",
    img: "assets/icons/psych.png",
  },
  {
    id: "34764",
    labelKey: "home.codenameEngine",
    fallback: "Codename Engine",
    img: "assets/icons/codename.png",
  },
  {
    id: "3827",
    labelKey: "home.executables",
    fallback: "Executables",
    img: "assets/icons/exe.png",
  },
  {
    id: "43798",
    labelKey: "home.pSlice",
    fallback: "P-Slice",
    img: "assets/icons/pslice.png",
  },
  {
    id: "43850",
    labelKey: "home.fpsPlus",
    fallback: "FPS Plus",
    img: "assets/icons/fpsplus.png",
  },
  {
    id: "43788",
    labelKey: "home.psychOnline",
    fallback: "Psych Online",
    img: "assets/icons/psychonline.png",
  },
  {
    id: "43773",
    labelKey: "home.otherMisc",
    fallback: "Other/Misc",
    icon: "more_horiz",
  },
];

const BACKSTAGE_SORTS = [
  { id: "activity", fallback: "Recently Active", icon: "bolt" },
  { id: "downloads", fallback: "Most Downloaded", icon: "download" },
  { id: "likes", fallback: "Most Liked", icon: "favorite" },
  { id: "views", fallback: "Most Viewed", icon: "visibility" },
  { id: "added", fallback: "Recently Added", icon: "new_releases" },
  { id: "stars", fallback: "Most Starred", icon: "star" },
];

const PEO_SORTS = [
  { id: "newest", fallback: "Newest Submitted", icon: "new_releases" },
  { id: "oldest", fallback: "Oldest Submitted", icon: "history" },
  { id: "az", fallback: "A–Z", icon: "sort_by_alpha" },
  { id: "za", fallback: "Z–A", icon: "sort_by_alpha" },
  { id: "liked", fallback: "Most Liked", icon: "favorite" },
  { id: "leastLiked", fallback: "Least Liked", icon: "heart_broken" },
  { id: "downloaded", fallback: "Most Downloaded", icon: "download" },
  { id: "leastDownloaded", fallback: "Least Downloaded", icon: "download" },
];

const BACKSTAGE_ENGINE_ICONS = {
  "base-game": "assets/icons/vslice.png",
  "codename-engine": "assets/icons/codename.png",
  "psych-engine": "assets/icons/psych.png",
  "kade-engine": "assets/icons/kade.png",
  "fps-plus": "assets/icons/fpsplus.png",
};

const DEFAULT_SORT_BY_SERVICE = {
  gamebanana: "popular",
  psychonline: "newest",
  backstage: "activity",
  gamejolt: "hot",
};

function createMenuIcon(iconName, imgSrc) {
  if (imgSrc) {
    const img = document.createElement("img");
    img.slot = "icon";
    img.className = "home-m3e-provider-img";
    img.src = imgSrc;
    img.alt = "";
    return img;
  }
  const span = document.createElement("span");
  span.slot = "icon";
  span.className = "material-symbols-outlined home-m3e-menu-icon";
  span.textContent = iconName || "tune";
  return span;
}

function createRadioItem({ label, icon, img, checked, datasetKey, datasetValue }) {
  const item = document.createElement("m3e-menu-item-radio");
  item.dataset[datasetKey] = datasetValue;
  item.toggleAttribute("checked", checked);
  item.checked = checked;
  const textSpan = document.createElement("span");
  textSpan.className = "home-m3e-menu-label";
  textSpan.textContent = label;
  item.append(createMenuIcon(icon, img), textSpan);
  return item;
}

export const filterManager = {
  abortController: null,
  localeChangeHandler: null,
  activeService: null,

  setup() {
    this.remove();
    this.abortController = new AbortController();
    const { signal } = this.abortController;

    const sortList = document.getElementById("home-filter-sort-list");
    const engineList = document.getElementById("home-filter-engine-list");

    sortList?.addEventListener(
      "click",
      (event) => {
        const option = event.target.closest("[data-filter]");
        if (option) this.selectSortFilter(option.dataset.filter);
      },
      { signal },
    );

    engineList?.addEventListener(
      "click",
      (event) => {
        const option = event.target.closest("[data-engine-value]");
        if (option) this.selectEngine(option.dataset.engineValue);
      },
      { signal },
    );

    this.localeChangeHandler = () => {
      this.renderSortOptions();
      this.renderEngineOptions();
      this.syncFilterIndicator();
    };
    document.addEventListener("locale-changed", this.localeChangeHandler);

    this.setService(gridState.isBookmarksMode ? "gamebanana" : gridState.service);
    backstageFilters.setup();
    gameJoltFilters.setup();
  },

  setService(service) {
    if (this.activeService !== service) {
      if (this.activeService) {
        gridState.serviceSorts[this.activeService] = gridState.currentFilter;
      }
      this.activeService = service;
      gridState.currentFilter =
        gridState.serviceSorts[service] ||
        DEFAULT_SORT_BY_SERVICE[service] ||
        "popular";
    }

    const sortTrigger = document.getElementById("home-filter-sort-trigger-item");
    const engineTrigger = document.getElementById(
      "home-filter-engine-trigger-item",
    );
    const backstageBtn = document.getElementById("backstage-filters-button");
    const gamejoltBtn = document.getElementById("gamejolt-filters-button");

    const isBookmarks = gridState.isBookmarksMode;
    if (sortTrigger) sortTrigger.hidden = isBookmarks;
    if (engineTrigger) {
      engineTrigger.hidden =
        !isBookmarks && (service === "psychonline" || service === "gamejolt");
    }
    if (backstageBtn) {
      backstageBtn.hidden = isBookmarks || service !== "backstage";
    }
    if (gamejoltBtn) {
      gamejoltBtn.hidden = isBookmarks || service !== "gamejolt";
    }

    this.renderSortOptions();
    this.renderEngineOptions();
    this.syncFilterIndicator();
    backstageFilters.syncIndicator();
    gameJoltFilters.syncIndicator();
  },

  renderSortOptions() {
    const sortList = document.getElementById("home-filter-sort-list");
    if (!sortList) return;
    const service = this.activeService || "gamebanana";
    let items;
    if (service === "psychonline") {
      items = PEO_SORTS;
    } else if (service === "backstage") {
      items = BACKSTAGE_SORTS;
    } else if (service === "gamejolt") {
      items = GAMEJOLT_SECTIONS.map(([id, label]) => ({
        id,
        fallback: label,
        icon: id === "featured" ? "star" : id === "best" ? "trending_up" : id === "new" ? "new_releases" : "local_fire_department",
      }));
    } else {
      items = GB_SORTS;
    }

    sortList.replaceChildren(
      ...items.map((item) =>
        createRadioItem({
          label: item.labelKey ? t(item.labelKey) : item.fallback,
          icon: item.icon,
          checked: gridState.currentFilter === item.id,
          datasetKey: "filter",
          datasetValue: item.id,
        }),
      ),
    );
  },

  renderEngineOptions() {
    const engineList = document.getElementById("home-filter-engine-list");
    if (!engineList) return;
    const service = gridState.isBookmarksMode
      ? "gamebanana"
      : this.activeService || "gamebanana";

    if (service === "backstage") {
      const items = [
        { id: "", label: t("home.allEngines"), icon: "apps" },
        ...BACKSTAGE_ENGINES.map(([id, label]) => ({
          id,
          label,
          img: BACKSTAGE_ENGINE_ICONS[id] || "",
          icon: "layers",
        })),
      ];
      engineList.replaceChildren(
        ...items.map((item) =>
          createRadioItem({
            label: item.label,
            icon: item.icon,
            img: item.img,
            checked: (gridState.backstageEngine || "") === item.id,
            datasetKey: "engineValue",
            datasetValue: item.id,
          }),
        ),
      );
      return;
    }

    const currentCat =
      gridState.currentCategoryId === null ||
      gridState.currentCategoryId === undefined
        ? ""
        : String(gridState.currentCategoryId);
    engineList.replaceChildren(
      ...GB_ENGINES.map((item) =>
        createRadioItem({
          label: item.labelKey ? t(item.labelKey) : item.fallback,
          icon: item.icon,
          img: item.img,
          checked: currentCat === item.id,
          datasetKey: "engineValue",
          datasetValue: item.id,
        }),
      ),
    );
  },

  selectSortFilter(filter) {
    if (gridState.isBookmarksMode || !filter || filter === gridState.currentFilter) {
      document.getElementById("home-filter-menu")?.hideAll?.();
      return;
    }
    gridState.currentFilter = filter;
    this.syncSortFilter();
    this.syncFilterIndicator();
    document.getElementById("home-filter-menu")?.hideAll?.();
    gridRender.renderGrid(true);
  },

  selectEngine(value) {
    const service = gridState.isBookmarksMode
      ? "gamebanana"
      : gridState.service;
    if (service === "backstage") {
      const nextEngine = value || "";
      if (nextEngine === gridState.backstageEngine) {
        document.getElementById("home-filter-menu")?.hideAll?.();
        return;
      }
      gridState.backstageEngine = nextEngine;
    } else {
      const categoryId = value ? Number(value) : null;
      if (categoryId === gridState.currentCategoryId) {
        document.getElementById("home-filter-menu")?.hideAll?.();
        return;
      }
      gridState.currentCategoryId = categoryId;
    }
    this.syncCategoryFilter();
    this.syncFilterIndicator();
    document.getElementById("home-filter-menu")?.hideAll?.();
    if (gridState.isBookmarksMode) {
      document.dispatchEvent(new CustomEvent("home-bookmark-filter-changed"));
    } else {
      gridRender.renderGrid(true);
    }
  },

  syncCategoryFilter() {
    this.renderEngineOptions();
    this.syncFilterIndicator();
  },

  syncSortFilter() {
    this.renderSortOptions();
    this.syncFilterIndicator();
  },

  syncFilterIndicator() {
    const btn = document.getElementById("home-filter-trigger-btn");
    const dot = document.getElementById("home-filter-active-dot");
    const service = gridState.service || "gamebanana";
    const defaultSort = DEFAULT_SORT_BY_SERVICE[service] || "popular";
    const hasEngineFilter =
      service === "backstage"
        ? Boolean(gridState.backstageEngine)
        : gridState.currentCategoryId !== null &&
          gridState.currentCategoryId !== undefined;
    const isFiltered =
      gridState.isBookmarksMode ||
      service !== "gamebanana" ||
      gridState.currentFilter !== defaultSort ||
      hasEngineFilter;

    if (btn) {
      btn.setAttribute("variant", isFiltered ? "filled-tonal" : "outlined");
      btn.classList.toggle("is-filtered", isFiltered);
    }
    if (dot) dot.hidden = !isFiltered;
  },

  remove() {
    this.abortController?.abort();
    this.abortController = null;
    backstageFilters.controller?.abort();
    gameJoltFilters.controller?.abort();
    if (this.localeChangeHandler) {
      document.removeEventListener("locale-changed", this.localeChangeHandler);
      this.localeChangeHandler = null;
    }
  },
};
