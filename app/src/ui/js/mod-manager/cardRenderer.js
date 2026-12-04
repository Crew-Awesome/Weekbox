import { FS } from "../../../backend/services/filesystem/index.js";
import { getModFolderName } from "../../../backend/services/filesystem/path.util.js";
import { modBookmarks } from "../../../backend/core/state/mod-bookmarks.service.js";
import { modFavorites } from "../../../backend/core/state/mod-favorites.service.js";
import { formatBytes } from "../../../backend/utils/peo/formatters.js";
import { modCatalogService } from "../../../backend/services/mod-catalog.service.js";
import { engineUpdateModal } from "../engines/engineUpdateModal.js";
import { modManagerTemplates } from "./templates.js";
import { loadModCardImage, releaseModCardImage } from "./modImageLoader.js";
import { modModal } from "../home/modal/index.js";
import {
  replaceProcessExitListener,
  syncLaunchButton,
} from "./processUiSync.js";
import { getEngineLabel, i18n, t } from "../i18n/index.js";
import { getPreferredEngineVersion } from "../../../backend/config/engine-preferences.js";
import {
  createVirtualGridMetrics,
  getVirtualGridRange,
} from "./virtualGrid.util.mjs";
import {
  createWeekboxCard,
  enrichGameBananaModMeta,
} from "../components/weekboxCard.js";

const MAX_MEASURED_GRID_ROWS = 512;

const pendingCardMetaCallbacks = new WeakMap();
const cardMetaObserver =
  typeof IntersectionObserver === "function"
    ? new IntersectionObserver(
        (entries, observer) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            observer.unobserve(entry.target);
            const trigger = pendingCardMetaCallbacks.get(entry.target);
            pendingCardMetaCallbacks.delete(entry.target);
            if (trigger) trigger();
          }
        },
        { rootMargin: "200px 0px" },
      )
    : null;

function formatVersionLabel(version) {
  if (!version) return "v 0.0.1";
  const clean = String(version).trim();
  if (/^v\s+/i.test(clean)) return clean;
  if (/^v/i.test(clean)) return `v ${clean.slice(1).trim()}`;
  return `v ${clean}`;
}

function getColumnCount(grid) {
  if (grid.classList.contains("list-view")) return 1;
  const columns = getComputedStyle(grid).gridTemplateColumns;
  return Math.max(1, columns.split(" ").filter(Boolean).length);
}

function createSpacer(className) {
  const spacer = document.createElement("div");
  spacer.className = className;
  spacer.setAttribute("aria-hidden", "true");
  return spacer;
}

function syncGridChildren(grid, nodes) {
  const retained = new Set(nodes);
  for (let index = grid.children.length - 1; index >= 0; index -= 1) {
    const child = grid.children[index];
    if (!retained.has(child)) {
      if (child.matches?.(".mod-manager-card")) releaseModCardImage(child);
      child.remove();
    }
  }
  if (typeof grid.moveBefore !== "function") {
    grid.replaceChildren(...nodes);
    return;
  }
  let reference = grid.firstElementChild;
  for (const node of nodes) {
    if (node === reference) {
      reference = reference.nextElementSibling;
    } else if (node.parentElement === grid) {
      grid.moveBefore(node, reference);
    } else {
      grid.insertBefore(node, reference);
    }
  }
}

function getCardEngineContext(mod, standaloneModIds, enginesById) {
  const isExecutable =
    standaloneModIds.has(String(mod.id)) || mod.engineId === "executable";
  const hasEngine = Boolean(
    !isExecutable &&
    mod.engineId &&
    mod.engineId !== "executable" &&
    FS.getEngineDetails(mod.engineId),
  );
  const engine = hasEngine
    ? (() => {
        const versions = enginesById.get(mod.engineId) || [];
        const versionNumbers = versions.map((item) => item.version);
        const version =
          mod.engineVersion ||
          getPreferredEngineVersion(mod.engineId, versionNumbers);
        return versions.find((item) => item.version === version);
      })()
    : null;
  let engineBadgeHtml = modManagerTemplates.unassignedBadge();
  if (!isExecutable && (mod.engineLocked || hasEngine)) {
    const engineId = mod.engineLocked ? "psychonline" : mod.engineId;
    const engineInfo = FS.getEngineDetails(engineId);
    engineBadgeHtml = modManagerTemplates.engineBadge(
      formatVersionLabel(mod.engineVersion || engine?.version),
      engineInfo.icon,
    );
  } else if (isExecutable) {
    engineBadgeHtml = modManagerTemplates.executableBadge();
  }
  return { isExecutable, hasEngine, engine, engineBadgeHtml };
}

