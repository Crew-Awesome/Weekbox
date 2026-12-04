import { modModal } from "../modal/index.js";
import { FS } from "../../../../backend/services/filesystem/index.js";
import { modBookmarks } from "../../../../backend/core/state/mod-bookmarks.service.js";
import { modFavorites } from "../../../../backend/core/state/mod-favorites.service.js";
import { t } from "../../i18n/index.js";
import {
  createWeekboxCard,
  enrichGameBananaModMeta,
  formatCompactNumber,
} from "../../components/weekboxCard.js";

const engineLabelKeys = {
  vslice: "home.baseGame",
  psych: "home.psychEngine",
  pslice: "home.pSlice",
  fpsplus: "home.fpsPlus",
  psychonline: "home.psychOnline",
  codename: "home.codenameEngine",
  executable: "home.executables",
};

function resolveEngineInfo(mod) {
  if (mod.source === "gamejolt") return null;
  const engine = FS.getEngineDetails(mod.engineId);
  let iconSource = engine?.icon ? FS.getEngineIconSource(mod.engineId) : "";
  if (mod.source === "backstage" && mod.engineName === "Kade Engine") {
    iconSource = "assets/icons/kade.png";
  } else if (!iconSource && mod.source === "backstage") {
    iconSource = mod.icon || "";
  }
  const labelKey = engine
    ? engineLabelKeys[mod.engineId]
    : mod.source === "backstage" && mod.engineName
      ? ""
      : "home.noEngine";
  const engineName = labelKey
    ? t(labelKey)
    : mod.engineName || engine?.name || t("home.noEngine");
  return { iconSource, engineName };
}

function createStatItem(iconName, valueText, titleText) {
  const el = document.createElement("div");
  el.className = "wb-card__stat";
  if (titleText) el.title = titleText;
  const icon = document.createElement("span");
  icon.className = "material-symbols-rounded wb-card__stat-icon";
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = iconName;
  const val = document.createElement("span");
  val.className = "wb-card__stat-val";
  val.textContent = valueText;
  el.append(icon, val);
  return { el, val };
}

function buildCardOverlayNodes(mod) {
  const isWip =
    mod.source === "backstage" && (mod.categoryId === "wips" || mod.wip);
  if (!isWip) return [];
  const wipProgress = Number(mod.wip?.progress);
  const badge = document.createElement("span");
  badge.className = "mod-wip-badge mod-wip-badge--card";
  badge.textContent = `WIP${Number.isFinite(wipProgress) ? ` ${wipProgress}%` : ""}`;
  return [badge];
}

function updateStatEl(stat, value, suffix) {
  if (!stat || !(value >= 0)) return;
  stat.val.textContent = formatCompactNumber(value);
  stat.el.title = `${value.toLocaleString()} ${suffix}`;
}

function buildCardStats(mod, isGameJolt) {
  const statsBar = document.createElement("div");
  statsBar.className = "wb-card__stats mod-stats";

  if (isGameJolt) {
    const followers = createStatItem(
      "group",
      formatCompactNumber(mod.followers || 0),
      `${Number(mod.followers || 0).toLocaleString()} followers`,
    );
    statsBar.appendChild(followers.el);
    if (mod.timeAgo) {
      statsBar.appendChild(createStatItem("schedule", mod.timeAgo).el);
    }
    return { statsBar };
  }

  const viewsStat = createStatItem(
    "visibility",
    formatCompactNumber(mod.views || 0),
    `${Number(mod.views || 0).toLocaleString()} views`,
  );
  const likesStat = createStatItem(
    "favorite",
    formatCompactNumber(mod.likes || 0),
    `${Number(mod.likes || 0).toLocaleString()} likes`,
  );
  const downloadsStat = createStatItem(
    "download",
    formatCompactNumber(mod.downloads || 0),
    `${Number(mod.downloads || 0).toLocaleString()} downloads`,
  );
  statsBar.append(viewsStat.el, likesStat.el, downloadsStat.el);
  return { statsBar, viewsStat, likesStat, downloadsStat };
}

