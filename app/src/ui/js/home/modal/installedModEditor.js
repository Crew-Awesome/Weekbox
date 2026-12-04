import { ENGINE_DETAILS } from "../../../../backend/config/engines.config.js";
import { modBookmarks } from "../../../../backend/core/state/mod-bookmarks.service.js";
import { FS } from "../../../../backend/services/filesystem/index.js";
import { modCatalogService } from "../../../../backend/services/mod-catalog.service.js";
import { formatBytes } from "../../../../backend/utils/peo/formatters.js";
import { getEngineLabel, t } from "../../i18n/index.js";
import { modModalCarousel } from "./carousel.js";
import { renderModalContributors } from "./contributorsRenderer.js";

let activeAbortController = null;

function groupInstalledVersions(installedEngines = []) {
  const map = new Map();
  for (const engine of installedEngines) {
    if (!engine?.id || !engine?.version) continue;
    const list = map.get(engine.id) || [];
    if (!list.includes(engine.version)) list.push(engine.version);
    map.set(engine.id, list);
  }
  return map;
}

function getEngineMeta(engineId, installedEngines = []) {
  const builtin = ENGINE_DETAILS[engineId];
  const custom = installedEngines.find((e) => e?.id === engineId);
  return {
    id: engineId,
    label: engineId
      ? getEngineLabel(engineId, builtin?.name || custom?.name || engineId)
      : t("import.unassigned") || "Unassigned",
    icon: builtin?.icon
      ? `assets/icons/${builtin.icon}`
      : custom?.icon || "",
  };
}

function closeEngineMenus() {
  document
    .querySelectorAll("#modal-engine-submenus m3e-menu")
    .forEach((sub) => sub.hide?.());
  const main = document.getElementById("modal-engine-menu");
  main?.hideAll?.(true);
  main?.hide?.();
}

function bindSubmenuHover(triggerItem, submenuEl, signal) {
  let closeTimer = null;
  const cancelClose = () => {
    if (closeTimer !== null) {
      window.clearTimeout(closeTimer);
      closeTimer = null;
    }
  };
  const scheduleClose = () => {
    cancelClose();
    closeTimer = window.setTimeout(() => {
      closeTimer = null;
      if (!triggerItem.matches(":hover") && !submenuEl.matches(":hover")) {
        submenuEl.hide?.();
      }
    }, 80);
  };
  triggerItem.addEventListener("mouseenter", cancelClose, { signal });
  triggerItem.addEventListener(
    "mouseleave",
    (e) => {
      const rel = e.relatedTarget;
      if (rel instanceof Node && (submenuEl === rel || submenuEl.contains(rel)))
        return;
      scheduleClose();
    },
    { signal },
  );
  submenuEl.addEventListener("mouseenter", cancelClose, { signal });
  submenuEl.addEventListener(
    "mouseleave",
    (e) => {
      const rel = e.relatedTarget;
      if (
        rel instanceof Node &&
        (triggerItem === rel || triggerItem.contains(rel))
      )
        return;
      scheduleClose();
    },
    { signal },
  );
  signal.addEventListener("abort", cancelClose, { once: true });
}

function createVersionSubmenu({
  cat,
  versions,
  isCurrentEngine,
  selectedVersion,
  onSelect,
}) {
  const submenu = document.createElement("m3e-menu");
  submenu.id = `modal-engine-sub-${cat.id}`;
  submenu.className = "home-m3e-submenu mdm-inline-menu";
  submenu.setAttribute("position-x", "after");

  const overflow = document.createElement("m3e-overflow");
  overflow.setAttribute("direction", "vertical");
  overflow.className = "home-m3e-submenu-overflow";

  const list = document.createElement("div");
  list.className = "home-m3e-menu-list";

  const isLatestSelected =
    isCurrentEngine && (!selectedVersion || selectedVersion === "latest");
  const latestItem = document.createElement("m3e-menu-item");
  latestItem.toggleAttribute("checked", isLatestSelected);
  latestItem.innerHTML = `<span slot="icon" class="material-symbols-rounded home-m3e-menu-icon mdm-menu-item-selected">auto_awesome</span><span class="mdm-menu-label-row"><span class="home-m3e-menu-label${isLatestSelected ? " mdm-menu-item-selected" : ""}">Latest</span>${versions[0] ? `<span class="mdm-menu-version-hint">${versions[0]}</span>` : ""}<span class="mdm-menu-badge-default">Default</span></span>${isLatestSelected ? '<span slot="trailing-icon" class="material-symbols-rounded mdm-menu-check-icon">check</span>' : ""}`;
  latestItem.addEventListener("click", () => {
    closeEngineMenus();
    void onSelect(cat.id, null);
  });
  list.appendChild(latestItem);

  for (const ver of versions) {
    const isVerSelected = isCurrentEngine && selectedVersion === ver;
    const item = document.createElement("m3e-menu-item");
    item.toggleAttribute("checked", isVerSelected);
    item.innerHTML = `<span slot="icon" class="material-symbols-rounded home-m3e-menu-icon">sell</span><span class="home-m3e-menu-label${isVerSelected ? " mdm-menu-item-selected" : ""}">${ver}</span>${isVerSelected ? '<span slot="trailing-icon" class="material-symbols-rounded mdm-menu-check-icon">check</span>' : ""}`;
    item.addEventListener("click", () => {
      closeEngineMenus();
      void onSelect(cat.id, ver);
    });
    list.appendChild(item);
  }

  overflow.appendChild(list);
  submenu.appendChild(overflow);
  return submenu;
}