function resolveManagerEngineNotch(mod, isExecutable, hasEngine, engine) {
  if (isExecutable) {
    return {
      icon: "assets/icons/exe.png",
      tooltip: t("home.executables"),
    };
  }
  if (mod.engineLocked || hasEngine) {
    const engineId = mod.engineLocked ? "psychonline" : mod.engineId;
    const engineInfo = FS.getEngineDetails(engineId);
    const rawIcon = engineInfo?.icon || "exe.png";
    const icon = /^(?:data|blob|https?):/i.test(rawIcon)
      ? rawIcon
      : `assets/icons/${rawIcon}`;
    const versionLabel = formatVersionLabel(
      mod.engineVersion || engine?.version,
    );
    return {
      icon,
      tooltip: `${getEngineLabel(engineId, engineInfo?.name || engineId)} · ${versionLabel}`,
    };
  }
  return {
    icon: "",
    tooltip: t("import.unassigned"),
  };
}

function formatModDate(value) {
  if (!value) return "";
  const numeric = Number(value);
  const date = Number.isFinite(numeric)
    ? new Date(numeric < 10_000_000_000 ? numeric * 1000 : numeric)
    : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function buildManagerMetaRow(mod) {
  const metaRow = document.createElement("div");
  metaRow.className = "wb-card__meta-row";

  const sizeEl = document.createElement("div");
  sizeEl.className = "wb-card__meta-item";
  sizeEl.innerHTML = `<span class="material-symbols-rounded wb-card__meta-icon wb-card__meta-icon--primary" aria-hidden="true">folder_zip</span><span>${mod.fileSize > 0 ? formatBytes(mod.fileSize) : "--"}</span>`;
  metaRow.appendChild(sizeEl);

  const dateText = formatModDate(
    mod.installedAt || mod.addedAt || mod.lastPlayedAt,
  );
  if (dateText) {
    const dateEl = document.createElement("div");
    dateEl.className = "wb-card__meta-item wb-card__meta-date";
    dateEl.innerHTML = `<span class="material-symbols-rounded wb-card__meta-icon" aria-hidden="true">calendar_today</span><span>${dateText}</span>`;
    metaRow.appendChild(dateEl);
  }
  return metaRow;
}

function buildManagerActionButtons(mod, launchInfo, isUnassigned) {
  const actionsBar = document.createElement("div");
  actionsBar.className = "wb-card__manager-actions mod-manager-actions";

  const launchBtn = document.createElement("button");
  launchBtn.type = "button";
  launchBtn.className = "wb-card__play-btn mod-manager-launch-btn";
  launchBtn.dataset.launchKind = launchInfo.launchKind;
  launchBtn.dataset.modId = String(mod.id);
  launchBtn.dataset.engineId = String(launchInfo.launchEngineId);
  launchBtn.dataset.engineVersion = String(launchInfo.launchEngineVersion);
  launchBtn.dataset.launchLabel = launchInfo.launchLabel;
  launchBtn.dataset.modName = mod.name || "";
  launchBtn.setAttribute(
    "aria-label",
    `${launchInfo.launchLabel} ${mod.name || ""}`,
  );
  if (mod.hidden || isUnassigned) launchBtn.disabled = true;
  launchBtn.innerHTML = `<span class="material-symbols-rounded" aria-hidden="true">play_arrow</span><span>${launchInfo.launchLabel}</span>`;

  const visBtn = document.createElement("button");
  visBtn.type = "button";
  visBtn.className = `wb-card__icon-btn mod-action-btn mod-manager-vis-btn${mod.hidden ? "" : " is-visible"}`;
  visBtn.dataset.i18nAttr =
    "title:modManager.toggleVisibility,aria-label:modManager.toggleVisibility";
  visBtn.title = t("modManager.toggleVisibility");
  visBtn.setAttribute("aria-label", t("modManager.toggleVisibility"));
  visBtn.innerHTML = `<span class="material-symbols-rounded" aria-hidden="true">${mod.hidden ? "visibility_off" : "visibility"}</span>`;

  const folderBtn = document.createElement("button");
  folderBtn.type = "button";
  folderBtn.className = "wb-card__icon-btn mod-action-btn mod-manager-folder-btn";
  folderBtn.title = t("modManager.openFolder") !== "modManager.openFolder"
    ? t("modManager.openFolder")
    : "Open folder in File Explorer";
  folderBtn.setAttribute("aria-label", folderBtn.title);
  folderBtn.innerHTML =
    '<span class="material-symbols-rounded" aria-hidden="true">folder_open</span>';

  actionsBar.append(launchBtn, visBtn, folderBtn);
  return { actionsBar, launchBtn, visBtn, folderBtn };
}

function attachManagerCardMeta(mod, card, cardCtrl) {
  const gbId =
    mod.providerSource === "gamebanana" || !mod.providerSource
      ? mod.providerId || mod.id
      : null;
  if (!gbId) return;

  const loadMeta = () => {
    enrichGameBananaModMeta(gbId, (meta) => {
      if (!card.isConnected) return;
      if (meta.description) cardCtrl.setDescription(meta.description);
      if (meta.author || meta.authorAvatar) {
        cardCtrl.setAuthor(
          meta.author || mod.author,
          meta.authorAvatar || mod.authorAvatar,
        );
      }
    });
  };
  if (cardMetaObserver) {
    pendingCardMetaCallbacks.set(card, loadMeta);
    cardMetaObserver.observe(card);
  } else {
    loadMeta();
  }
}

function resolveManagerLaunchInfo(mod, isExecutable, engine) {
  return {
    launchKind: isExecutable ? "standalone" : "engine",
    launchEngineId: engine?.id || (isExecutable ? "" : mod.engineId || ""),
    launchEngineVersion:
      engine?.version || (isExecutable ? "" : mod.engineVersion || ""),
    launchLabel: "Play",
  };
}

function finalizeManagerCardElement(mod, cardCtrl, isUnassigned) {
  const { card } = cardCtrl;
  const tags = Array.isArray(mod.tags) ? mod.tags.map((tag) => `#${tag}`) : [];
  card.dataset.modId = String(mod.id);
  card.dataset.modSearch = [mod.name, ...tags]
    .filter(Boolean)
    .join(" ")
    .toLocaleLowerCase();
  card.classList.toggle("is-hidden", Boolean(mod.hidden));
  card.classList.toggle(
    "is-non-playable",
    mod.kind === "dependency" || mod.kind === "addon",
  );
  card.classList.toggle("is-unassigned", isUnassigned);
  card.classList.add("is-cover-loading");

  attachManagerCardMeta(mod, card, cardCtrl);
  loadModCardImage({
    mod,
    card,
    fetchDetails: (modId, options) =>
      modCatalogService.getDetailsForSource(
        {
          provider: mod.providerSource,
          id: mod.providerId,
          type: mod.providerType,
        },
        options,
        modId,
      ),
    applyDominantColor: (imageEl) => {
      cardCtrl.img.classList.add("is-loaded");
      card.querySelector(".wb-card__thumb-skeleton")?.setAttribute("hidden", "");
      if (imageEl?.src) cardCtrl.setHoverColorFromUrl(imageEl.src);
    },
  });
}

function createModManagerCard(mod, standaloneModIds, enginesById, onSelectMod) {
  const { isExecutable, hasEngine, engine } = getCardEngineContext(
    mod,
    standaloneModIds,
    enginesById,
  );
  const isUnassigned = !isExecutable && !hasEngine;
  const launchInfo = resolveManagerLaunchInfo(mod, isExecutable, engine);

  const footerWrap = document.createElement("div");
  footerWrap.className = "wb-card__footer-stack";
  const { actionsBar, launchBtn, visBtn, folderBtn } =
    buildManagerActionButtons(mod, launchInfo, isUnassigned);
  footerWrap.append(buildManagerMetaRow(mod), actionsBar);

  const notch = resolveManagerEngineNotch(mod, isExecutable, hasEngine, engine);
  const isBookmarked = modBookmarks.has({
    id: mod.originalId || mod.providerId || mod.id,
    source: mod.providerSource || "gamebanana",
  });
  const isFavorite = modFavorites.has(mod);

  const cardCtrl = createWeekboxCard({
    title: mod.name || "",
    description: mod.description || "",
    deferThumbnail: true,
    icon: notch.icon,
    iconTooltip: notch.tooltip,
    hasWarning: isUnassigned,
    warningTooltip: isUnassigned ? t("import.unassigned") : "",
    showNotch: true,
    isFavorite,
    isBookmarked,
    author: mod.author || "",
    authorAvatar: mod.authorAvatar || mod.userPfp || "",
    showAuthor: true,
    isDimmed: Boolean(mod.hidden),
    footerNode: footerWrap,
    className: "mod-manager-card",
    extraImgClass: "mod-manager-cover",
    onClick: () => onSelectMod?.(mod, isExecutable),
  });

  finalizeManagerCardElement(mod, cardCtrl, isUnassigned);

  return {
    card: cardCtrl.card,
    engine,
    isExecutable,
    launchAsStandalone: isExecutable,
    launchBtn,
    folderBtn,
    visBtn,
  };
}

function bindModManagerCardActions({
  context,
  mod,
  getAllMods,
  refreshLaunchButtons,
  refreshChangeButtons,
}) {
  const {
    card,
    engine,
    launchAsStandalone,
    launchBtn,
    folderBtn,
    visBtn,
  } = context;
  launchBtn.addEventListener("click", async () => {
    launchBtn.disabled = true;
    try {
      if (
        FS.getModLaunchState(mod, engine, launchAsStandalone) === "unavailable"
      ) {
        const engineInfo = FS.getEngineDetails(mod.engineId);
        void engineUpdateModal.missing({
          engineId: mod.engineId,
          name: getEngineLabel(
            mod.engineId,
            engineInfo?.name || t("engineUpdates.assignedEngine"),
          ),
          icon: engineInfo?.icon,
        });
        return;
      }
      await FS.toggleModLaunch(mod, engine, launchAsStandalone, () => {
        refreshLaunchButtons();
        refreshChangeButtons();
      });
    } catch (error) {
      console.error(error);
    } finally {
      launchBtn.disabled = false;
      refreshLaunchButtons();
      refreshChangeButtons();
    }
  });

  folderBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    const folderName = getModFolderName(mod);
    if (folderName && FS.modsPath && typeof Neutralino !== "undefined") {
      void Neutralino.os.open(`${FS.modsPath}/${folderName}`);
    }
  });

  visBtn.addEventListener("click", async () => {
    if (FS.isModLockedForChanges(mod, getAllMods())) return;
    visBtn.disabled = true;
    const isNowHidden = !mod.hidden;
    mod.hidden = isNowHidden;
    card.classList.toggle("is-hidden", isNowHidden);
    card.classList.toggle("wb-card--dimmed", isNowHidden);
    launchBtn.disabled = isNowHidden;
    visBtn.classList.toggle("is-visible", !isNowHidden);
    const visIcon = visBtn.querySelector(".material-symbols-rounded");
    if (visIcon) {
      visIcon.textContent = isNowHidden ? "visibility_off" : "visibility";
    }
    try {
      await FS.setModHidden(mod.id, isNowHidden);
      document.dispatchEvent(
        new CustomEvent("mods-updated", {
          detail: { source: "mod-manager", action: "hidden", modId: mod.id },
        }),
      );
    } catch {
      mod.hidden = !isNowHidden;
      card.classList.toggle("is-hidden", mod.hidden);
      card.classList.toggle("wb-card--dimmed", mod.hidden);
      launchBtn.disabled = mod.hidden;
      visBtn.classList.toggle("is-visible", !mod.hidden);
      if (visIcon) {
        visIcon.textContent = mod.hidden ? "visibility_off" : "visibility";
      }
    } finally {
      visBtn.disabled = false;
    }
  });
}

