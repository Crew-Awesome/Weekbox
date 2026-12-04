import { localModImportModal } from "./localModImportModal.js";
import { FS } from "../../../backend/services/filesystem/index.js";

function bindEngineIndicatorTooltip(modal, manager) {
  if (!manager.engineTooltip) {
    manager.engineTooltip = document.createElement("div");
    manager.engineTooltip.className = "mod-manager-engine-tooltip";
    manager.engineTooltip.setAttribute("role", "tooltip");
    document.body.appendChild(manager.engineTooltip);
  }
  modal.addEventListener("pointerover", (event) => {
    const indicator = event.target.closest(".mod-manager-engine-indicator");
    if (!indicator || !manager.engineTooltip) return;
    manager.engineTooltip.textContent = indicator.dataset.label || "";
    const rect = indicator.getBoundingClientRect();
    const halfWidth = manager.engineTooltip.offsetWidth / 2;
    const left = Math.min(
      Math.max(rect.left + rect.width / 2, halfWidth + 8),
      window.innerWidth - halfWidth - 8,
    );
    const belowTop = rect.bottom + 8;
    const top =
      belowTop + manager.engineTooltip.offsetHeight <= window.innerHeight - 8
        ? belowTop
        : rect.top - manager.engineTooltip.offsetHeight - 8;
    manager.engineTooltip.style.left = `${left}px`;
    manager.engineTooltip.style.top = `${Math.max(8, top)}px`;
    manager.engineTooltip.classList.toggle("is-above", top < rect.top);
    manager.engineTooltip.classList.add("is-visible");
  });
  modal.addEventListener("pointerout", (event) => {
    const indicator = event.target.closest(".mod-manager-engine-indicator");
    if (
      indicator &&
      !(
        event.relatedTarget instanceof Node &&
        indicator.contains(event.relatedTarget)
      )
    ) {
      manager.engineTooltip?.classList.remove("is-visible");
    }
  });
}

function bindSearchView(manager, signal) {
  const searchView = document.getElementById("mod-manager-search-view");
  const searchInput = document.getElementById("mod-manager-search-input");
  const suggestions = document.getElementById("mod-manager-search-suggestions");
  if (!searchView || !searchInput) return;

  const origFocus = searchInput.focus.bind(searchInput);
  searchInput.focus = (options) =>
    origFocus({ ...options, preventScroll: true });

  const ensureScrollDisabled = () => {
    const scroller = searchView.shadowRoot?.querySelector(".scroll-container");
    if (scroller) scroller.style.overflow = "hidden";
  };
  ensureScrollDisabled();

  const openSearch = () => {
    ensureScrollDisabled();
    manager.updateSearchSuggestions();
    searchView.shadowRoot?.querySelector(".view")?.classList.remove("closing");
    searchView.open = true;
  };

  const closeSearch = () => {
    if (searchView.open) searchView.open = false;
    searchInput.blur();
  };

  searchView.addEventListener("beforetoggle", ensureScrollDisabled, { signal });
  searchView.addEventListener(
    "clear",
    () => {
      searchInput.value = "";
      manager.searchQuery = "";
      manager.applySearchFilter();
    },
    { signal },
  );

  document.addEventListener(
    "pointerdown",
    (event) => {
      if (!searchView.contains(event.target)) {
        if (searchView.open) searchView.open = false;
        if (document.activeElement === searchInput) searchInput.blur();
      }
    },
    { signal },
  );

  searchInput.addEventListener("focus", openSearch, { signal });
  searchInput.addEventListener("click", openSearch, { signal });
  searchInput.addEventListener(
    "input",
    () => {
      manager.searchQuery = searchInput.value.trim().toLocaleLowerCase();
      if (!searchView.open) openSearch();
      if (!manager.searchFilterFrame) {
        manager.searchFilterFrame = requestAnimationFrame(() => {
          manager.searchFilterFrame = 0;
          manager.applySearchFilter();
        });
      }
    },
    { signal },
  );
  searchInput.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape") {
        closeSearch();
        return;
      }
      if (event.key === "Enter") {
        if (searchView.open) searchView.open = false;
        return;
      }
      if (event.key !== "ArrowDown") return;
      const firstItem = suggestions?.querySelector(
        ".mm-search-item, button[data-tag]",
      );
      if (!firstItem) return;
      event.preventDefault();
      firstItem.focus();
    },
    { signal },
  );

  if (!suggestions) return;
  suggestions.addEventListener("mousedown", (event) => {
    if (event.target.closest(".mm-search-item, button[data-tag]")) {
      event.preventDefault();
    }
  });
  suggestions.addEventListener("click", (event) => {
    const playBtn = event.target.closest(".mm-search-item-play[data-play-mod-id]");
    if (playBtn) {
      event.stopPropagation();
      closeSearch();
      void manager.launchModById(playBtn.dataset.playModId);
      return;
    }
    const modItem = event.target.closest(".mm-search-item[data-mod-id]");
    if (modItem) {
      closeSearch();
      void manager.openModById(modItem.dataset.modId);
      return;
    }
    const tagBtn = event.target.closest("button[data-tag]");
    if (!tagBtn) return;
    searchInput.value = tagBtn.dataset.tag || "";
    manager.searchQuery = searchInput.value.toLocaleLowerCase();
    manager.applySearchFilter();
    closeSearch();
    searchInput.focus();
  });
}

