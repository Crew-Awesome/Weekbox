import { ENGINE_DETAILS } from "../../../../backend/config/engines.config.js";
import { FS } from "../../../../backend/services/filesystem/index.js";
import { errorHandler } from "../../errors/errorHandler.js";
import {
  activateCheckoutDialog,
  deactivateCheckoutDialog,
} from "./dialogFocus.js";
import { enhanceContentLinks } from "../../contentLinks.js";
import { setModalBackdrop } from "./modalBackdrop.js";
import { modModal } from "./index.js";
import { renderModalContributors } from "./contributorsRenderer.js";
import { homeCarousel } from "../carousel.js";
import { getEngineLabel, i18n, t } from "../../i18n/index.js";
import { modBookmarks } from "../../../../backend/core/state/mod-bookmarks.service.js";
import { modFavorites } from "../../../../backend/core/state/mod-favorites.service.js";
import { sanitizeReleaseDom } from "../../engines/releaseNotes.js";
import {
  formatExactDate,
  formatLongTimeAgo,
} from "../../../../backend/utils/formatters.js";
import { resetInstalledModControls } from "./installedModEditor.js";

const WEEKBOX_AVATAR = "assets/icons/launcher-icon.png";
const MODAL_OPEN_GUARD_MS = 350;
const modalHideTimers = new WeakMap();
const modalShowFrames = new WeakMap();