function createEngineMenuItem({ cat, isSelected, hasSubmenu, onSelectExe }) {
  const item = document.createElement("m3e-menu-item");
  item.id = `modal-engine-item-${cat.id}`;
  item.toggleAttribute("checked", isSelected);

  if (cat.icon) {
    const img = document.createElement("img");
    img.slot = "icon";
    img.className = "home-m3e-provider-img";
    img.src = cat.icon;
    img.alt = "";
    item.appendChild(img);
  } else {
    const icon = document.createElement("span");
    icon.slot = "icon";
    icon.className = "material-symbols-rounded home-m3e-menu-icon";
    icon.textContent = "deployed_code";
    item.appendChild(icon);
  }

  const label = document.createElement("span");
  label.className = `home-m3e-menu-label${isSelected ? " mdm-menu-item-selected" : ""}`;
  label.textContent = cat.label;

  if (hasSubmenu) {
    const trigger = document.createElement("m3e-menu-trigger");
    trigger.setAttribute("for", `modal-engine-sub-${cat.id}`);
    trigger.appendChild(label);
    item.appendChild(trigger);
    return item;
  }

  item.appendChild(label);
  if (isSelected) {
    const check = document.createElement("span");
    check.slot = "trailing-icon";
    check.className = "material-symbols-rounded mdm-menu-check-icon";
    check.textContent = "check";
    item.appendChild(check);
  }
  item.addEventListener("click", () => {
    closeEngineMenus();
    void onSelectExe();
  });
  return item;
}

function updateEngineTriggerDisplay({
  mod,
  isExecutable,
  currentId,
  currentMeta,
  needsDownload,
}) {
  const badge = document.getElementById("modal-engine-badge");
  const trigger = document.getElementById("modal-engine-menu-trigger");
  const iconEl = document.getElementById("modal-engine-icon");
  const warningEl = document.getElementById("modal-engine-warning");
  const warningTip = document.getElementById("modal-engine-warning-tooltip");
  const nameEl = document.getElementById("modal-engine-name");
  const chevronEl = document.getElementById("modal-engine-chevron");
  if (!badge || !trigger || !nameEl) return;

  badge.hidden = false;
  badge.classList.add("is-interactive");
  trigger.setAttribute("for", "modal-engine-menu");
  if (chevronEl) chevronEl.hidden = false;

  const hasSpecificVer =
    !isExecutable && currentId && mod.engineVersion && mod.engineVersion !== "latest";
  nameEl.textContent = hasSpecificVer
    ? `${currentMeta.label} (${mod.engineVersion})`
    : currentMeta.label;

  if (iconEl) {
    iconEl.src = currentMeta.icon;
    iconEl.hidden = !currentMeta.icon;
    iconEl.classList.toggle("has-warning", needsDownload);
  }
  if (warningEl) warningEl.hidden = !needsDownload;
  if (warningTip) {
    warningTip.textContent = !currentId
      ? "No engine assigned or installed. Download an engine to play this mod."
      : `${currentMeta.label} is not downloaded yet. Install it from Engines to play.`;
  }
}