export const cardRenderer = {
  async renderCards(
    gridContainer,
    modsToRender,
    allMods,
    standaloneMods,
    installedEngines,
    onModDeleted,
    onSettingsSaved,
  ) {
    const standaloneModIds = new Set(standaloneMods.map((m) => String(m.id)));
    let modsById = new Map(allMods.map((mod) => [String(mod.id), mod]));
    const enginesById = new Map();
    for (const engine of installedEngines) {
      if (!enginesById.has(engine.id)) enginesById.set(engine.id, []);
      enginesById.get(engine.id).push(engine);
    }
    let currentAllMods = allMods;

    const refreshLaunchButtons = () => {
      gridContainer
        .querySelectorAll(".mod-manager-launch-btn")
        .forEach((button) => {
          const isStandalone = button.dataset.launchKind === "standalone";
          const engine = isStandalone
            ? null
            : {
                id: button.dataset.engineId,
                version: button.dataset.engineVersion,
              };
          const state = FS.getModLaunchState(
            { id: button.dataset.modId },
            engine,
            isStandalone,
          );
          syncLaunchButton(button, state, modManagerTemplates);
        });
    };

    const refreshChangeButtons = () => {
      gridContainer.querySelectorAll(".mod-manager-card").forEach((card) => {
        const mod = modsById.get(card.dataset.modId);

        if (!mod) return;
        const locked = FS.isModLockedForChanges(mod, currentAllMods);
        const message = t("modManager.closeEngineBeforeChange");
        const visibilityBtn = card.querySelector(".mod-manager-vis-btn");
        if (!visibilityBtn) return;
        visibilityBtn.disabled = locked;
        visibilityBtn.title = locked
          ? message
          : t("modManager.toggleVisibility");
        visibilityBtn.setAttribute("aria-label", visibilityBtn.title);
      });
    };

    let removeProcessExitListener = () => {};
    const onProcessExit = () => {
      if (!gridContainer.isConnected) {
        removeProcessExitListener();
        return;
      }
      refreshLaunchButtons();
      refreshChangeButtons();
    };
    removeProcessExitListener = replaceProcessExitListener(
      gridContainer.parentElement,
      onProcessExit,
    );
    const scrollRoot = gridContainer.closest(".mod-manager-body");
    gridContainer.setAttribute("role", "list");
    const topSpacer = createSpacer("mod-manager-virtual-spacer");
    const bottomSpacer = createSpacer("mod-manager-virtual-spacer");
    const measuredRows = new Map();
    let items = [...modsToRender];
    let active = true;
    let destroyed = false;
    let scheduledFrame = 0;
    let itemsRevision = 0;
    let renderedKey = "";
    const invalidatedIds = new Set();
    let columnCount = getColumnCount(gridContainer);
    const rowKey = (rowIndex) =>
      items
        .slice(rowIndex * columnCount, (rowIndex + 1) * columnCount)
        .map((mod) => String(mod.id))
        .join("|");
    let rowIndexByKey = new Map();
    const createMetrics = () => {
      const rowCount = Math.ceil(items.length / columnCount);
      rowIndexByKey = new Map();
      const heights = Array.from({ length: rowCount }, (_, row) => {
        const key = rowKey(row);
        rowIndexByKey.set(key, row);
        return measuredRows.get(key) || 340;
      });
      return createVirtualGridMetrics(heights);
    };
    let virtualMetrics = createMetrics();

    const rowHeight = (rowIndex) => measuredRows.get(rowKey(rowIndex)) || 340;
    const offsetForRow = (endRow) => virtualMetrics.prefix(endRow);
    const syncCardPosition = (card, index) => {
      card.dataset.virtualIndex = String(index);
      card.setAttribute("role", "listitem");
      card.setAttribute("aria-posinset", String(index + 1));
      card.setAttribute("aria-setsize", String(items.length));
    };

    const makeCard = (mod, index) => {
      const context = createModManagerCard(
        mod,
        standaloneModIds,
        enginesById,
        (selectedMod, isExe) =>
          modModal.openInstalled(selectedMod, {
            isExecutable: isExe,
            installedEngines,
            onUpdated: onSettingsSaved,
          }),
      );
      bindModManagerCardActions({
        context,
        mod,
        getAllMods: () => currentAllMods,
        refreshLaunchButtons,
        refreshChangeButtons,
      });
      if (index < 8)
        context.card.style.setProperty("--card-index", String(index));
      else context.card.classList.add("mod-manager-card--no-enter");
      syncCardPosition(context.card, index);
      return context.card;
    };

    const measureVisibleRows = (firstRow) => {
      const cards = [
        ...gridContainer.querySelectorAll(
          ".mod-manager-card:not(.mod-manager-installing-card)",
        ),
      ];
      let changed = false;
      for (let offset = 0; offset < cards.length; offset += columnCount) {
        const rowIndex = firstRow + Math.floor(offset / columnCount);
        const key = rowKey(rowIndex);
        const height = Math.max(
          ...cards
            .slice(offset, offset + columnCount)
            .map((card) => card.getBoundingClientRect().height),
        );
        const gap =
          Number.parseFloat(getComputedStyle(gridContainer).rowGap) || 0;
        const measured = height + gap;
        if (height && Math.abs((measuredRows.get(key) || 340) - measured) > 1) {
          measuredRows.delete(key);
          measuredRows.set(key, measured);
          virtualMetrics.setHeight(rowIndex, measured);
          while (measuredRows.size > MAX_MEASURED_GRID_ROWS) {
            const oldestKey = measuredRows.keys().next().value;
            measuredRows.delete(oldestKey);
            const oldestRow = rowIndexByKey.get(oldestKey);
            if (oldestRow !== undefined)
              virtualMetrics.setHeight(oldestRow, 340);
          }
          changed = true;
        }
      }
      return changed;
    };

    const renderWindow = () => {
      if (destroyed || !active || !gridContainer.isConnected || !scrollRoot)
        return;
      const nextColumnCount = getColumnCount(gridContainer);
      if (nextColumnCount !== columnCount) {
        columnCount = nextColumnCount;
        measuredRows.clear();
        virtualMetrics = createMetrics();
      }
      const range = getVirtualGridRange({
        itemCount: items.length,
        columns: columnCount,
        scrollTop: scrollRoot.scrollTop,
        viewportHeight: scrollRoot.clientHeight,
        rowHeight,
        metrics: virtualMetrics,
      });
      const { firstRow, firstIndex, lastIndex } = range;
      const key = `${itemsRevision}:${columnCount}:${firstIndex}:${lastIndex}`;
      if (renderedKey === key) {
        if (measureVisibleRows(firstRow)) {
          const gap =
            Number.parseFloat(getComputedStyle(gridContainer).rowGap) || 0;
          topSpacer.style.height = `${Math.max(0, range.topHeight - gap)}px`;
          bottomSpacer.style.height = `${Math.max(0, range.bottomHeight - gap)}px`;
        }
        return;
      }
      renderedKey = key;
      const pendingCards = [
        ...gridContainer.querySelectorAll(".mod-manager-installing-card"),
      ];
      const reusableCards = new Map(
        [
          ...gridContainer.querySelectorAll(
            ".mod-manager-card:not(.mod-manager-installing-card)",
          ),
        ].map((card) => [card.dataset.modId, card]),
      );
      const gap =
        Number.parseFloat(getComputedStyle(gridContainer).rowGap) || 0;
      topSpacer.style.height = `${Math.max(0, range.topHeight - gap)}px`;
      bottomSpacer.style.height = `${Math.max(0, range.bottomHeight - gap)}px`;
      const windowCards = [];
      for (let index = firstIndex; index < lastIndex; index += 1) {
        const mod = items[index];
        const modId = String(mod.id);
        const card = reusableCards.get(modId);
        if (card && !invalidatedIds.has(modId)) {
          syncCardPosition(card, index);
          windowCards.push(card);
        } else {
          windowCards.push(makeCard(mod, index));
        }
      }
      syncGridChildren(gridContainer, [
        topSpacer,
        ...windowCards,
        bottomSpacer,
        ...pendingCards,
      ]);
      invalidatedIds.clear();
      i18n.apply(gridContainer);
      refreshLaunchButtons();
      refreshChangeButtons();
      if (measureVisibleRows(firstRow)) {
        const measuredRange = getVirtualGridRange({
          itemCount: items.length,
          columns: columnCount,
          scrollTop: scrollRoot.scrollTop,
          viewportHeight: scrollRoot.clientHeight,
          rowHeight,
          metrics: virtualMetrics,
        });
        topSpacer.style.height = `${Math.max(0, measuredRange.topHeight - gap)}px`;
        bottomSpacer.style.height = `${Math.max(0, measuredRange.bottomHeight - gap)}px`;
        if (
          measuredRange.firstIndex !== firstIndex ||
          measuredRange.lastIndex !== lastIndex
        ) {
          scheduleRender();
        }
      }
    };

    const scheduleRender = () => {
      if (scheduledFrame || destroyed) return;
      scheduledFrame = requestAnimationFrame(() => {
        scheduledFrame = 0;
        renderWindow();
      });
    };
    const onScroll = () => scheduleRender();
    const onGridKeyDown = (event) => {
      if (event.key !== "Tab") return;
      const card = event.target.closest(
        ".mod-manager-card:not(.mod-manager-installing-card)",
      );
      if (!card) return;
      const focusable = [
        ...card.querySelectorAll(
          'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ];
      if (!focusable.length) return;
      const isBoundary = event.shiftKey
        ? event.target === focusable[0] &&
          Number(card.dataset.virtualIndex) === firstRenderedIndex()
        : event.target === focusable.at(-1) &&
          Number(card.dataset.virtualIndex) === lastRenderedIndex();
      if (!isBoundary) return;
      const currentIndex = Number(card.dataset.virtualIndex);
      const nextIndex = currentIndex + (event.shiftKey ? -1 : 1);
      if (nextIndex < 0 || nextIndex >= items.length) return;
      event.preventDefault();
      const targetRow = Math.floor(nextIndex / columnCount);
      scrollRoot.scrollTop = offsetForRow(targetRow);
      renderWindow();
      requestAnimationFrame(() => {
        const targetCard = [
          ...gridContainer.querySelectorAll(
            ".mod-manager-card:not(.mod-manager-installing-card)",
          ),
        ].find(
          (candidate) => Number(candidate.dataset.virtualIndex) === nextIndex,
        );
        const targetFocusable = targetCard?.querySelectorAll(
          'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        const destination = event.shiftKey
          ? targetFocusable?.[targetFocusable.length - 1]
          : targetFocusable?.[0];
        destination?.focus();
      });
    };
    const firstRenderedIndex = () =>
      Number(
        gridContainer.querySelector(
          ".mod-manager-card:not(.mod-manager-installing-card)",
        )?.dataset.virtualIndex ?? -1,
      );
    const lastRenderedIndex = () => {
      const cards = gridContainer.querySelectorAll(
        ".mod-manager-card:not(.mod-manager-installing-card)",
      );
      return Number(cards[cards.length - 1]?.dataset.virtualIndex ?? -1);
    };
    scrollRoot?.addEventListener("scroll", onScroll, { passive: true });
    gridContainer.addEventListener("keydown", onGridKeyDown);
    const resizeObserver =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(scheduleRender)
        : null;
    resizeObserver?.observe(scrollRoot);
    resizeObserver?.observe(gridContainer);

    const renderer = {
      setItems(nextItems) {
        if (
          items.length === nextItems.length &&
          items.every((mod, index) => mod === nextItems[index])
        ) {
          return;
        }
        const previousById = new Map(items.map((mod) => [String(mod.id), mod]));
        for (const mod of nextItems) {
          const id = String(mod.id);
          if (previousById.has(id) && previousById.get(id) !== mod) {
            invalidatedIds.add(id);
          }
        }
        items = [...nextItems];
        itemsRevision += 1;
        virtualMetrics = createMetrics();
        renderedKey = "";
        scheduleRender();
      },
      setAllMods(nextAllMods) {
        currentAllMods = nextAllMods;
        modsById = new Map(nextAllMods.map((mod) => [String(mod.id), mod]));
        refreshChangeButtons();
      },
      refreshLayout() {
        measuredRows.clear();
        virtualMetrics = createMetrics();
        renderedKey = "";
        scheduleRender();
      },
      setActive(nextActive) {
        active = nextActive;
        if (active) scheduleRender();
      },
      destroy() {
        destroyed = true;
        if (scheduledFrame) cancelAnimationFrame(scheduledFrame);
        scrollRoot?.removeEventListener("scroll", onScroll);
        gridContainer.removeEventListener("keydown", onGridKeyDown);
        resizeObserver?.disconnect();
        removeProcessExitListener();
      },
    };

    renderWindow();
    return renderer;
  },
};