function safeExternalUrl(value) {
  try {
    const rawUrl = String(value || "").trim();
    if (!/^https?:\/\//i.test(rawUrl)) return "";
    const url = new URL(rawUrl);
    return url.protocol === "https:" || url.protocol === "http:"
      ? url.href
      : "";
  } catch {
    return "";
  }
}

function isFallbackAvatar(url) {
  return (
    !url ||
    /(?:static\/img\/defaults\/avatar\.gif|(?:assets\/)?img\/placeholder-mini\.jpg)/i.test(
      url,
    )
  );
}

function setAvatarImage(image, url) {
  const fallback = isFallbackAvatar(url);
  image.classList.toggle("is-weekbox-avatar", fallback);
  image.src = fallback ? WEEKBOX_AVATAR : url;
  image.onerror = () => {
    image.onerror = null;
    image.classList.add("is-weekbox-avatar");
    image.src = WEEKBOX_AVATAR;
  };
}

function setModalDownloadButton(
  button,
  iconName,
  text,
  {
    disabled = false,
    variant = "filled",
    subtitle = "",
    showTrailing = false,
    filledIcon = true,
  } = {},
) {
  if (!button) return;
  button.disabled = disabled;
  button.toggleAttribute("disabled", disabled);
  button.setAttribute("variant", variant);
  const iconEl = document.getElementById("modal-download-btn-icon");
  const labelEl = document.getElementById("modal-download-btn-label");
  const subEl = document.getElementById("modal-download-btn-sub");
  const trailingEl = document.getElementById("modal-download-btn-trailing");
  if (iconEl) {
    iconEl.textContent = iconName;
    iconEl.classList.toggle("filled", filledIcon);
    iconEl.classList.toggle("mdm-spin", iconName === "progress_activity");
  }
  if (labelEl) labelEl.textContent = text;
  if (subEl) {
    subEl.textContent = subtitle;
    subEl.hidden = !subtitle;
  }
  if (trailingEl) {
    trailingEl.hidden = !showTrailing;
  }
}

function setModalTab(tabName = "description") {
  const modal = document.getElementById("mod-modal");
  if (!modal) return;
  modal.querySelectorAll(".modal-tab").forEach((tab) => {
    const selected = tab.dataset.modalTab === tabName;
    tab.classList.toggle("is-active", selected);
    tab.toggleAttribute("selected", selected);
    if ("selected" in tab) tab.selected = selected;
    tab.setAttribute("aria-selected", String(selected));
  });
  modal.querySelectorAll(".modal-tab-panel").forEach((panel) => {
    const selected = panel.dataset.modalPanel === tabName;
    panel.hidden = !selected;
    panel.classList.toggle("is-active", selected);
  });
}

function bindModalTabs(modal) {
  modal.querySelectorAll(".modal-tab").forEach((tab) => {
    tab.onclick = () => {
      const targetTab = tab.dataset.modalTab;
      setModalTab(targetTab);
      requestAnimationFrame(() => setModalTab(targetTab));
    };
  });
  const overflow = modal.querySelector("#modal-info-overflow");
  const stickyHeader = modal.querySelector("#modal-sticky-header");
  if (overflow && stickyHeader && !overflow.dataset.stickyBound) {
    overflow.dataset.stickyBound = "true";
    overflow.addEventListener(
      "scroll",
      () => {
        const top = overflow.scrollTop;
        const isScrolled = stickyHeader.classList.contains("is-scrolled");
        if (!isScrolled && top > 140) {
          stickyHeader.classList.add("is-scrolled");
        } else if (isScrolled && top < 40) {
          stickyHeader.classList.remove("is-scrolled");
        }
      },
      { passive: true },
    );
  }
}

async function ensureModal(onClose, onProfileBack) {
  if (!document.getElementById("mod-modal")) {
    const tpl = document.getElementById("tpl-modal");
    if (!tpl) throw new Error("Could not load mod modal");
    document.body.appendChild(tpl.content.cloneNode(true));
  }
  if (!document.getElementById("mod-profile-modal")) {
    const tpl = document.getElementById("tpl-profile-modal");
    if (!tpl) throw new Error("Could not load profile modal");
    document.body.appendChild(tpl.content.cloneNode(true));
  }
  const modal = document.getElementById("mod-modal");
  const profileModal = document.getElementById("mod-profile-modal");
  bindModalTabs(modal);
  [modal, profileModal].forEach((element) => {
    i18n.apply(element);
    element.querySelectorAll(".modal-close-btn").forEach((closeBtn) => {
      closeBtn.onclick = onClose;
    });
    element.onclick = (event) => {
      if (
        event.target === element &&
        performance.now() >= Number(element.dataset.openingGuardUntil || 0)
      ) {
        onClose();
      }
    };
  });
  const profileBack = profileModal.querySelector("#modal-profile-back");
  if (profileBack) profileBack.onclick = onProfileBack;
}

function showModal(modalId = "mod-modal") {
  homeCarousel.stopAutoSlide();
  const modal = document.getElementById(modalId);
  const hideTimer = modalHideTimers.get(modal);
  if (hideTimer) {
    clearTimeout(hideTimer);
    modalHideTimers.delete(modal);
  }
  const showFrame = modalShowFrames.get(modal);
  if (showFrame) {
    cancelAnimationFrame(showFrame);
    modalShowFrames.delete(modal);
  }
  const otherModalId =
    modalId === "mod-modal" ? "mod-profile-modal" : "mod-modal";
  const otherModal = document.getElementById(otherModalId);
  if (otherModal) {
    deactivateCheckoutDialog(otherModal, false);
    otherModal.classList.remove("show");
    otherModal.style.display = "none";
  }
  modal.dataset.openingGuardUntil = String(
    performance.now() + MODAL_OPEN_GUARD_MS,
  );
  modal.style.display = "flex";
  const frame = requestAnimationFrame(() => {
    modalShowFrames.delete(modal);
    modal.classList.add("show");
    const activeView = modal.querySelector(".modal-content");
    activateCheckoutDialog(
      modal,
      activeView,
      activeView?.querySelector(".modal-close-btn"),
      () => activeView?.querySelector(".modal-close-btn")?.click(),
    );
  });
  modalShowFrames.set(modal, frame);
}

function hideModal(modalId = "mod-modal", onHidden) {
  homeCarousel.startAutoSlide();
  const modal = document.getElementById(modalId);
  if (!modal) return;
  const showFrame = modalShowFrames.get(modal);
  if (showFrame) {
    cancelAnimationFrame(showFrame);
    modalShowFrames.delete(modal);
  }
  const hideTimer = modalHideTimers.get(modal);
  if (hideTimer) clearTimeout(hideTimer);
  deactivateCheckoutDialog(modal);
  modal.classList.remove("show");
  const nextHideTimer = setTimeout(() => {
    modal.style.display = "none";
    modalHideTimers.delete(modal);
    onHidden?.();
  }, 260);
  modalHideTimers.set(modal, nextHideTimer);
}

function resetModalAuthorAndActions() {
  const authorAvatar = document.getElementById("modal-author-avatar");
  const authorAvatarFallback = document.getElementById(
    "modal-author-avatar-fallback",
  );
  if (authorAvatar) {
    authorAvatar.hidden = true;
    authorAvatar.removeAttribute("src");
  }
  if (authorAvatarFallback) authorAvatarFallback.hidden = false;
  const authorRow = document.getElementById("modal-author-row");
  if (authorRow) authorRow.hidden = false;
  const authorEl = document.getElementById("modal-author");
  if (authorEl) {
    authorEl.parentElement?.querySelector(".mod-wip-badge--modal")?.remove();
    authorEl.hidden = false;
    authorEl.disabled = true;
    authorEl.onclick = null;
  }
  const gameBananaLink = document.getElementById("modal-gamebanana-link");
  if (gameBananaLink) {
    gameBananaLink.onclick = null;
    gameBananaLink.hidden = true;
    gameBananaLink.setAttribute("aria-label", t("home.openOnGameBanana"));
    gameBananaLink.title = t("home.openOnGameBanana");
  }
  const button = document.getElementById("modal-download-btn");
  if (button) {
    button.onclick = null;
    setModalDownloadButton(button, "download", t("common.download"), {
      disabled: true,
      variant: "filled",
    });
  }
  const bookmarkButton = document.getElementById("modal-bookmark-btn");
  if (bookmarkButton) {
    bookmarkButton.onclick = null;
    bookmarkButton.disabled = true;
    bookmarkButton.toggleAttribute("disabled", true);
    bookmarkButton.setAttribute("aria-pressed", "false");
    bookmarkButton.setAttribute("aria-label", t("modModal.addBookmark"));
    bookmarkButton.title = t("modModal.addBookmark");
  }
  const favoriteButton = document.getElementById("modal-favorite-btn");
  if (favoriteButton) {
    favoriteButton.onclick = null;
    favoriteButton.disabled = true;
    favoriteButton.toggleAttribute("disabled", true);
    favoriteButton.setAttribute("aria-pressed", "false");
    favoriteButton.setAttribute("aria-label", "Add to favorites");
    favoriteButton.title = "Add to favorites";
  }
  const uninstallButton = document.getElementById("modal-uninstall-btn");
  if (uninstallButton) {
    uninstallButton.onclick = null;
    uninstallButton.hidden = true;
    uninstallButton.disabled = false;
  }
  const engineBadge = document.getElementById("modal-engine-badge");
  if (engineBadge) engineBadge.hidden = true;
  const engineName = document.getElementById("modal-engine-name");
  if (engineName) engineName.textContent = "";
}

function resetModal() {
  setModalBackdrop(document.getElementById("mod-modal"), "");
  setModalInfoLoading(true);
  setModalTab("description");
  const overflow = document.getElementById("modal-info-overflow");
  if (overflow) overflow.scrollTop = 0;
  document
    .getElementById("modal-sticky-header")
    ?.classList.remove("is-scrolled");
  [
    "modal-title",
    "modal-author",
    "modal-description",
    "modal-carousel-caption-title",
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.textContent = "";
  });
  [
    "modal-time",
    "modal-modified-time",
    "modal-updated-time",
    "modal-installed-time",
    "modal-likes",
    "modal-views",
    "modal-filesize",
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.textContent = "--";
  });
  ["modal-modified-date", "modal-updated-date"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.hidden = false;
  });
  [
    "modal-category-row",
    "modal-rating-row",
    "modal-date-pills-wrap",
    "modal-hdr-submitted",
    "modal-hdr-updated",
    "modal-hdr-installed",
    "modal-installed-date",
    "modal-header-divider",
    "modal-thumbs-dock",
    "modal-downloads-section",
    "modal-external-page-link",
    "modal-requirements-section",
  ].forEach((id) => {
    const row = document.getElementById(id);
    if (row) row.hidden = true;
  });
  [
    "modal-downloads-list",
    "modal-credit-groups",
    "modal-requirements",
    "modal-thumbnails",
  ].forEach((id) => {
    document.getElementById(id)?.replaceChildren();
  });
  const idValue = document.getElementById("modal-id-value");
  if (idValue) idValue.textContent = "#--";
  const mainCarousel = document.getElementById("modal-main-carousel");
  if (mainCarousel) {
    mainCarousel.replaceChildren();
    mainCarousel.selectedIndex = 0;
  }
  const creditEmpty = document.getElementById("modal-no-credits");
  if (creditEmpty) creditEmpty.hidden = false;
  const viewsIcon = document.getElementById("modal-views-icon");
  if (viewsIcon) viewsIcon.textContent = "visibility";
  const progressBar = document.getElementById("modal-progress-bar");
  if (progressBar) {
    progressBar.style.transition = "none";
    progressBar.style.width = "0%";
  }
  resetModalAuthorAndActions();
  resetInstalledModControls();
}