function renderEngineSelectorWithSubmenus({
  mod,
  isExecutable,
  installedEngines,
  signal,
  onSelect,
}) {
  const listEl = document.getElementById("modal-engine-menu-list");
  const submenusHost = document.getElementById("modal-engine-submenus");
  if (!listEl || !submenusHost) return;

  const versionsByEngine = groupInstalledVersions(installedEngines);
  const currentId = isExecutable ? "executable" : mod.engineId || "";
  const currentMeta = getEngineMeta(currentId, installedEngines);
  const currentInstalledVersions = versionsByEngine.get(currentId) || [];
  const needsDownload =
    !isExecutable && (!currentId || currentInstalledVersions.length === 0);

  updateEngineTriggerDisplay({
    mod,
    isExecutable,
    currentId,
    currentMeta,
    needsDownload,
  });

  const menuItems = [];
  const submenus = [];
  for (const engineId of versionsByEngine.keys()) {
    const cat = getEngineMeta(engineId, installedEngines);
    const versions = versionsByEngine.get(engineId) || [];
    const isSelected = !isExecutable && currentId === engineId;
    const item = createEngineMenuItem({ cat, isSelected, hasSubmenu: true });
    const submenu = createVersionSubmenu({
      cat,
      versions,
      isCurrentEngine: isSelected,
      selectedVersion: mod.engineVersion || "latest",
      onSelect,
    });
    bindSubmenuHover(item, submenu, signal);
    menuItems.push(item);
    submenus.push(submenu);
  }

  menuItems.push(
    createEngineMenuItem({
      cat: getEngineMeta("executable", installedEngines),
      isSelected: isExecutable || currentId === "executable",
      hasSubmenu: false,
      onSelectExe: () => onSelect("executable", null),
    }),
  );

  listEl.replaceChildren(...menuItems);
  submenusHost.replaceChildren(...submenus);
}

function bindInlineTitleEdit({ mod, signal, onSave }) {
  const wrap = document.getElementById("modal-title-wrap");
  const titleEl = document.getElementById("modal-title");
  const input = document.getElementById("modal-title-input");
  const captionTitle = document.getElementById("modal-carousel-caption-title");
  if (!wrap || !titleEl || !input) return;

  wrap.hidden = false;
  wrap.classList.add("is-editable");
  wrap.title = "Click to edit title";
  input.hidden = true;

  const commit = async () => {
    if (input.hidden) return;
    const nextName = input.value.trim();
    input.hidden = true;
    wrap.hidden = false;
    if (!nextName || nextName === mod.name) return;
    mod.name = nextName;
    titleEl.textContent = nextName;
    titleEl.title = nextName;
    if (captionTitle) captionTitle.textContent = nextName;
    await onSave(nextName);
  };

  wrap.addEventListener(
    "click",
    () => {
      wrap.hidden = true;
      input.value = mod.name || "";
      input.hidden = false;
      input.focus();
      input.select();
    },
    { signal },
  );
  input.addEventListener("blur", () => void commit(), { signal });
  input.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        void commit();
      } else if (event.key === "Escape") {
        input.value = mod.name || "";
        input.hidden = true;
        wrap.hidden = false;
      }
    },
    { signal },
  );
}

function bindInlineDescriptionEdit({ mod, signal, renderDesc, onSave }) {
  const actions = document.getElementById("modal-desc-actions");
  const editBtn = document.getElementById("modal-edit-desc-btn");
  const editor = document.getElementById("modal-desc-editor");
  const textarea = document.getElementById("modal-desc-textarea");
  const cancelBtn = document.getElementById("modal-desc-cancel-btn");
  const saveBtn = document.getElementById("modal-desc-save-btn");
  const descriptionEl = document.getElementById("modal-description");
  if (!actions || !editBtn || !editor || !textarea || !descriptionEl) return;

  actions.hidden = false;
  editor.hidden = true;
  descriptionEl.hidden = false;

  const closeEditor = () => {
    editor.hidden = true;
    actions.hidden = false;
    descriptionEl.hidden = false;
  };
  const commit = async () => {
    const nextDesc = textarea.value.trim();
    closeEditor();
    if (nextDesc === String(mod.description || "").trim()) return;
    mod.description = nextDesc;
    renderDesc(nextDesc);
    await onSave(nextDesc);
  };

  editBtn.addEventListener(
    "click",
    () => {
      actions.hidden = true;
      descriptionEl.hidden = true;
      textarea.value = mod.description || "";
      editor.hidden = false;
      textarea.focus();
    },
    { signal },
  );
  cancelBtn?.addEventListener("click", closeEditor, { signal });
  saveBtn?.addEventListener("click", () => void commit(), { signal });
  textarea.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape") closeEditor();
      else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        void commit();
      }
    },
    { signal },
  );
}

