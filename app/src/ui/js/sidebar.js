import { router } from "../../backend/core/routing/router.service.js";
import { modManagerModal } from "./mod-manager/index.js";
import { engineManagerModal } from "./engine-manager/index.js";
import { engineUpdateService } from "./engines/engineUpdateService.js";
import { configModal } from "./config/index.js";
import { networkStatus } from "../../backend/core/system/network-status.service.js";
import { appEvents } from "../../backend/core/routing/events.service.js";
import { t } from "./i18n/index.js";
import { homeView } from "./home/index.js";

export const sidebar = {
  initialized: false,
  async init() {
    if (this.initialized) return;
    this.sidebar = document.getElementById("sidebar");
    this.tabButtons = document.querySelectorAll(".sidebar__nav-item[data-tab]");
    this.modManagerBtn = document.getElementById("mod-manager-btn");
    this.engineManagerBtn = document.getElementById("engine-manager-btn");
    this.configBtn = document.getElementById("config-btn");
    this.brandBtn = document.getElementById("sidebar-brand-btn");
    if (!this.sidebar) return;
    this.initialized = true;
    this.setupNavigation();
    this.viewChangeListener = (event) => {
      this.syncActive(event.detail);
    };
    appEvents.addEventListener("view:loaded", this.viewChangeListener);
    this.setupBrandButton();
    this.networkStatusListener = () => {
      void this.refreshNetworkFeatures();
    };
    networkStatus.addEventListener("change", this.networkStatusListener);
    this.processExitListener = () => {
      if (
        !["mod-manager-modal", "engine-manager-modal", "config-modal"].some(
          (id) => document.getElementById(id)?.classList.contains("show"),
        )
      ) {
        this.syncActive();
      }
    };
    document.addEventListener(
      "weekbox-process-exit",
      this.processExitListener,
    );
    void this.refreshNetworkFeatures();
  },
  setActive(button) {
    const navItems = [
      ...this.tabButtons,
      this.modManagerBtn,
      this.engineManagerBtn,
    ].filter(Boolean);
    navItems.forEach((candidate) => {
      const isSelected = candidate === button;
      candidate.classList.toggle("active", isSelected);
      candidate.toggleAttribute("selected", isSelected);
      if ("selected" in candidate) {
        candidate.selected = isSelected;
      }
    });
    if (this.configBtn) {
      const isConfigActive = button === this.configBtn;
      this.configBtn.classList.toggle("active", isConfigActive);
    }
  },
  syncActive(viewId = router.currentViewId) {
    if (!["home", "news", "events"].includes(viewId)) return;
    const button = [...this.tabButtons].find(
      (candidate) => candidate.dataset.tab === viewId,
    );
    if (button) this.setActive(button);
  },
  setupNavigation() {
    this.tabButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        this.setActive(btn);
        const viewToLoad = btn.getAttribute("data-tab");
        if (viewToLoad === "home") {
          void (async () => {
            await router.navigate(viewToLoad);
            await homeView.ready;
            await homeView.returnToTop();
          })();
          return;
        }
        void router.navigate(viewToLoad);
      });
    });
    if (this.modManagerBtn) {
      this.modManagerBtn.addEventListener("click", () => {
        this.setActive(this.modManagerBtn);
        void modManagerModal.open();
      });
    }
    if (this.engineManagerBtn) {
      this.engineManagerBtn.addEventListener("click", () => {
        this.setActive(this.engineManagerBtn);
        void engineManagerModal.open();
      });
    }
    if (this.configBtn) {
      this.configBtn.addEventListener("click", () => {
        this.setActive(this.configBtn);
        void configModal.open();
      });
    }
  },
  setupBrandButton() {
    if (!this.brandBtn) return;
    const brandIcon = this.brandBtn.querySelector(".sidebar__brand-icon");
    if (!brandIcon) return;
    this.brandBtn.addEventListener("click", () => {
      brandIcon.animate(
        [{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }],
        {
          duration: 420,
          easing: "linear",
          composite: "add",
          fill: "forwards",
        },
      );
    });
  },
  async refreshNetworkFeatures() {
    const networkIndicator = document.getElementById("sidebar-network-status");
    networkIndicator?.classList.toggle("is-online", networkStatus.online);
    networkIndicator?.classList.toggle("is-offline", !networkStatus.online);
    networkIndicator?.setAttribute(
      "aria-label",
      networkStatus.online ? t("network.online") : t("network.offline"),
    );
    networkIndicator?.setAttribute(
      "title",
      networkStatus.online ? t("network.online") : t("network.offline"),
    );
    if (networkStatus.online) engineUpdateService.startScheduledChecks();
  },
};