function updateBookmarkButton(data) {
  const button = document.getElementById("modal-bookmark-btn");
  if (!button) return;
  const saved = modBookmarks.has(data);
  const label = t(saved ? "modModal.removeBookmark" : "modModal.addBookmark");
  const disabled = !data?.id;
  button.disabled = disabled;
  button.toggleAttribute("disabled", disabled);
  button.setAttribute("aria-pressed", String(saved));
  button.setAttribute("aria-label", label);
  button.title = label;
  button.onclick = () => {
    void modBookmarks.toggle(data).then(() => updateBookmarkButton(data));
  };
}

function updateFavoriteButton(data) {
  const button = document.getElementById("modal-favorite-btn");
  if (!button) return;
  const saved = modFavorites.has(data);
  const label = saved ? "Remove from favorites" : "Add to favorites";
  const disabled = !data?.id;
  button.disabled = disabled;
  button.toggleAttribute("disabled", disabled);
  button.setAttribute("aria-pressed", String(saved));
  button.setAttribute("aria-label", label);
  button.title = label;
  button.onclick = () => {
    modFavorites.toggle(data);
    updateFavoriteButton(data);
  };
}

function setModalInfoLoading(loading, loaderId = "modal-info-loader") {
  const loader = document.getElementById(loaderId);
  if (loader) loader.hidden = !loading;
}

function linkifyDescriptionUrls(content) {
  const textNodes = [];
  const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const textNode = walker.currentNode;
    if (
      !textNode.parentElement?.closest("a, button, code, pre, script, style")
    ) {
      textNodes.push(textNode);
    }
  }
  const urlPattern = /https?:\/\/[^\s<>"']+/gi;
  textNodes.forEach((textNode) => {
    const matches = [...textNode.textContent.matchAll(urlPattern)];
    if (!matches.length) return;
    const fragment = document.createDocumentFragment();
    let cursor = 0;
    matches.forEach((match) => {
      const index = match.index || 0;
      const rawUrl = match[0];
      const url = rawUrl.replace(/[),.!?;:]+$/g, "");
      if (!url) return;
      fragment.append(textNode.textContent.slice(cursor, index));
      const link = document.createElement("a");
      link.href = url;
      link.textContent = url;
      fragment.append(link);
      cursor = index + url.length;
    });
    fragment.append(textNode.textContent.slice(cursor));
    textNode.replaceWith(fragment);
  });
}