function getInstalledTimingFields(mod) {
  return {
    submittedAt: Number(mod.submittedAt) || 0,
    updatedAt: Number(mod.updatedAt) || 0,
    modifiedAt: Number(mod.modifiedAt) || 0,
    installedAt: Number(mod.installedAt) || 0,
    submittedTimeAgo: mod.submittedTimeAgo || "",
    updatedTimeAgo: mod.updatedTimeAgo || "",
    modifiedTimeAgo: mod.modifiedTimeAgo || "",
  };
}

function getInstalledMetricFields(mod) {
  return {
    likes: Number(mod.likes) || 0,
    views: Number(mod.views) || 0,
    downloads: Number(mod.downloads) || 0,
    followers: Number(mod.followers) || 0,
    categoryName: mod.category || "",
    rating: mod.rating ?? null,
  };
}

function buildInstalledModalData(mod) {
  const url = mod.sourceUrl || mod.providerUrl || "";
  return {
    id: mod.originalId || mod.providerId || mod.id,
    sourceId: mod.providerId || null,
    source: mod.providerSource || mod.source || "gamebanana",
    title: mod.name || mod.title || "",
    description: mod.description || "",
    author: mod.author || "Local",
    authorId: mod.authorId || null,
    authorSource: mod.providerSource || "gamebanana",
    authorAvatar: mod.authorAvatar || mod.userPfp || "",
    credits: Array.isArray(mod.credits) ? mod.credits : [],
    requirementLinks: Array.isArray(mod.requirementLinks)
      ? mod.requirementLinks
      : [],
    sourceUrl: url,
    gameBananaUrl: url,
    ...getInstalledTimingFields(mod),
    ...getInstalledMetricFields(mod),
  };
}

function renderInstalledModalDetails(mod, ui, openAuthor) {
  const data = buildInstalledModalData(mod);
  const descEl = document.getElementById("modal-description");
  if (descEl) ui.renderModalDescription(descEl, data);
  ui.updateModalAuthor(data);
  ui.updateModalDates(data);
  ui.updateModalMetrics(data);
  ui.updateModalRequirements(data);
  ui.updateBackstageDetailRows(data);
  renderModalContributors(data, {
    safeExternalUrl: ui.safeExternalUrl,
    setAvatarImage: ui.setAvatarImage,
    openAuthor,
  });
  const extLink = document.getElementById("modal-gamebanana-link");
  if (extLink) ui.updateModalGameBananaLink(extLink, data);
  const filesizeEl = document.getElementById("modal-filesize");
  if (filesizeEl) {
    filesizeEl.textContent = mod.fileSize > 0 ? formatBytes(mod.fileSize) : "--";
  }
  ui.updateModalHeaderDivider();
}

function updateInstalledLaunchButton({
  mod,
  isExecutable,
  installedEngines,
  setModalDownloadButton,
  closeModal,
  openEngineDownload,
}) {
  const btn = document.getElementById("modal-download-btn");
  if (!btn) return;
  const engine = isExecutable
    ? null
    : installedEngines.find(
        (e) => e.id === mod.engineId && e.version === mod.engineVersion,
      ) || installedEngines.find((e) => e.id === mod.engineId);

  if (!isExecutable && mod.engineId && !engine) {
    const engineMeta = getEngineMeta(mod.engineId, installedEngines);
    setModalDownloadButton(btn, "download", "Download Engine", {
      disabled: false,
      variant: "filled",
      subtitle: engineMeta.label,
    });
    btn.onclick = () => {
      closeModal?.();
      void openEngineDownload?.(mod.engineId);
    };
    return;
  }

  const launchState = FS.getModLaunchState(mod, engine, isExecutable);
  if (mod.hidden || launchState === "unavailable") {
    setModalDownloadButton(
      btn,
      "warning",
      mod.hidden ? "Hidden" : t("import.unassigned") || "Unassigned",
      { disabled: true, variant: "tonal" },
    );
    btn.onclick = null;
    return;
  }

  const isRunning = launchState === "running";
  setModalDownloadButton(
    btn,
    isRunning ? "stop" : "play_arrow",
    isRunning ? t("modManager.close") || "Close" : "Play",
    {
      disabled: false,
      variant: isRunning ? "tonal" : "filled",
      subtitle: engine?.name
        ? `${engine.name}${engine.version ? ` ${engine.version}` : ""}`
        : "",
    },
  );
  btn.onclick = async () => {
    btn.disabled = true;
    try {
      await FS.toggleModLaunch(mod, engine, isExecutable, () => {
        updateInstalledLaunchButton({
          mod,
          isExecutable,
          installedEngines,
          setModalDownloadButton,
          closeModal,
          openEngineDownload,
        });
      });
    } finally {
      updateInstalledLaunchButton({
        mod,
        isExecutable,
        installedEngines,
        setModalDownloadButton,
        closeModal,
        openEngineDownload,
      });
    }
  };
}

