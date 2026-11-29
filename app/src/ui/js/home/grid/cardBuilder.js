import { modModal } from "../modal/index.js";
import { FS } from "../../../../backend/services/filesystem/index.js";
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
  icon.className = "material-symbols-outlined wb-card__stat-icon";
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = iconName;
  const val = document.createElement("span");
  val.className = "wb-card__stat-val";
  val.textContent = valueText;
  el.append(icon, val);
  return { el, val };
}

export function createCard(mod, index) {
  const isPeo = mod.source === "peo";
  const isGameJolt =
    mod.source === "gamejolt" || String(mod.id).startsWith("gamejolt:");
  const engineInfo = resolveEngineInfo(mod);

  const overlayNodes = [];
  const wipProgress = Number(mod.wip?.progress);
  const isWip =
    mod.source === "backstage" && (mod.categoryId === "wips" || mod.wip);
  if (isWip) {
    const badge = document.createElement("span");
    badge.className = "mod-wip-badge mod-wip-badge--card";
    badge.textContent = `WIP${Number.isFinite(wipProgress) ? ` ${wipProgress}%` : ""}`;
    overlayNodes.push(badge);
  }

  const statsBar = document.createElement("div");
  statsBar.className = "wb-card__stats mod-stats";

  let viewsStat = null;
  let likesStat = null;
  let downloadsStat = null;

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
  } else {
    viewsStat = createStatItem(
      "visibility",
      formatCompactNumber(mod.views || 0),
      `${Number(mod.views || 0).toLocaleString()} views`,
    );
    likesStat = createStatItem(
      "favorite",
      formatCompactNumber(mod.likes || 0),
      `${Number(mod.likes || 0).toLocaleString()} likes`,
    );
    downloadsStat = createStatItem(
      "download",
      formatCompactNumber(mod.downloads || 0),
      `${Number(mod.downloads || 0).toLocaleString()} downloads`,
    );
    statsBar.append(viewsStat.el, likesStat.el, downloadsStat.el);
  }

  const cardCtrl = createWeekboxCard({
    title: mod.title || "",
    description: mod.description || mod.subtitle || "",
    thumbnail: mod.image || "assets/img/placeholder-mini.jpg",
    thumbnailFallbacks: mod.imageFallbacks || [],
    icon: engineInfo?.iconSource || "",
    iconTooltip: engineInfo?.engineName || "",
    showNotch: Boolean(engineInfo),
    author: isPeo ? "" : mod.author || "",
    authorAvatar: mod.authorAvatar || mod.userPfp || "",
    showAuthor: !isPeo,
    overlayNodes,
    footerNode: statsBar,
    className: `mod-card${isGameJolt ? " mod-card--gamejolt" : ""}${isPeo ? " mod-card--no-author" : ""}`,
    onClick: () => modModal.open(mod.id),
  });

  const { card } = cardCtrl;
  card.dataset.modId = String(mod.id);
  card.style.setProperty(
    "--card-index",
    String(Math.min(Number(index) || 0, 7)),
  );

  if (!mod.source || mod.source === "gamebanana") {
    enrichGameBananaModMeta(mod.id, (meta) => {
      if (!card.isConnected) return;
      if (meta.description) cardCtrl.setDescription(meta.description);
      if (meta.author || meta.authorAvatar) {
        cardCtrl.setAuthor(
          meta.author || mod.author,
          meta.authorAvatar || mod.authorAvatar,
        );
      }
      if (viewsStat && meta.views > 0) {
        viewsStat.val.textContent = formatCompactNumber(meta.views);
        viewsStat.el.title = `${meta.views.toLocaleString()} views`;
      }
      if (likesStat && meta.likes > 0) {
        likesStat.val.textContent = formatCompactNumber(meta.likes);
        likesStat.el.title = `${meta.likes.toLocaleString()} likes`;
      }
      if (downloadsStat) {
        downloadsStat.val.textContent = formatCompactNumber(meta.downloads);
        downloadsStat.el.title = `${meta.downloads.toLocaleString()} downloads`;
      }
    });
  }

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