function updateWipBadge(data) {
  const author = document.getElementById("modal-author");
  if (!author?.parentElement) return;
  author.parentElement.querySelector(".mod-wip-badge--modal")?.remove();
  const isWip =
    data.source === "backstage" && (data.categoryId === "wips" || data.wip);
  if (!isWip) return;
  const progress = Number(data.wip?.progress);
  const badge = document.createElement("span");
  badge.className = "mod-wip-badge mod-wip-badge--modal";
  badge.textContent = `WIP${Number.isFinite(progress) ? ` ${progress}%` : ""}`;
  badge.setAttribute(
    "aria-label",
    Number.isFinite(progress)
      ? `Work in progress, ${progress}% complete`
      : "Work in progress",
  );
  author.insertAdjacentElement("afterend", badge);
}

function updateBackstageDetailRows(data) {
  const isBackstage = data.source === "backstage";
  const categoryRow = document.getElementById("modal-category-row");
  const categoryValue = document.getElementById("modal-category");
  if (categoryRow) categoryRow.hidden = !isBackstage || !data.categoryName;
  if (categoryValue) categoryValue.textContent = data.categoryName || "";

  const ratingRow = document.getElementById("modal-rating-row");
  const ratingValue = document.getElementById("modal-rating");
  const stars = Number(data.stars) || 0;
  const ratings = Number(data.ratings) || 0;
  const ratingParts = [];
  if (stars > 0)
    ratingParts.push(
      `${stars.toLocaleString()} ${stars === 1 ? "star" : "stars"}`,
    );
  if (ratings > 0)
    ratingParts.push(
      `${ratings.toLocaleString()} ${ratings === 1 ? "rating" : "ratings"}`,
    );
  if (ratingRow) ratingRow.hidden = !isBackstage || ratingParts.length === 0;
  if (ratingValue) ratingValue.textContent = ratingParts.join(" · ");
}

function renderModalDescription(description, data) {
  const body = sanitizeReleaseDom(data.description || "");
  linkifyDescriptionUrls(body);
  description.replaceChildren(...body.childNodes);
  enhanceContentLinks(description, {
    onProviderMod: (modId) => modModal.open(modId),
    onGameBanana: async (submission, reference) => {
      try {
        await modModal.openSubmission(submission);
      } catch (error) {
        console.error("Could not open GameBanana submission reference", error);
        errorHandler.show({
          error,
          action: "Open GameBanana reference",
          item: reference.title,
          logToConsole: false,
        });
      }
    },
  });
}

function getModalEngine(data) {
  return (
    FS.getEngineDetails(data.engineId) ||
    ENGINE_DETAILS[data.engineId] ||
    (data.source === "backstage" && data.engineName
      ? { name: data.engineName }
      : null)
  );
}

function getModalEngineIconSource(data) {
  if (data.engineId) return FS.getEngineIconSource(data.engineId);
  if (data.source !== "backstage") return "";
  if (data.engineName === "Kade Engine") return "assets/icons/kade.png";
  return data.icon || "";
}

function resetProfileModal() {
  setModalInfoLoading(true, "profile-info-loader");
  const profileName = document.getElementById("modal-profile-name");
  const profileAvatar = document.getElementById("modal-profile-avatar");
  const profileLink = document.getElementById("modal-profile-link");
  const profileBack = document.getElementById("modal-profile-back");
  const profileGrid = document.getElementById("modal-profile-grid");
  const profileGridTitle = document.getElementById("modal-profile-grid-title");
  if (profileName) profileName.textContent = t("common.loading");
  if (profileAvatar) {
    profileAvatar.classList.add("is-weekbox-avatar");
    profileAvatar.src = WEEKBOX_AVATAR;
  }
  if (profileLink) profileLink.hidden = true;
  const profileLinkIcon = profileLink?.querySelector("img");
  if (profileLinkIcon) profileLinkIcon.src = "assets/icons/gamebanana.png";
  if (profileBack) profileBack.hidden = true;
  if (profileGridTitle) {
    profileGridTitle.dataset.i18n = "modModal.profileMods";
    profileGridTitle.textContent = t("modModal.profileMods");
  }
  if (profileGrid) {
    profileGrid.className = "grid-layout mod-profile-grid";
    profileGrid.replaceChildren();
  }
}