function bindInstalledUninstallButton({ mod, closeModal, onUpdated }) {
  const btn = document.getElementById("modal-uninstall-btn");
  if (!btn) return;
  btn.hidden = false;
  btn.disabled = false;
  btn.onclick = async () => {
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      await FS.removeInstalledMod(mod.id);
      document.dispatchEvent(
        new CustomEvent("mods-updated", {
          detail: { source: "mod-details-modal", action: "deleted", modId: mod.id },
        }),
      );
      onUpdated?.();
      closeModal?.();
    } catch (error) {
      console.error("[WeekBox] Could not uninstall mod", error);
      btn.disabled = false;
    }
  };
}

function buildEnrichmentPatch(details) {
  return {
    description: details.description || "",
    author: details.author || "",
    authorId: details.authorId || null,
    authorAvatar: details.authorAvatar || "",
    credits: Array.isArray(details.credits) ? details.credits : [],
    sourceUrl: details.sourceUrl || details.gameBananaUrl || "",
    images: (details.images || []).filter(Boolean),
    requirementLinks: details.requirementLinks || [],
    ...getInstalledTimingFields({
      ...details,
      submittedTimeAgo: details.submittedTimeAgo || details.timeAgo || "",
    }),
    ...getInstalledMetricFields(details),
  };
}

function isFieldMissing(value) {
  if (Array.isArray(value)) return value.length === 0;
  return value === undefined || value === null || value === "" || value === 0;
}

function applyMissingFields(target, patch) {
  for (const [key, val] of Object.entries(patch)) {
    if (isFieldMissing(target[key]) && val) target[key] = val;
  }
}

function enrichInstalledModInBackground({ mod, signal, ui, openAuthor }) {
  const rawBase = String(mod.id || "").split("--")[0];
  const providerId = mod.providerId || (/^\d+$/.test(rawBase) ? rawBase : null);
  if (!providerId) return;
  const needsEnrich =
    !mod.authorAvatar ||
    !mod.description ||
    !mod.submittedAt ||
    !(Number(mod.views) > 0 || Number(mod.likes) > 0) ||
    !Array.isArray(mod.credits) ||
    !mod.credits.length;
  if (!needsEnrich && Array.isArray(mod.images) && mod.images.length > 1) return;

  void modCatalogService
    .getDetailsForSource(
      {
        provider: mod.providerSource || "gamebanana",
        id: providerId,
        type: mod.providerType,
      },
      { includeRequirements: false },
      String(providerId),
    )
    .then(async (details) => {
      if (signal.aborted || !details) return;
      const patch = buildEnrichmentPatch(details);
      await FS.mods.mergeMetadata(mod.id, patch).catch(() => {});
      applyMissingFields(mod, patch);
      if (signal.aborted) return;
      renderInstalledModalDetails(mod, ui, openAuthor);
      if (patch.images.length) modModalCarousel.setup(patch.images);
    })
    .catch(() => {});
}

export function resetInstalledModControls() {
  activeAbortController?.abort();
  activeAbortController = null;

  const badge = document.getElementById("modal-engine-badge");
  const trigger = document.getElementById("modal-engine-menu-trigger");
  const chevron = document.getElementById("modal-engine-chevron");
  const iconEl = document.getElementById("modal-engine-icon");
  const warningEl = document.getElementById("modal-engine-warning");
  badge?.classList.remove("is-interactive");
  trigger?.removeAttribute("for");
  iconEl?.classList.remove("has-warning");
  if (chevron) chevron.hidden = true;
  if (warningEl) warningEl.hidden = true;
  document.getElementById("modal-engine-submenus")?.replaceChildren();

  const titleWrap = document.getElementById("modal-title-wrap");
  const titleInput = document.getElementById("modal-title-input");
  if (titleWrap) {
    titleWrap.hidden = false;
    titleWrap.classList.remove("is-editable");
    titleWrap.removeAttribute("title");
  }
  if (titleInput) titleInput.hidden = true;

  const descActions = document.getElementById("modal-desc-actions");
  const descEditor = document.getElementById("modal-desc-editor");
  const descriptionEl = document.getElementById("modal-description");
  if (descActions) descActions.hidden = true;
  if (descEditor) descEditor.hidden = true;
  if (descriptionEl) descriptionEl.hidden = false;
}