function attachHomeCardMetaEnrichment(card, cardCtrl, mod, stats) {
  if (mod.source && mod.source !== "gamebanana") return;
  enrichGameBananaModMeta(mod.id, (meta) => {
    if (!card.isConnected) return;
    if (meta.description) cardCtrl.setDescription(meta.description);
    if (meta.author || meta.authorAvatar) {
      cardCtrl.setAuthor(
        meta.author || mod.author,
        meta.authorAvatar || mod.authorAvatar,
      );
    }
    if (meta.views > 0) updateStatEl(stats.viewsStat, meta.views, "views");
    if (meta.likes > 0) updateStatEl(stats.likesStat, meta.likes, "likes");
    updateStatEl(stats.downloadsStat, meta.downloads, "downloads");
  });
}

function buildHomeWeekboxOptions(mod, isPeo, isGameJolt, overlayNodes, stats) {
  const engineInfo = resolveEngineInfo(mod);
  return {
    title: mod.title || "",
    description: mod.description || mod.subtitle || "",
    thumbnail: mod.image || "assets/img/placeholder-mini.jpg",
    thumbnailFallbacks: mod.imageFallbacks || [],
    icon: engineInfo?.iconSource || "",
    iconTooltip: engineInfo?.engineName || "",
    hasWarning: Boolean(mod.hasEngineWarning),
    warningTooltip: mod.engineWarningMessage || "",
    showNotch: Boolean(engineInfo || mod.hasEngineWarning),
    isNsfw: Boolean(mod.isNsfw || mod.nsfw),
    isFavorite: modFavorites.has(mod),
    isBookmarked: modBookmarks.has(mod),
    author: isPeo ? "" : mod.author || "",
    authorAvatar: mod.authorAvatar || mod.userPfp || "",
    showAuthor: !isPeo,
    overlayNodes,
    footerNode: stats.statsBar,
    className: `mod-card${isGameJolt ? " mod-card--gamejolt" : ""}${isPeo ? " mod-card--no-author" : ""}`,
    onClick: () => modModal.open(mod.id),
  };
}

export function createCard(mod, index) {
  const isPeo = mod.source === "peo";
  const isGameJolt =
    mod.source === "gamejolt" || String(mod.id).startsWith("gamejolt:");
  const overlayNodes = buildCardOverlayNodes(mod);
  const stats = buildCardStats(mod, isGameJolt);

  const cardCtrl = createWeekboxCard(
    buildHomeWeekboxOptions(mod, isPeo, isGameJolt, overlayNodes, stats),
  );

  const { card } = cardCtrl;
  card.dataset.modId = String(mod.id);
  card.style.setProperty(
    "--card-index",
    String(Math.min(Number(index) || 0, 7)),
  );
  attachHomeCardMetaEnrichment(card, cardCtrl, mod, stats);

  return card;
}

export function createMemberCard(member, index) {
  const card = document.createElement("button");
  card.type = "button";
  card.className = "member-card";
  card.style.setProperty(
    "--card-index",
    String(Math.min(Number(index) || 0, 7)),
  );

  const avatar = document.createElement("img");
  avatar.className = "member-card-avatar";
  const fallbackAvatar =
    !member.avatar ||
    /(?:static\/img\/defaults\/avatar\.gif|(?:assets\/)?img\/placeholder-mini\.jpg)/i.test(
      member.avatar,
    );
  if (fallbackAvatar) avatar.classList.add("is-weekbox-avatar");
  avatar.src = fallbackAvatar
    ? "assets/icons/launcher-icon.png"
    : member.avatar;
  avatar.alt = "";
  avatar.loading = "lazy";
  avatar.onerror = () => {
    avatar.onerror = null;
    avatar.classList.add("is-weekbox-avatar");
    avatar.src = "assets/icons/launcher-icon.png";
  };

  const details = document.createElement("span");
  details.className = "member-card-details";
  const name = document.createElement("strong");
  name.textContent = member.username;
  const label = document.createElement("span");
  label.textContent = t("common.user");
  details.append(name, label);
  card.append(avatar, details);
  card.addEventListener("click", () => {
    modModal.openAuthor(member.id, member.source || "gamebanana");
  });
  return card;
}

export function createFeaturedCard(mod, featuredLabelKey) {
  const card = createCard(mod);
  card.classList.add("mod-card--featured");
  const label = document.createElement("p");
  label.className = "home-featured-label";
  label.dataset.i18n = featuredLabelKey;
  label.textContent = t(featuredLabelKey);
  card.querySelector(".home-card-details")?.prepend(label);
  return card;
}