function showProfileData(
  profile,
  mods,
  source = "gamebanana",
  contributionsFailed = false,
) {
  setModalInfoLoading(false, "profile-info-loader");
  const profileName = document.getElementById("modal-profile-name");
  const profileAvatar = document.getElementById("modal-profile-avatar");
  const profileLink = document.getElementById("modal-profile-link");
  const profileGrid = document.getElementById("modal-profile-grid");
  const profileGridTitle = document.getElementById("modal-profile-grid-title");
  if (profileName) profileName.textContent = profile.username;
  if (profileGridTitle) {
    profileGridTitle.textContent =
      source === "backstage" ? "Contributions" : t("modModal.profileMods");
    if (source === "backstage") profileGridTitle.removeAttribute("data-i18n");
    else profileGridTitle.dataset.i18n = "modModal.profileMods";
  }
  if (profileAvatar) setAvatarImage(profileAvatar, profile.avatar);
  if (profileLink) {
    const profileUrl = safeExternalUrl(profile.profileUrl);
    profileLink.hidden = !profileUrl;
    if (profileUrl) profileLink.href = profileUrl;
    const profileLinkIcon = profileLink.querySelector("img");
    if (profileLinkIcon) {
      profileLinkIcon.src =
        source === "backstage"
          ? "assets/icons/backstage.png"
          : "assets/icons/gamebanana.png";
    }
    profileLink.onclick = (event) => {
      event.preventDefault();
      if (profileUrl) Neutralino.os.open(profileUrl).catch(() => {});
    };
  }
  if (profileGrid) {
    profileGrid.replaceChildren();
    if (!mods.length) {
      profileGrid.classList.add("grid-empty");
      profileGrid.textContent = contributionsFailed
        ? "Could not load contributions. Try again later."
        : source === "backstage"
          ? "No contributions found."
          : t("modModal.noProfileMods");
    }
  }
  return profileGrid;
}

function getProviderLinkMeta(data) {
  const sourceUrl = safeExternalUrl(
    data.source === "peo" ||
      data.source === "backstage" ||
      data.source === "gamejolt"
      ? data.sourceUrl
      : data.gameBananaUrl,
  );
  if (data.source === "peo") {
    return {
      sourceUrl,
      icon: "assets/icons/psychonline.png",
      pageLabel: "Psych Online Page",
      ariaLabel: t("modModal.openOnPsychOnline", { title: data.title || "" }),
    };
  }
  if (data.source === "backstage") {
    return {
      sourceUrl,
      icon: "assets/icons/backstage.png",
      pageLabel: "Funkin' Backstage Page",
      ariaLabel: `Open ${data.title || ""} on FunkinBackstage`,
    };
  }
  if (data.source === "gamejolt") {
    return {
      sourceUrl,
      icon: "assets/icons/gamejolt.png",
      pageLabel: "GameJolt Page",
      ariaLabel: `Open ${data.title || ""} on GameJolt`,
    };
  }
  return {
    sourceUrl,
    icon: "assets/icons/gamebanana.png",
    pageLabel: "GameBanana Mod Page",
    ariaLabel: t("dependencies.openOnGameBanana", {
      title: data.title || "",
    }),
  };
}

function updateModalGameBananaLink(link, data) {
  const { sourceUrl, icon, pageLabel, ariaLabel } = getProviderLinkMeta(data);
  link.hidden = !sourceUrl;
  link.setAttribute("aria-label", ariaLabel);
  link.title = ariaLabel;
  link.onclick = (event) => {
    event.preventDefault();
    if (sourceUrl) Neutralino.os.open(sourceUrl).catch(() => {});
  };

  const extLink = document.getElementById("modal-external-page-link");
  const extIcon = document.getElementById("modal-external-page-icon");
  const extLabel = document.getElementById("modal-external-page-label");
  if (extLink) {
    extLink.hidden = !sourceUrl;
    if (sourceUrl) extLink.href = sourceUrl;
    else extLink.removeAttribute("href");
    if (extIcon) extIcon.src = icon;
    if (extLabel) extLabel.textContent = pageLabel;
    extLink.onclick = (event) => {
      event.preventDefault();
      if (sourceUrl) Neutralino.os.open(sourceUrl).catch(() => {});
    };
  }

  const idValue = document.getElementById("modal-id-value");
  if (idValue) {
    const cleanId =
      data.sourceId ||
      String(data.id || "").replace(/^(?:mod|tool|peo|backstage|gamejolt):/, "");
    idValue.textContent = cleanId ? `#${cleanId}` : "#--";
  }
}

function updateModalHeaderDivider() {
  const divider = document.getElementById("modal-header-divider");
  const extBtn = document.getElementById("modal-gamebanana-link");
  const engBtn = document.getElementById("modal-engine-badge");
  if (divider) {
    divider.hidden = Boolean(extBtn?.hidden || engBtn?.hidden);
  }
}