function bindInstalledBookmarkAndFavorite(mod, ui) {
  const ref = {
    id: mod.originalId || mod.providerId || mod.id,
    source: mod.providerSource || "gamebanana",
    title: mod.name || mod.title || "",
    author: mod.author || "",
    image: mod.image || null,
    engineId: mod.engineId || null,
  };
  const bookmarkBtn = document.getElementById("modal-bookmark-btn");
  if (bookmarkBtn) {
    bookmarkBtn.disabled = false;
    bookmarkBtn.setAttribute("aria-pressed", String(modBookmarks.has(ref)));
    bookmarkBtn.onclick = () => {
      void modBookmarks.toggle(ref).then(() => {
        bookmarkBtn.setAttribute("aria-pressed", String(modBookmarks.has(ref)));
      });
    };
  }
  ui.updateFavoriteButton(ref);
}

export async function populateInstalledModModal({
  mod,
  isExecutable,
  installedEngines = [],
  onUpdated,
  ui,
  openAuthor,
  closeModal,
  openEngineDownload,
}) {
  activeAbortController?.abort();
  activeAbortController = new AbortController();
  const { signal } = activeAbortController;

  ui.setModalInfoLoading(false);
  document
    .getElementById("modal-image-loader")
    ?.style.setProperty("display", "none");

  const titleEl = document.getElementById("modal-title");
  if (titleEl) {
    titleEl.textContent = mod.name || "";
    titleEl.title = mod.name || "";
  }
  const captionTitle = document.getElementById("modal-carousel-caption-title");
  if (captionTitle) captionTitle.textContent = mod.name || "";

  renderInstalledModalDetails(mod, ui, openAuthor);
  bindInstalledBookmarkAndFavorite(mod, ui);
  bindInstalledUninstallButton({ mod, closeModal, onUpdated });

  const notifyChange = (action) => {
    document.dispatchEvent(
      new CustomEvent("mods-updated", {
        detail: { source: "mod-details-modal", action, modId: mod.id },
      }),
    );
    onUpdated?.();
  };

  let currentExe = isExecutable || mod.engineId === "executable";
  const refreshEngineUi = () => {
    renderEngineSelectorWithSubmenus({
      mod,
      isExecutable: currentExe,
      installedEngines,
      signal,
      onSelect: async (nextEngineId, nextVersion) => {
        if (nextEngineId === "executable") {
          await FS.mods.setExecutable(mod.id);
          mod.engineId = "executable";
          mod.engineVersion = null;
          currentExe = true;
        } else {
          await FS.mods.setEngineCompatibility(
            mod.id,
            nextEngineId || null,
            nextVersion || null,
          );
          mod.engineId = nextEngineId || null;
          mod.engineVersion = nextVersion || null;
          currentExe = false;
        }
        refreshEngineUi();
        notifyChange("engine");
      },
    });
    updateInstalledLaunchButton({
      mod,
      isExecutable: currentExe,
      installedEngines,
      setModalDownloadButton: ui.setModalDownloadButton,
      closeModal,
      openEngineDownload,
    });
  };

  refreshEngineUi();
  bindInlineTitleEdit({
    mod,
    signal,
    onSave: async (name) => {
      await FS.mods.updateAppearance(mod.id, { name });
      notifyChange("rename");
    },
  });
  bindInlineDescriptionEdit({
    mod,
    signal,
    renderDesc: (nextDesc) => {
      const el = document.getElementById("modal-description");
      if (el) ui.renderModalDescription(el, { description: nextDesc });
    },
    onSave: async (description) => {
      await FS.mods.updateDescription(mod.id, description);
      notifyChange("description");
    },
  });

  const localCover = await FS.getModCover(String(mod.id)).catch(() => null);
  const initialImages = [
    ...(Array.isArray(mod.images) ? mod.images : []),
    localCover,
    mod.image,
  ].filter((url, idx, arr) => url && arr.indexOf(url) === idx);
  modModalCarousel.setup(
    initialImages.length ? initialImages : ["assets/img/placeholder-mini.jpg"],
  );

  enrichInstalledModInBackground({ mod, signal, ui, openAuthor });
}
