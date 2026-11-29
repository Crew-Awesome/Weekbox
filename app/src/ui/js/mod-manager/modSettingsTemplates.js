import { FS } from "../../../backend/services/filesystem/index.js";
import { t } from "../i18n/index.js";

export function escapeHtml(value) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function getGameBananaSource(mod) {
  if (mod?.gameBananaId) {
    return {
      type: mod.gameBananaType === "tool" ? "tool" : "mod",
      id: String(mod.gameBananaId),
    };
  }
  const match = String(mod?.id || "").match(/^(?:(mod|tool):)?(\d+)$/);
  if (!match) return null;
  return { type: match[1] || "mod", id: match[2] };
}

export function loadingContent() {
  return `
    <div class="mod-settings-modal mod-settings-loading" role="status">
      <m3e-loading-indicator
        class="weekbox-hourglass"
        variant="uncontained"
        style="--m3e-loading-indicator-container-size: 28px; --m3e-loading-indicator-active-indicator-size: 22px;"
        aria-hidden="true"
      ></m3e-loading-indicator>
      <span>${t("modSettings.loading")}</span>
    </div>`;
}

function renderTagsField(readOnly, tagSuggestions) {
  return `
          <label class="mod-settings-tags-field">
            <span>${t("modSettings.tags")}</span>
            <div class="mod-settings-tag-editor">
              <span class="mod-settings-tag-pills"></span>
              <input class="mod-settings-tag-input" placeholder="${escapeHtml(t("modSettings.tagPlaceholder"))}" ${readOnly ? "disabled" : ""}>
            </div>
            <div class="mod-settings-tag-suggestions" hidden>
              ${tagSuggestions.map((tag) => `<button type="button" data-tag="${escapeHtml(tag)}">#${escapeHtml(tag)}</button>`).join("")}
            </div>
          </label>`;
}

function renderEngineSection({
  hasEngine,
  isExecutable,
  controlsDisabled,
  tagsField,
}) {
  if (isExecutable) {
    return `
          <div class="mod-settings-engine mod-settings-executable-type">
            <div>
              <span>${t("modManager.type")}</span>
              <div class="mod-settings-executable-value"><img src="assets/icons/exe.png" alt=""><span>${t("home.executables")}</span></div>
            </div>
            ${tagsField}
          </div>`;
  }
  return `<div class="mod-settings-engine ${hasEngine ? "has-version" : ""}" ${controlsDisabled ? 'aria-disabled="true"' : ""}>
          <label class="mod-settings-type-field">${t("modManager.type")}
            <span class="mod-settings-dropdown">
              <button type="button" class="mod-settings-dropdown-trigger mod-settings-type-trigger" aria-haspopup="listbox" aria-expanded="false" ${controlsDisabled}>
                <span class="mod-settings-select-icon"><i class="fa-solid fa-layer-group" aria-hidden="true"></i></span>
                <span class="mod-settings-type-selected"></span><i class="fa-solid fa-chevron-down mod-settings-select-chevron" aria-hidden="true"></i>
              </button>
              <div class="mod-settings-dropdown-menu mod-settings-type-menu" role="listbox" aria-label="${t("modManager.type")}" hidden></div>
              <select class="mod-settings-type" hidden></select>
            </span>
          </label>
          <label class="mod-settings-engine-field">${t("common.engine")}
            <span class="mod-settings-dropdown">
              <button type="button" class="mod-settings-dropdown-trigger mod-settings-engine-trigger" aria-haspopup="listbox" aria-expanded="false" ${controlsDisabled}>
                <span class="mod-settings-select-icon mod-settings-engine-icon"><i class="fa-solid fa-question-circle" aria-hidden="true"></i></span>
                <span class="mod-settings-engine-selected">${t("import.unassigned")}</span><i class="fa-solid fa-chevron-down mod-settings-select-chevron" aria-hidden="true"></i>
              </button>
              <div class="mod-settings-dropdown-menu mod-settings-engine-menu" role="listbox" aria-label="${t("common.engine")}" hidden></div>
              <select class="mod-settings-engine-select" hidden></select>
            </span>
          </label>
          <label class="mod-settings-version-field" ${!hasEngine ? "hidden" : ""}>${t("common.version")}
            <span class="mod-settings-dropdown">
              <button type="button" class="mod-settings-dropdown-trigger mod-settings-version-trigger" aria-haspopup="listbox" aria-expanded="false" ${controlsDisabled}>
                <span class="mod-settings-select-icon"><i class="fa-solid fa-code-branch" aria-hidden="true"></i></span>
                <span class="mod-settings-version-selected"></span><i class="fa-solid fa-chevron-down mod-settings-select-chevron" aria-hidden="true"></i>
              </button>
              <div class="mod-settings-dropdown-menu mod-settings-version-menu" role="listbox" aria-label="${t("common.version")}" hidden></div>
              <select class="mod-settings-version-select" hidden></select>
            </span>
          </label>
          ${tagsField}
        </div>`;
}

function renderSettingsFooter({
  canReset,
  readOnly,
  resetTitle,
  isDependency,
}) {
  const resetDisabled =
    canReset && !readOnly
      ? ""
      : `disabled title="${escapeHtml(readOnly ? t("modSettings.closeEngineToChangeShort") : resetTitle)}"`;
  return `<footer class="mod-settings-footer">
        <button type="button" class="mod-settings-reset" ${resetDisabled}>${t("modSettings.resetChanges")}</button>
        ${isDependency ? `<button type="button" class="mod-settings-move-to-mods" ${readOnly ? "disabled" : ""}>${t("modSettings.moveToMods")}</button>` : ""}
        <span class="mod-settings-status" role="status"></span>
        <button type="button" class="mod-settings-cancel">${t("common.cancel")}</button>
        <button type="submit" class="mod-settings-save" ${readOnly ? "disabled" : ""}>${t("common.save")}</button>
      </footer>`;
}

function renderIdentitySection({ localCover, readOnly, isDependency }) {
  return `<aside class="mod-settings-sidebar">
          <label class="mod-settings-cover-picker" title="${readOnly ? t("modSettings.changesUnavailable") : t("modSettings.changeCoverImage")}">
            <img class="mod-settings-cover" src="${escapeHtml(localCover || "assets/img/placeholder-mini.jpg")}" alt="${t("modSettings.currentCover")}">
            <span><i class="fa-solid fa-image" aria-hidden="true"></i> ${t("modSettings.changeImage")}</span>
            <input class="mod-settings-file" type="file" accept="image/*" ${readOnly ? "disabled" : ""}>
          </label>
          <button type="button" class="mod-settings-open-folder"><i class="fa-solid fa-folder-open" aria-hidden="true"></i> ${t(isDependency ? "modSettings.openDependencyFolder" : "modSettings.openModFolder")}</button>
        </aside>`;
}

function renderIdentityHeader({ mod, readOnly }) {
  return `<div class="mod-settings-identity-header">
          <input class="mod-settings-name" aria-label="${t("import.modName")}" value="${escapeHtml(mod.name)}" maxlength="120" required ${readOnly ? "disabled" : ""}>
        </div>`;
}

export function settingsContent({
  mod,
  localCover,
  controlsDisabled,
  canReset,
  resetTitle,
  isDependency,
  isExecutable,
  readOnly,
  fileLocked = false,
  tagSuggestions = [],
}) {
  const hasEngine = Boolean(
    !isExecutable &&
    mod.engineId &&
    mod.engineId !== "executable" &&
    FS.getEngineDetails(mod.engineId),
  );
  const tagsField = renderTagsField(readOnly, tagSuggestions);
  return `
    <form class="mod-settings-modal mod-settings-modal--editor">
      <header class="mod-settings-header">
        <h2 id="mod-settings-title">${isDependency ? t("modSettings.dependencySettings") : t("modSettings.settings")}</h2>
        <div class="mod-settings-header-actions">
          <button type="button" class="mod-settings-close" aria-label="${t("common.close")} ${isDependency ? t("modSettings.dependencySettings") : t("modSettings.settings")}"><i class="fa-solid fa-xmark"></i></button>
        </div>
      </header>
      <div class="mod-settings-body">
        ${renderIdentitySection({ localCover, readOnly, isDependency })}
        <main class="mod-settings-main">
        ${renderIdentityHeader({ mod, readOnly })}
          <section class="mod-settings-section mod-settings-general">
            ${renderEngineSection({
              hasEngine,
              isExecutable,
              controlsDisabled,
              tagsField,
            })}
            ${!isExecutable && mod.engineLocked ? `<p class="mod-settings-note">${t("modSettings.lockedToPsychOnline")}</p>` : ""}
            ${readOnly ? `<p class="mod-settings-note">${t("modSettings.closeEngineToChange")}</p>` : ""}
          </section>
          <section class="mod-settings-section mod-settings-sources">
            <div class="mod-settings-source-actions">
              ${isExecutable ? `<button type="button" class="mod-settings-convert-engine" ${readOnly || fileLocked ? "disabled" : ""}><i class="fa-solid fa-arrows-rotate" aria-hidden="true"></i> ${t("engineManager.convertExecutable")}</button>` : ""}
              <button type="button" class="mod-settings-import-provider" ${readOnly || fileLocked ? "disabled" : ""}><i class="fa-solid fa-link" aria-hidden="true"></i> ${t("import.importProvider")}</button>
            </div>
          </section>
        </main>
      </div>
      ${renderSettingsFooter({ canReset, readOnly, resetTitle, isDependency })}
    </form>`;
}