function updateModalAuthor(data) {
  const authorRow = document.getElementById("modal-author-row");
  const author = document.getElementById("modal-author");
  const avatarImg = document.getElementById("modal-author-avatar");
  const avatarFallback = document.getElementById(
    "modal-author-avatar-fallback",
  );
  if (authorRow) authorRow.hidden = Boolean(data.hideAuthor);
  if (!author) return;
  author.textContent = data.author || "Unknown";
  author.hidden = Boolean(data.hideAuthor);
  author.disabled = !data.authorId;
  author.onclick = data.authorId
    ? () =>
        modModal.openAuthor(data.authorId, data.authorSource || "gamebanana")
    : null;

  if (avatarImg && avatarFallback) {
    const authorLower = String(data.author || "").trim().toLowerCase();
    const matchedCredit = (Array.isArray(data.credits) ? data.credits : [])
      .flatMap((group) => group.authors || [])
      .find(
        (member) =>
          member.name?.trim().toLowerCase() === authorLower &&
          member.avatar &&
          !isFallbackAvatar(member.avatar),
      );
    const avatarUrl =
      (!isFallbackAvatar(data.authorAvatar) && data.authorAvatar) ||
      matchedCredit?.avatar ||
      "";
    if (avatarUrl) {
      avatarImg.src = avatarUrl;
      avatarImg.hidden = false;
      avatarFallback.hidden = true;
      avatarImg.onerror = () => {
        avatarImg.onerror = null;
        avatarImg.hidden = true;
        avatarFallback.hidden = false;
      };
    } else {
      avatarImg.hidden = true;
      avatarImg.removeAttribute("src");
      avatarFallback.hidden = false;
    }
  }
}

function updateModalProviderTabs(data) {
  const tab = document.getElementById("modal-tab-contributors");
  const icon = document.getElementById("modal-tab-contributors-icon");
  const tooltip = document.getElementById("modal-tab-contributors-tooltip");
  if (!tab) return;
  const songs =
    data.source === "gamejolt" && Array.isArray(data.songs) ? data.songs : [];
  const showMusic = data.source === "gamejolt" && songs.length > 0;
  tab.hidden = data.source === "gamejolt" && !showMusic;
  const label = showMusic ? "Music" : t("modModal.tabContributors");
  tab.setAttribute("aria-label", label);
  if (icon) icon.textContent = showMusic ? "music_note" : "group";
  if (tooltip) {
    tooltip.textContent = label;
    if (showMusic) tooltip.removeAttribute("data-i18n");
    else tooltip.dataset.i18n = "modModal.tabContributors";
  }
}

function updateModalRequirements(data) {
  const section = document.getElementById("modal-requirements-section");
  const list = document.getElementById("modal-requirements");
  if (!section || !list) return;
  list.replaceChildren();
  const requirements = Array.isArray(data.requirementLinks)
    ? data.requirementLinks
    : [];
  section.hidden = requirements.length === 0;
  requirements.forEach((requirement) => {
    const requirementUrl = safeExternalUrl(requirement.url);
    if (!requirementUrl) return;
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = requirementUrl;
    link.textContent = requirement.title;
    link.target = "_blank";
    link.rel = "noreferrer";
    link.onclick = (event) => {
      event.preventDefault();
      Neutralino.os.open(requirementUrl).catch(() => {});
    };
    item.appendChild(link);
    list.appendChild(item);
  });
}

function showModData(data, installedCount, onDownload) {
  setModalInfoLoading(false);
  const titleEl = document.getElementById("modal-title");
  if (titleEl) {
    titleEl.textContent = data.title;
    titleEl.title = data.title || "";
  }
  const captionTitleEl = document.getElementById(
    "modal-carousel-caption-title",
  );
  if (captionTitleEl) captionTitleEl.textContent = data.title || "";
  updateModalProviderTabs(data);
  updateBackstageDetailRows(data);
  updateModalAuthor(data);
  updateWipBadge(data);
  renderModalContributors(data, {
    safeExternalUrl,
    setAvatarImage,
    openAuthor: (authorId, source) => modModal.openAuthor(authorId, source),
  });
  updateModalRequirements(data);
  updateModalDates(data);
  updateModalMetrics(data);
  const description = document.getElementById("modal-description");
  if (description) renderModalDescription(description, data);
  const imgLoader = document.getElementById("modal-image-loader");
  if (imgLoader) imgLoader.style.display = "none";

  const gameBananaLink = document.getElementById("modal-gamebanana-link");
  if (gameBananaLink) updateModalGameBananaLink(gameBananaLink, data);
  updateBookmarkButton(data);
  updateFavoriteButton(data);
  updateModalEngineBadge(data);
  updateModalHeaderDivider();
  updateDownloadStatus(data, installedCount, onDownload);
}

function setDateStatCard(cardId, valueId, longText, exactDate, hideIfEmpty) {
  const card = document.getElementById(cardId);
  const valEl = document.getElementById(valueId);
  if (valEl) valEl.textContent = longText || "--";
  if (card) {
    if (hideIfEmpty) card.hidden = !longText;
    if (exactDate) card.title = exactDate;
  }
}

function setHeaderDatePill(pillId, textId, tipId, prefix, longText, exactDate) {
  const pill = document.getElementById(pillId);
  const textEl = document.getElementById(textId);
  const tipEl = document.getElementById(tipId);
  if (pill) pill.hidden = !longText;
  if (textEl) textEl.textContent = longText || "";
  if (tipEl) {
    tipEl.textContent = longText ? `${prefix}: ${exactDate || longText}` : "";
  }
}

function resolveDateDisplay(timestamp, fallbackText, locale) {
  return {
    longText: formatLongTimeAgo(timestamp) || fallbackText || "",
    exactDate: formatExactDate(timestamp, locale),
  };
}