function bindCriteriaAndActions(manager) {
  const criteriaMenu = document.getElementById("mm-criteria-menu");
  const sortList = document.getElementById("mm-sort-list");
  const kindList = document.getElementById("mm-kind-list");
  const engineList = document.getElementById("mm-engine-list");

  sortList?.addEventListener("click", (event) => {
    const option = event.target.closest("[data-sort-value]");
    if (!option) return;
    manager.sortMode = option.dataset.sortValue || "added-desc";
    criteriaMenu?.hideAll?.();
    manager.applyCriteriaChange();
  });

  const handleFilterChange = (event) => {
    const option = event.target.closest("[data-filter-value]");
    if (!option) return;
    manager.setTypeFilter(option.dataset.filterValue, Boolean(option.checked));
  };
  kindList?.addEventListener("change", handleFilterChange);
  engineList?.addEventListener("change", handleFilterChange);

  const handleClear = () => {
    criteriaMenu?.hideAll?.();
    manager.clearAllCriteria();
  };
  document
    .getElementById("mm-clear-filters-item")
    ?.addEventListener("click", handleClear);
  document
    .getElementById("mm-inline-clear-btn")
    ?.addEventListener("click", handleClear);

  const addLocalBtn = document.getElementById("mod-manager-add-local-btn");
  addLocalBtn?.addEventListener("click", async () => {
    if (addLocalBtn.disabled) return;
    addLocalBtn.disabled = true;
    try {
      await localModImportModal.open({
        onImported: () => manager.loadInstalledMods(true),
      });
    } finally {
      addLocalBtn.disabled = false;
    }
  });

  const openFolderBtn = document.getElementById("mod-manager-open-folder-btn");
  openFolderBtn?.addEventListener("click", () => {
    if (FS.modsPath && typeof Neutralino !== "undefined") {
      void Neutralino.os.open(FS.modsPath);
    }
  });
}

function bindGlobalManagerEvents(manager) {
  if (manager.eventBound) return;
  document.addEventListener("mods-updated", (event) => {
    if (document.getElementById("mod-manager-modal")) {
      if (event.detail?.source === "mod-manager") return;
      void manager.loadInstalledMods(true);
    } else {
      manager.cachedMods = null;
      manager.searchTagCounts = null;
      manager.cachedStandaloneMods = null;
      manager.cachedInstalledEngines = null;
      manager.cachedViews = { mods: null, dependencies: null };
      manager.preloaded = false;
      manager.preloadPromise = null;
    }
  });
  document.addEventListener("mod-install-progress", (event) => {
    const install = event.detail;
    if (!install?.modId) return;
    if (install.status === "complete" || install.status === "cancelled") {
      manager.pendingInstalls.delete(String(install.modId));
      document
        .querySelectorAll(".mod-manager-installing-card")
        .forEach((card) => {
          if (card.dataset.modId === String(install.modId)) card.remove();
        });
      return;
    }
    manager.pendingInstalls.set(String(install.modId), install);
    manager.updatePendingInstallCard(install);
  });
  manager.eventBound = true;
}

export function setupModManagerModal(manager) {
  const modal = document.getElementById("mod-manager-modal");
  if (!modal || modal.dataset.initialized === "true") return;
  modal.dataset.initialized = "true";

  manager.viewAbortController?.abort();
  manager.viewAbortController = new AbortController();

  bindEngineIndicatorTooltip(modal, manager);
  bindSearchView(manager, manager.viewAbortController.signal);
  bindCriteriaAndActions(manager);
  bindGlobalManagerEvents(manager);
}
