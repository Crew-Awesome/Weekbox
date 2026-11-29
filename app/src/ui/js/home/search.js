import { homeGrid } from "./grid/index.js";
import { homeSearchDropdown } from "./searchDropdown.js";
import { t } from "../i18n/index.js";

const SECRET_POOP_QUERY = "secret poop button";

export const homeSearch = {
  abortController: null,
  searchType: "mods",
  mode: "mods",
  onBookmarkSearch: null,
  bookmarkSearchTimer: null,

  init() {
    this.destroy();
    const input = document.getElementById("mod-search-input");
    const searchView = document.getElementById("home-search-view");
    if (!input || !searchView) return;

    this.abortController = new AbortController();
    const { signal } = this.abortController;

    const origFocus = input.focus.bind(input);
    input.focus = (options) => origFocus({ ...options, preventScroll: true });

    const ensureInternalScrollDisabled = () => {
      const scroller = searchView.shadowRoot?.querySelector(".scroll-container");
      if (scroller) scroller.style.overflow = "hidden";
    };
    ensureInternalScrollDisabled();

    const openSearch = () => {
      if (this.mode === "bookmarks") return;
      ensureInternalScrollDisabled();
      homeSearchDropdown.updateDropdown();
      const inner = searchView.shadowRoot?.querySelector(".view");
      inner?.classList.remove("closing");
      searchView.open = true;
    };

    const closeSearch = () => {
      if (searchView.open) searchView.open = false;
      input.blur();
    };

    searchView.addEventListener("beforetoggle", ensureInternalScrollDisabled, {
      signal,
    });

    searchView.addEventListener(
      "clear",
      () => {
        input.value = "";
        this.executeSearch("");
      },
      { signal },
    );

    document.addEventListener(
      "pointerdown",
      (event) => {
        if (!searchView.contains(event.target)) {
          if (searchView.open) searchView.open = false;
          if (document.activeElement === input) input.blur();
        }
      },
      { signal },
    );

    const searchTypeList = document.getElementById("home-filter-searchtype-list");
    searchTypeList?.addEventListener(
      "click",
      (event) => {
        const option = event.target.closest("[data-search-type]");
        if (option) this.setSearchType(option.dataset.searchType);
      },
      { signal },
    );

    input.addEventListener("focus", openSearch, { signal });
    input.addEventListener("click", openSearch, { signal });

    input.addEventListener(
      "input",
      () => {
        if (this.mode === "bookmarks") {
          clearTimeout(this.bookmarkSearchTimer);
          this.bookmarkSearchTimer = setTimeout(
            () => this.onBookmarkSearch?.(input.value),
            220,
          );
          return;
        }
        if (!searchView.open) openSearch();
        homeSearchDropdown.updateDropdown();
      },
      { signal },
    );

    input.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          this.executeSearch(input.value.trim());
          closeSearch();
        } else if (event.key === "Escape") {
          closeSearch();
        }
      },
      { signal },
    );

    this.syncSearchType(input);
    this.syncGameJoltSearchNotice();
  },

  syncGameJoltSearchNotice() {
    const notice = document.getElementById("gamejolt-search-notice");
    if (!notice) return;
    notice.hidden = !(
      this.mode === "mods" &&
      homeGrid.service === "gamejolt" &&
      !homeGrid.isBookmarksMode &&
      homeGrid.isSearchMode
    );
  },

  setSearchType(type) {
    if (!type || !["mods", "users"].includes(type)) return;
    const supportsUserSearch = ["gamebanana", "backstage"].includes(
      homeGrid.service,
    );
    if (type === "users" && !supportsUserSearch) return;
    this.searchType = type;
    homeGrid.searchType = type;
    const input = document.getElementById("mod-search-input");
    this.syncSearchType(input);
    document.getElementById("home-filter-menu")?.hideAll?.();
    document.dispatchEvent(new Event("home-search-type-changed"));
    if (input?.value.trim()) this.executeSearch(input.value);
    else homeSearchDropdown.updateDropdown();
  },

  setMode(mode) {
    clearTimeout(this.bookmarkSearchTimer);
    this.bookmarkSearchTimer = null;
    this.mode = mode;
    this.searchType = "mods";
    homeGrid.searchType = "mods";
    this.syncSearchType(document.getElementById("mod-search-input"));
    this.syncGameJoltSearchNotice();
  },

  syncSearchType(input) {
    const supportsUserSearch = ["gamebanana", "backstage"].includes(
      homeGrid.service,
    );
    if (!supportsUserSearch && this.searchType === "users") {
      this.searchType = "mods";
      homeGrid.searchType = "mods";
    }
    const isUsers = this.searchType === "users";
    const isBookmarks = this.mode === "bookmarks";
    const isGenericServiceMods = !isUsers && homeGrid.service !== "gamebanana";
    const isBackstageUsers = isUsers && homeGrid.service === "backstage";

    const triggerItem = document.getElementById(
      "home-filter-searchtype-trigger-item",
    );
    if (triggerItem) {
      triggerItem.hidden = true;
    }

    if (input) {
      let placeholderText;
      if (isBookmarks) {
        placeholderText = t("home.searchPlaceholder");
      } else if (isBackstageUsers) {
        placeholderText = "Search users on FunkinBackstage";
      } else if (isUsers) {
        placeholderText = t("home.searchUsersHint");
      } else if (isGenericServiceMods) {
        placeholderText = t("home.searchPlaceholder");
      } else {
        placeholderText = t("home.searchHint");
      }
      input.placeholder = placeholderText;
      const labelKey = isUsers
        ? "home.searchGameBananaUsers"
        : isGenericServiceMods
          ? "home.searchPlaceholder"
          : "home.searchGameBanana";
      input.setAttribute(
        "aria-label",
        isBackstageUsers ? "Search FunkinBackstage users" : t(labelKey),
      );
    }
  },

  destroy() {
    this.abortController?.abort();
    this.abortController = null;
    clearTimeout(this.bookmarkSearchTimer);
    this.bookmarkSearchTimer = null;
    document.getElementById("secret-poop-button")?.remove();
  },

  showSecretPoopButton() {
    const homeContent = document.querySelector(".home-container .home-content");
    if (!homeContent || document.getElementById("secret-poop-button")) return;

    const button = document.createElement("button");
    button.id = "secret-poop-button";
    button.className = "secret-poop-button";
    button.type = "button";
    button.innerHTML = '<img src="assets/img/poopbutton.webp" alt="Poop button">';
    button.addEventListener("click", () => {
      button.classList.remove("is-pressed");
      void button.offsetWidth;
      button.classList.add("is-pressed");
      const audio = new Audio("assets/audio/poop.mp3");
      audio.playbackRate = 0.75 + Math.random() * 0.6;
      audio.preservesPitch = false;
      audio.webkitPreservesPitch = false;
      audio.play().catch(() => {});
    });
    homeContent.prepend(button);
  },

  async executeSearch(query) {
    query = query.trim().replace(/\s+/g, " ");
    if (this.mode === "bookmarks") {
      clearTimeout(this.bookmarkSearchTimer);
      this.bookmarkSearchTimer = null;
      this.onBookmarkSearch?.(query);
      return;
    }
    const carousel = document.getElementById("featured-carousel");
    const sectionTitle = document.getElementById("grid-section-title");

    if (query.toLowerCase() === SECRET_POOP_QUERY) {
      this.showSecretPoopButton();
      return;
    }
    document.getElementById("secret-poop-button")?.remove();
    homeGrid.isSearchMode = query.length > 0;
    homeGrid.searchQuery = query;
    homeGrid.currentPage = 1;
    this.syncGameJoltSearchNotice();

    if (query.length > 0) {
      homeSearchDropdown.saveRecent(query);
      if (carousel) carousel.style.display = "none";
      if (sectionTitle) {
        sectionTitle.textContent = t("home.resultsFor", { query });
      }
    } else {
      if (carousel) carousel.style.display = "";
      if (sectionTitle) sectionTitle.textContent = t("common.mods");
    }
    await homeGrid.renderGrid(true);
  },
};
