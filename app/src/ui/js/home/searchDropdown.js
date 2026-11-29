import { modCatalogService } from "../../../backend/services/mod-catalog.service.js";
import { homeGrid } from "./grid/index.js";
import { homeSearch } from "./search.js";
import { t } from "../i18n/index.js";
import { createHourglass } from "../hourglass.js";

export const homeSearchDropdown = {
  recentSearches: [],
  maxRecent: 5,
  fetchTimeout: null,
  suggestionVersion: 0,
  abortController: null,

  init() {
    this.loadRecent();
    this.input = document.getElementById("mod-search-input");
    this.searchView = document.getElementById("home-search-view");
    this.dropdown = document.getElementById("search-dropdown");
    if (!this.input || !this.dropdown) return;
    this.destroy();
    this.abortController = new AbortController();
  },

  destroy() {
    clearTimeout(this.fetchTimeout);
    this.fetchTimeout = null;
    if (!this.abortController) return;
    this.abortController.abort();
    this.abortController = null;
  },

  loadRecent() {
    try {
      const saved = localStorage.getItem("weekbox_recent_searches");
      this.recentSearches = saved ? JSON.parse(saved) : [];
    } catch {
      this.recentSearches = [];
    }
  },

  saveRecent(query) {
    if (!query) return;
    this.recentSearches = this.recentSearches.filter(
      (q) => q.toLowerCase() !== query.toLowerCase(),
    );
    this.recentSearches.unshift(query);
    if (this.recentSearches.length > this.maxRecent) this.recentSearches.pop();
    localStorage.setItem(
      "weekbox_recent_searches",
      JSON.stringify(this.recentSearches),
    );
  },

  showDropdown() {
    if (!this.input || !this.dropdown) return;
    if (homeSearch.mode === "bookmarks") return;
    this.updateDropdown();
    if (this.searchView) this.searchView.open = true;
  },

  hideDropdown() {
    this.suggestionVersion += 1;
    clearTimeout(this.fetchTimeout);
    this.fetchTimeout = null;
    if (this.searchView?.open) this.searchView.open = false;
  },

  async updateDropdown() {
    if (!this.input || !this.dropdown) return;
    if (homeSearch.mode === "bookmarks") {
      this.hideDropdown();
      return;
    }
    const suggestionVersion = ++this.suggestionVersion;
    const query = this.input.value.trim().toLowerCase();
    this.dropdown.replaceChildren();

    let filteredRecent = this.recentSearches;
    if (query) {
      filteredRecent = this.recentSearches.filter((q) =>
        q.toLowerCase().includes(query),
      );
    }

    if (filteredRecent.length > 0) {
      this.renderSection(t("search.recent"), filteredRecent, "history", true);
    }

    if (query.length > 2 && homeGrid.service === "gamebanana") {
      clearTimeout(this.fetchTimeout);

      const relatedSection = document.createElement("div");
      relatedSection.className = "home-search-section";
      const relTitle = document.createElement("div");
      relTitle.className = "home-search-section-title";
      relTitle.textContent = t("search.related");

      const loadingRow = document.createElement("div");
      loadingRow.className = "home-search-loading-row";
      loadingRow.append(
        createHourglass(24),
        Object.assign(document.createElement("span"), {
          textContent: t("common.loading"),
        }),
      );

      relatedSection.append(relTitle, loadingRow);
      this.dropdown.appendChild(relatedSection);

      this.fetchTimeout = setTimeout(async () => {
        const related = await this.fetchRelated(query);
        if (suggestionVersion !== this.suggestionVersion) return;
        if (related.length > 0) {
          relatedSection.replaceChildren();
          const suggestionsTitle = document.createElement("div");
          suggestionsTitle.className = "home-search-section-title";
          suggestionsTitle.textContent = t("search.relatedSuggestions");
          relatedSection.appendChild(suggestionsTitle);

          related.forEach((title) => {
            const item = this.createResultRow(title, "search", false);
            relatedSection.appendChild(item);
          });
        } else {
          relatedSection.hidden = true;
        }
      }, 450);
    }

    if (!this.dropdown.hasChildNodes()) {
      const emptyItem = document.createElement("div");
      emptyItem.className = "home-search-empty";
      emptyItem.dataset.i18n = "search.noRecent";
      emptyItem.textContent = t("search.noRecent");
      this.dropdown.appendChild(emptyItem);
    }
  },

  createResultRow(text, iconName, removable = false) {
    const item = document.createElement("div");
    item.className = "home-search-row";
    item.setAttribute("role", "button");
    item.tabIndex = 0;

    const icon = document.createElement("span");
    icon.className = "material-symbols-outlined home-search-row-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = iconName;

    const label = document.createElement("span");
    label.className = "home-search-row-text";
    label.textContent = text;

    item.append(icon, label);

    const activate = () => {
      this.input.value = text;
      this.hideDropdown();
      homeSearch.executeSearch(text);
    };

    item.addEventListener("pointerdown", (event) => {
      if (event.target.closest(".home-search-row-remove")) return;
      event.preventDefault();
      activate();
    });

    if (removable) {
      const removeButton = document.createElement("button");
      removeButton.className = "home-search-row-remove";
      removeButton.type = "button";
      removeButton.setAttribute(
        "aria-label",
        t("search.removeFromHistory", { text }),
      );
      removeButton.innerHTML =
        '<span class="material-symbols-outlined" aria-hidden="true">close</span>';
      removeButton.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.removeRecent(text);
      });
      item.appendChild(removeButton);
    }

    return item;
  },

  removeRecent(query) {
    this.recentSearches = this.recentSearches.filter(
      (item) => item.toLowerCase() !== query.toLowerCase(),
    );
    localStorage.setItem(
      "weekbox_recent_searches",
      JSON.stringify(this.recentSearches),
    );
    this.updateDropdown();
  },

  renderSection(title, items, iconName, removable = false) {
    const section = document.createElement("div");
    section.className = "home-search-section";
    const titleEl = document.createElement("div");
    titleEl.className = "home-search-section-title";
    titleEl.textContent = title;
    section.appendChild(titleEl);

    items.forEach((text) => {
      section.appendChild(this.createResultRow(text, iconName, removable));
    });

    this.dropdown.appendChild(section);
  },

  async fetchRelated(query) {
    return modCatalogService.getSearchSuggestions(
      query,
      homeSearch.searchType === "users" ? "Member" : "Mod",
    );
  },
};