function updateModalDates(data) {
  const locale = i18n.lang || undefined;
  const submitted = resolveDateDisplay(
    data.submittedAt,
    data.submittedTimeAgo || data.timeAgo,
    locale,
  );
  const updatedTs = data.updatedAt || data.modifiedAt || 0;
  const updated = resolveDateDisplay(
    updatedTs,
    data.updatedTimeAgo || data.modifiedTimeAgo,
    locale,
  );
  const modified = resolveDateDisplay(
    data.modifiedAt,
    data.modifiedTimeAgo,
    locale,
  );
  const installed = resolveDateDisplay(data.installedAt, "", locale);

  setDateStatCard(
    "modal-submitted-date",
    "modal-time",
    submitted.longText,
    submitted.exactDate,
    false,
  );
  setDateStatCard(
    "modal-updated-date",
    "modal-updated-time",
    updated.longText,
    updated.exactDate,
    true,
  );
  setDateStatCard(
    "modal-modified-date",
    "modal-modified-time",
    modified.longText,
    modified.exactDate,
    true,
  );
  setDateStatCard(
    "modal-installed-date",
    "modal-installed-time",
    installed.longText,
    installed.exactDate,
    true,
  );

  const sameEpoch =
    Boolean(data.submittedAt && updatedTs) && updatedTs === data.submittedAt;
  const showUpdated = Boolean(
    updated.longText && updated.longText !== submitted.longText && !sameEpoch,
  );

  setHeaderDatePill(
    "modal-hdr-submitted",
    "modal-hdr-submitted-text",
    "modal-hdr-submitted-tooltip",
    t("modModal.submitted") || "Submitted",
    submitted.longText,
    submitted.exactDate,
  );
  setHeaderDatePill(
    "modal-hdr-updated",
    "modal-hdr-updated-text",
    "modal-hdr-updated-tooltip",
    t("modModal.updated") || "Updated",
    showUpdated ? updated.longText : "",
    updated.exactDate,
  );
  setHeaderDatePill(
    "modal-hdr-installed",
    "modal-hdr-installed-text",
    "modal-hdr-installed-tooltip",
    "Downloaded",
    installed.longText,
    installed.exactDate,
  );

  const pillsWrap = document.getElementById("modal-date-pills-wrap");
  if (pillsWrap) {
    pillsWrap.hidden = !submitted.longText && !showUpdated && !installed.longText;
  }
}

function updateModalMetrics(data) {
  const likesEl = document.getElementById("modal-likes");
  if (likesEl) {
    likesEl.textContent = Number(data.likes || 0).toLocaleString();
    const metric = likesEl.closest(".modal-detail-metric");
    if (metric) metric.hidden = data.source === "gamejolt";
  }
  const viewsEl = document.getElementById("modal-views");
  if (viewsEl) {
    const count =
      data.source === "gamejolt"
        ? data.followers
        : (data.downloads ?? data.views);
    viewsEl.textContent = Number(count || 0).toLocaleString();
    const label = document.getElementById("modal-views-label");
    if (label) {
      label.textContent =
        data.source === "gamejolt"
          ? "Followers"
          : data.source === "peo" || data.source === "backstage"
            ? "Downloads"
            : t("modModal.views");
    }
  }
  const viewsIcon = document.getElementById("modal-views-icon");
  if (viewsIcon) {
    viewsIcon.textContent =
      data.source === "peo" || data.source === "backstage"
        ? "download"
        : data.source === "gamejolt"
          ? "group"
          : "visibility";
  }
}

function updateModalEngineBadge(data) {
  const engine = getModalEngine(data);
  const engineBadge = document.getElementById("modal-engine-badge");
  const engineIcon = document.getElementById("modal-engine-icon");
  const engineName = document.getElementById("modal-engine-name");
  if (engine) {
    if (engineIcon) {
      const iconSource = getModalEngineIconSource(data);
      engineIcon.hidden = !iconSource;
      if (iconSource) engineIcon.src = iconSource;
      engineIcon.alt = "";
    }
    const label = getEngineLabel(data.engineId, engine.name);
    if (engineName) engineName.textContent = label;
    if (engineBadge) {
      engineBadge.setAttribute("aria-label", label);
      engineBadge.hidden = false;
    }
  } else if (engineBadge) {
    engineBadge.hidden = true;
  }
}

