import { nativeFetch } from "../../../backend/services/network/native-http.js";
import {
  getCardNotchPath,
  getThumbnailNotchPath,
  nextCardClipId,
  observeNotchClip,
} from "../home/grid/cardNotch.js";
import {
  extractWeekboxColor,
  getWeekboxFallbackHoverColor,
} from "../../utils/media/weekbox-extract-color.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const GB_MULTI_URL = "https://gamebanana.com/apiv11/Mod/Multi";
const GB_MULTI_PROPS =
  "_idRow,_sName,_nLikeCount,_nViewCount,_nDownloadCount,_sDescription,_sText,_aSubmitter";

const metaCache = new Map();
const pendingMeta = new Map();
let batchTimer = null;

export function htmlToPlainText(value) {
  if (!value || typeof value !== "string") return "";
  return value
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function formatCompactNumber(value) {
  const num = Number(value) || 0;
  if (num >= 1_000_000) {
    return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (num >= 1_000) {
    return `${(num / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  }
  return num.toLocaleString();
}

function parseGameBananaRecord(rec) {
  return {
    title: rec._sName || "",
    description: htmlToPlainText(rec._sDescription || rec._sText || ""),
    likes: Number(rec._nLikeCount || 0),
    views: Number(rec._nViewCount || 0),
    downloads: Number(rec._nDownloadCount || 0),
    author: rec._aSubmitter?._sName || "",
    authorAvatar: rec._aSubmitter?._sAvatarUrl || "",
  };
}

function storeGameBananaRecords(records, chunk) {
  const byId = new Map();
  for (const rec of records) {
    if (!rec?._idRow) continue;
    const key = String(rec._idRow);
    const parsed = parseGameBananaRecord(rec);
    if (metaCache.size >= 400) {
      const oldest = metaCache.keys().next().value;
      if (oldest) metaCache.delete(oldest);
    }
    metaCache.set(key, parsed);
    byId.set(key, parsed);
  }
  for (const [id, callbacks] of chunk) {
    const data = byId.get(id);
    if (data) callbacks.forEach((cb) => cb(data));
  }
}

async function flushGameBananaMetaBatch() {
  batchTimer = null;
  const entries = [...pendingMeta.entries()];
  pendingMeta.clear();
  if (!entries.length) return;

  for (let i = 0; i < entries.length; i += 15) {
    const chunk = entries.slice(i, i + 15);
    const ids = chunk.map(([id]) => id).join(",");
    const url = `${GB_MULTI_URL}?_csvRowIds=${ids}&_csvProperties=${GB_MULTI_PROPS}`;
    try {
      const response = await nativeFetch(url);
      if (!response?.ok) continue;
      const records = await response.json();
      if (Array.isArray(records)) storeGameBananaRecords(records, chunk);
    } catch {}
  }
}

export function enrichGameBananaModMeta(modId, onMeta) {
  const numericId = String(modId ?? "").trim();
  if (!/^\d+$/.test(numericId) || typeof onMeta !== "function") return;
  if (metaCache.has(numericId)) {
    onMeta(metaCache.get(numericId));
    return;
  }
  const list = pendingMeta.get(numericId) || [];
  list.push(onMeta);
  pendingMeta.set(numericId, list);
  if (!batchTimer) {
    batchTimer = window.setTimeout(flushGameBananaMetaBatch, 60);
  }
}

const colorObserverTargets = new WeakMap();
const colorIntersectionObserver =
  typeof IntersectionObserver !== "undefined"
    ? new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const trigger = colorObserverTargets.get(entry.target);
            if (trigger) {
              colorObserverTargets.delete(entry.target);
              colorIntersectionObserver.unobserve(entry.target);
              trigger();
            }
          }
        },
        { rootMargin: "120px" },
      )
    : null;

function attachCardNotchClipDefs(card, thumbClipId, cardClipId) {
  const clipSvg = document.createElementNS(SVG_NS, "svg");
  clipSvg.setAttribute("class", "wb-card__clip-svg");
  clipSvg.setAttribute("aria-hidden", "true");
  const defs = document.createElementNS(SVG_NS, "defs");

  const thumbClip = document.createElementNS(SVG_NS, "clipPath");
  thumbClip.setAttribute("id", thumbClipId);
  thumbClip.setAttribute("clipPathUnits", "userSpaceOnUse");
  const thumbPathEl = document.createElementNS(SVG_NS, "path");
  thumbClip.appendChild(thumbPathEl);

  const cardClip = document.createElementNS(SVG_NS, "clipPath");
  cardClip.setAttribute("id", cardClipId);
  cardClip.setAttribute("clipPathUnits", "userSpaceOnUse");
  const cardPathEl = document.createElementNS(SVG_NS, "path");
  cardClip.appendChild(cardPathEl);

  defs.append(thumbClip, cardClip);
  clipSvg.appendChild(defs);
  card.appendChild(clipSvg);
  return { thumbPathEl, cardPathEl };
}

function createThumbBadges({ isFavorite, isBookmarked }) {
  if (!isFavorite && !isBookmarked) return null;
  const badges = document.createElement("div");
  badges.className = "wb-card__thumb-badges";
  if (isBookmarked) {
    const bm = document.createElement("span");
    bm.className =
      "material-symbols-rounded filled wb-card__thumb-badge wb-card__thumb-badge--bookmark";
    bm.textContent = "bookmark";
    bm.title = "Bookmarked mod";
    badges.appendChild(bm);
  }
  if (isFavorite) {
    const fav = document.createElement("span");
    fav.className =
      "material-symbols-rounded filled wb-card__thumb-badge wb-card__thumb-badge--favorite";
    fav.textContent = "favorite";
    fav.title = "Favorite mod";
    badges.appendChild(fav);
  }
  return badges;
}

function createCardTooltip(targetId, text) {
  const tooltip = document.createElement("m3e-tooltip");
  tooltip.setAttribute("for", targetId);
  tooltip.setAttribute("position", "below");
  tooltip.textContent = text;
  return tooltip;
}

function createNotchIconBox({ clipPrefix, icon, iconTooltip, hasWarning }) {
  const iconBox = document.createElement("div");
  iconBox.className = "wb-card__notch-icon";
  iconBox.id = `${clipPrefix}-engine`;
  iconBox.setAttribute("role", "img");
  iconBox.setAttribute("aria-label", iconTooltip || "Engine");
  iconBox.title = iconTooltip || "";

  if (icon) {
    const iconImg = document.createElement("img");
    iconImg.src = icon;
    iconImg.alt = iconTooltip || "Engine";
    iconImg.loading = "lazy";
    iconImg.decoding = "async";
    iconImg.draggable = false;
    if (hasWarning) iconImg.classList.add("has-warning");
    iconImg.onerror = () => {
      iconImg.remove();
      iconBox.innerHTML =
        '<span class="material-symbols-rounded" aria-hidden="true">deployed_code</span>';
    };
    iconBox.appendChild(iconImg);
  } else if (!hasWarning) {
    iconBox.innerHTML =
      '<span class="material-symbols-rounded" aria-hidden="true">help</span>';
  }
  return iconBox;
}

function createCardNotch({
  clipPrefix,
  icon,
  iconTooltip,
  hasWarning,
  warningTooltip,
}) {
  const notch = document.createElement("div");
  notch.className = "wb-card__notch";
  const iconBox = createNotchIconBox({
    clipPrefix,
    icon,
    iconTooltip,
    hasWarning,
  });
  notch.appendChild(iconBox);

  if (hasWarning) {
    const warnEl = document.createElement("div");
    warnEl.className = "wb-card__notch-warning";
    warnEl.id = `${clipPrefix}-warning`;
    warnEl.setAttribute("aria-label", "Engine warning");
    warnEl.addEventListener("click", (event) => event.stopPropagation());
    warnEl.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" d="M12 2.5c-.7 0-1.34.37-1.69.97l-9.15 15.84c-.36.63-.37 1.4-.01 2.03.35.63 1.01 1.02 1.73 1.02h18.24c.72 0 1.38-.39 1.73-1.02.36-.63.35-1.4-.01-2.03L13.69 3.47c-.35-.6-.99-.97-1.69-.97zm0 13.5c-.69 0-1.25.56-1.25 1.25s.56 1.25 1.25 1.25 1.25-.56 1.25-1.25-.56-1.25-1.25-1.25zm-1-6.5c0-.55.45-1 1-1s1 .45 1 1v4c0 .55-.45 1-1 1s-1-.45-1-1v-4z"/></svg>`;
    notch.appendChild(warnEl);
    if (warningTooltip) {
      notch.appendChild(createCardTooltip(warnEl.id, warningTooltip));
    }
  }
  if (iconTooltip) {
    notch.appendChild(createCardTooltip(iconBox.id, iconTooltip));
  }
  return notch;
}

function setupAuthorControl(showAuthor) {
  const authorRow = document.createElement("div");
  authorRow.className = "wb-card__author";
  const authorAvatarEl = document.createElement("span");
  authorAvatarEl.className = "wb-card__author-avatar";
  authorAvatarEl.setAttribute("aria-hidden", "true");
  const authorNameEl = document.createElement("span");
  authorNameEl.className = "wb-card__author-name mod-author";
  authorRow.append(authorAvatarEl, authorNameEl);

  const setAuthor = (nextAuthor, nextAvatar) => {
    const cleanAuthor = String(nextAuthor || "").trim();
    if (!showAuthor || !cleanAuthor) {
      authorRow.hidden = true;
      return;
    }
    authorRow.hidden = false;
    authorNameEl.textContent = cleanAuthor;
    authorAvatarEl.replaceChildren();
    if (!nextAvatar) {
      authorAvatarEl.innerHTML =
        '<span class="material-symbols-rounded">person</span>';
      return;
    }
    const av = document.createElement("img");
    av.src = nextAvatar;
    av.alt = "";
    av.loading = "lazy";
    av.onerror = () => {
      av.remove();
      authorAvatarEl.innerHTML =
        '<span class="material-symbols-rounded">person</span>';
    };
    authorAvatarEl.appendChild(av);
  };

  return { authorRow, setAuthor };
}

function attachCardInteractions(card, onClick) {
  if (!onClick) return;
  card.setAttribute("role", "button");
  card.tabIndex = 0;
  card.addEventListener("click", (event) => {
    if (event.target.closest("button, a, input, select")) return;
    onClick(event);
  });
  card.addEventListener("keydown", (event) => {
    if ((event.key === "Enter" || event.key === " ") && event.target === card) {
      event.preventDefault();
      onClick(event);
    }
  });
}

function setupThumbnailControl({ card, thumb, skeleton, hoverBg, extraImgClass, title }) {
  const img = document.createElement("img");
  img.className = `wb-card__thumb-img${extraImgClass ? ` ${extraImgClass}` : ""}`;
  img.alt = title;
  img.loading = "lazy";
  img.decoding = "async";
  img.draggable = false;
  thumb.appendChild(img);

  const applyHoverColorFromUrl = (url) => {
    if (!url || url.endsWith("placeholder-mini.jpg")) return;
    const trigger = () => {
      void extractWeekboxColor(url, 0.15).then((color) => {
        if (!card.isConnected || !color) return;
        hoverBg.style.backgroundColor = color;
        card.style.setProperty("--card-color", color);
      });
    };
    if (colorIntersectionObserver) {
      colorObserverTargets.set(card, trigger);
      colorIntersectionObserver.observe(card);
    } else {
      trigger();
    }
  };

  const setThumbnail = (srcUrl, fallbacks = []) => {
    const targetSrc = srcUrl || "assets/img/placeholder-mini.jpg";
    const sources = [targetSrc, ...fallbacks].filter(
      (s, i, all) => s && all.indexOf(s) === i,
    );
    let idx = 0;
    img.hidden = false;
    img.onload = () => {
      img.classList.add("is-loaded");
      skeleton.hidden = true;
    };
    img.onerror = () => {
      idx += 1;
      if (idx < sources.length) {
        img.src = sources[idx];
        return;
      }
      img.onerror = null;
      img.src = "assets/img/placeholder-mini.jpg";
      img.classList.add("is-loaded");
      skeleton.hidden = true;
    };
    img.src = targetSrc;
    if (img.complete && img.naturalWidth > 0) {
      img.classList.add("is-loaded");
      skeleton.hidden = true;
    }
    applyHoverColorFromUrl(targetSrc);
  };

  return { img, setThumbnail, applyHoverColorFromUrl };
}

function createCardContentSection(options) {
  const {
    title = "",
    description = "",
    author = "",
    authorAvatar = "",
    showAuthor = true,
    isNsfw = false,
    footerNode = null,
  } = options;

  const content = document.createElement("div");
  content.className = "wb-card__content home-card-details";

  const titleRow = document.createElement("div");
  titleRow.className = "wb-card__title-row";
  const titleEl = document.createElement("strong");
  titleEl.className = "wb-card__title mod-title";
  titleEl.title = title;
  titleEl.textContent = title;
  titleRow.appendChild(titleEl);
  if (isNsfw) {
    const nsfwBadge = document.createElement("span");
    nsfwBadge.className = "wb-card__nsfw-badge";
    nsfwBadge.textContent = "NSFW";
    titleRow.appendChild(nsfwBadge);
  }
  content.appendChild(titleRow);

  const descEl = document.createElement("p");
  descEl.className = "wb-card__description";
  const cleanDesc = htmlToPlainText(description);
  if (cleanDesc) descEl.textContent = cleanDesc;
  else descEl.hidden = true;
  content.appendChild(descEl);

  const { authorRow, setAuthor } = setupAuthorControl(showAuthor);
  setAuthor(author, authorAvatar);
  content.appendChild(authorRow);

  if (footerNode) {
    const footerWrap = document.createElement("div");
    footerWrap.className = "wb-card__footer";
    footerWrap.appendChild(footerNode);
    content.appendChild(footerWrap);
  }
  return { content, titleEl, descEl, setAuthor };
}

function getCardRootClassName(options) {
  const parts = ["wb-card"];
  if (options.showNotch !== false) parts.push("wb-card--notched");
  if (options.isDimmed) parts.push("wb-card--dimmed");
  if (options.onClick) parts.push("wb-card--clickable");
  if (options.className) parts.push(options.className);
  return parts.join(" ");
}

export function createWeekboxCard(options = {}) {
  const showNotch = options.showNotch !== false;
  const clipPrefix = nextCardClipId();
  const thumbClipId = `${clipPrefix}-thumb-clip`;
  const cardClipId = `${clipPrefix}-bg-clip`;

  const card = document.createElement("div");
  card.className = getCardRootClassName(options);
  attachCardInteractions(card, options.onClick || null);

  const clipPaths = showNotch
    ? attachCardNotchClipDefs(card, thumbClipId, cardClipId)
    : null;

  const hoverBg = document.createElement("div");
  hoverBg.className = "wb-card__hover-bg";
  hoverBg.style.backgroundColor = getWeekboxFallbackHoverColor();
  if (showNotch) {
    hoverBg.style.clipPath = `url(#${cardClipId})`;
    hoverBg.style.webkitClipPath = `url(#${cardClipId})`;
  }
  card.appendChild(hoverBg);

  const mediaWrap = document.createElement("div");
  mediaWrap.className = "wb-card__media-wrap";

  const thumb = document.createElement("div");
  thumb.className = "wb-card__thumb";
  if (showNotch) {
    thumb.style.clipPath = `url(#${thumbClipId})`;
    thumb.style.webkitClipPath = `url(#${thumbClipId})`;
  }

  const skeleton = document.createElement("div");
  skeleton.className = "wb-card__thumb-skeleton";
  thumb.appendChild(skeleton);

  const { img, setThumbnail, applyHoverColorFromUrl } = setupThumbnailControl({
    card,
    thumb,
    skeleton,
    hoverBg,
    extraImgClass: options.extraImgClass || "",
    title: options.title || "",
  });

  if (!options.deferThumbnail) {
    setThumbnail(options.thumbnail || "", options.thumbnailFallbacks || []);
  }
  (options.overlayNodes || []).filter(Boolean).forEach((o) => thumb.appendChild(o));
  const badges = createThumbBadges(options);
  if (badges) thumb.appendChild(badges);
  mediaWrap.appendChild(thumb);

  if (showNotch) {
    mediaWrap.appendChild(createCardNotch({ ...options, clipPrefix }));
  }
  card.appendChild(mediaWrap);

  const { content, titleEl, descEl, setAuthor } = createCardContentSection(options);
  card.appendChild(content);

  if (clipPaths) {
    observeNotchClip(thumb, clipPaths.thumbPathEl, getThumbnailNotchPath);
    observeNotchClip(card, clipPaths.cardPathEl, getCardNotchPath);
  }

  return {
    card,
    img,
    hoverBg,
    thumb,
    titleEl,
    descEl,
    setThumbnail,
    setHoverColorFromUrl: applyHoverColorFromUrl,
    setDescription(nextDesc) {
      const cleaned = htmlToPlainText(nextDesc);
      if (cleaned) {
        descEl.textContent = cleaned;
        descEl.hidden = false;
      }
    },
    setAuthor,
  };
}