function updateModalDownloadsList(data, onDownload) {
  const section = document.getElementById("modal-downloads-section");
  const heading = document.getElementById("modal-downloads-heading");
  const list = document.getElementById("modal-downloads-list");
  if (!section || !list) return;
  list.replaceChildren();
  const options = Array.isArray(data.downloadOptions)
    ? data.downloadOptions
    : [];
  if (data.loadingDownloads || options.length <= 1) {
    section.hidden = true;
    return;
  }
  section.hidden = false;
  if (heading) heading.textContent = `Available Downloads (${options.length})`;
  options.forEach((option) => {
    const card = document.createElement("div");
    card.className = "mdm-download-card";

    const top = document.createElement("div");
    top.className = "mdm-download-card-top";

    const copy = document.createElement("div");
    copy.className = "mdm-download-card-copy";

    const name = document.createElement("span");
    name.className = "mdm-download-card-name";
    name.textContent = option.label || option.fileName || "Download";
    name.title = name.textContent;
    copy.appendChild(name);

    if (option.description) {
      const desc = document.createElement("span");
      desc.className = "mdm-download-card-desc";
      desc.textContent = option.description;
      copy.appendChild(desc);
    }

    const meta = document.createElement("div");
    meta.className = "mdm-download-card-meta";
    if (option.fileSizeStr) {
      const size = document.createElement("span");
      size.className = "mdm-download-card-size";
      size.textContent = option.fileSizeStr;
      meta.appendChild(size);
    }
    if (option.type) {
      const badge = document.createElement("span");
      badge.textContent = String(option.type).toUpperCase();
      meta.appendChild(badge);
    }
    if (meta.children.length) copy.appendChild(meta);

    const dlBtn = document.createElement("m3e-button");
    dlBtn.setAttribute("variant", "filled");
    dlBtn.className = "mdm-file-download-btn";
    dlBtn.innerHTML = `<span slot="icon" class="material-symbols-rounded" aria-hidden="true">download</span><span>${t("common.download")}</span>`;
    dlBtn.onclick = () => onDownload?.(option);

    top.append(copy, dlBtn);
    card.appendChild(top);

    list.appendChild(card);
  });
}

function updateDownloadStatus(data, installedCount, onDownload) {
  const isInstalled = installedCount > 0;
  const installedLabel = `${t("modModal.alreadyInstalled")} (${installedCount})`;
  const fileSizeEl = document.getElementById("modal-filesize");
  if (fileSizeEl) {
    if (data.loadingDownloads) {
      fileSizeEl.textContent = t("modModal.checkingDownloads");
    } else if (data.downloadOptions?.length) {
      fileSizeEl.textContent = data.fileSizeStr || "--";
    } else {
      fileSizeEl.textContent = t("modModal.noDownloadAvailable");
    }
  }
  updateModalDownloadsList(data, onDownload);

  const button = document.getElementById("modal-download-btn");
  if (!button) return;
  if (data.loadingDownloads) {
    button.onclick = null;
    setModalDownloadButton(
      button,
      "progress_activity",
      t("modModal.checkingDownloads"),
      { disabled: true, variant: "tonal", filledIcon: false },
    );
  } else if (data.downloadOptions?.length) {
    if (isInstalled) {
      setModalDownloadButton(button, "check_circle", installedLabel, {
        disabled: false,
        variant: "filled",
        subtitle: data.fileSizeStr || "",
      });
      button.onclick = () => onDownload?.();
    } else if (data.downloadOptions.length > 1) {
      setModalDownloadButton(
        button,
        "format_list_bulleted",
        t("modModal.chooseDownload"),
        {
          disabled: false,
          variant: "filled",
          subtitle: `${data.downloadOptions.length} files available • Choose in Details`,
          showTrailing: true,
          filledIcon: false,
        },
      );
      button.onclick = () => {
        setModalTab("details");
        const overflow = document.getElementById("modal-info-overflow");
        if (overflow) overflow.scrollTo({ top: 0, behavior: "smooth" });
      };
    } else {
      setModalDownloadButton(
        button,
        "download",
        data.downloadButtonLabel || t("common.download"),
        {
          disabled: false,
          variant: "filled",
          subtitle: data.fileSizeStr || "",
        },
      );
      button.onclick = () => onDownload?.(data.downloadOptions[0]);
    }
  } else if (isInstalled) {
    button.onclick = null;
    setModalDownloadButton(button, "check_circle", installedLabel, {
      disabled: true,
      variant: "tonal",
    });
  } else {
    setExternalDownloadButton(button, data);
  }
}

function setExternalDownloadButton(button, data) {
  const sourceUrl = safeExternalUrl(
    data.source === "peo" ||
      data.source === "backstage" ||
      data.source === "gamejolt"
      ? data.sourceUrl
      : data.gameBananaUrl,
  );
  const label =
    data.source === "peo"
      ? t("modModal.openOnPsychOnline", { title: data.title || "" })
      : data.source === "backstage"
        ? "Open on FunkinBackstage"
        : data.source === "gamejolt"
          ? "Open on GameJolt"
          : t("modModal.downloadOnGameBanana");
  setModalDownloadButton(button, "open_in_new", label, {
    disabled: !sourceUrl,
    variant: sourceUrl ? "filled" : "tonal",
    filledIcon: false,
  });
  button.onclick = (event) => {
    event.preventDefault();
    if (sourceUrl && window.Neutralino?.os?.open) {
      Neutralino.os.open(sourceUrl).catch(() => {});
    }
  };
}

export {
  ensureModal,
  showModal,
  hideModal,
  resetModal,
  resetProfileModal,
  setModalTab,
  setModalDownloadButton,
  setModalInfoLoading,
  showProfileData,
  showModData,
  updateDownloadStatus,
  renderModalDescription,
  updateModalAuthor,
  updateFavoriteButton,
  updateModalDates,
  updateModalMetrics,
  updateModalGameBananaLink,
  updateModalRequirements,
  updateModalHeaderDivider,
  updateBackstageDetailRows,
  safeExternalUrl,
  setAvatarImage,
};
