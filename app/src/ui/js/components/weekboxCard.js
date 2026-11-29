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
      if (!Array.isArray(records)) continue;
      const byId = new Map();
      for (const rec of records) {
        if (rec?._idRow) {
          const parsed = {
            title: rec._sName || "",
            description: htmlToPlainText(rec._sDescription || rec._sText || ""),
            likes: Number(rec._nLikeCount || 0),
            views: Number(rec._nViewCount || 0),
            downloads: Number(rec._nDownloadCount || 0),
            author: rec._aSubmitter?._sName || "",
            authorAvatar: rec._aSubmitter?._sAvatarUrl || "",
          };
          if (metaCache.size >= 400) {
            const oldest = metaCache.keys().next().value;
            if (oldest) metaCache.delete(oldest);
          }
          metaCache.set(String(rec._idRow), parsed);
          byId.set(String(rec._idRow), parsed);
        }
      }
      for (const [id, callbacks] of chunk) {
        const data = byId.get(id);
        if (data) callbacks.forEach((cb) => cb(data));
      }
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

export function createWeekboxCard({
  title = "",
  description = "",
  thumbnail = "",
  thumbnailFallbacks = [],
  deferThumbnail = false,
  icon = "",
  iconTooltip = "",
  showNotch = true,
  author = "",
  authorAvatar = "",
  showAuthor = true,
  isDimmed = false,
  overlayNodes = [],
  footerNode = null,
  className = "",
  extraImgClass = "",
  onClick = null,
}) {
  const clipPrefix = nextCardClipId();
  const thumbClipId = `${clipPrefix}-thumb-clip`;
  const cardClipId = `${clipPrefix}-bg-clip`;

  const card = document.createElement("div");
  card.className = `wb-card${showNotch ? " wb-card--notched" : ""}${isDimmed ? " wb-card--dimmed" : ""}${onClick ? " wb-card--clickable" : ""}${className ? ` ${className}` : ""}`;
  if (onClick) {
    card.setAttribute("role", "button");
    card.tabIndex = 0;
  }

  let thumbPathEl = null;
  let cardPathEl = null;
  if (showNotch) {
    const clipSvg = document.createElementNS(SVG_NS, "svg");
    clipSvg.setAttribute("class", "wb-card__clip-svg");
    clipSvg.setAttribute("aria-hidden", "true");
    const defs = document.createElementNS(SVG_NS, "defs");

    const thumbClip = document.createElementNS(SVG_NS, "clipPath");
    thumbClip.setAttribute("id", thumbClipId);
    thumbClip.setAttribute("clipPathUnits", "userSpaceOnUse");
    thumbPathEl = document.createElementNS(SVG_NS, "path");
    thumbClip.appendChild(thumbPathEl);

    const cardClip = document.createElementNS(SVG_NS, "clipPath");
    cardClip.setAttribute("id", cardClipId);
    cardClip.setAttribute("clipPathUnits", "userSpaceOnUse");
    cardPathEl = document.createElementNS(SVG_NS, "path");
    cardClip.appendChild(cardPathEl);

    defs.append(thumbClip, cardClip);
    clipSvg.appendChild(defs);
    card.appendChild(clipSvg);
  }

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

  const img = document.createElement("img");
  img.className = `wb-card__thumb-img${extraImgClass ? ` ${extraImgClass}` : ""}`;
  img.alt = title;
  img.loading = "lazy";
  img.decoding = "async";
  img.draggable = false;

  const applyHoverColorFromUrl = (url) => {
    if (!url || url.endsWith("placeholder-mini.jpg")) return;
    const trigger = () => {
      void extractWeekboxColor(url, 0.15).then((color) => {
        if (card.isConnected && color) {
          hoverBg.style.backgroundColor = color;
          card.style.setProperty("--card-color", color);
        }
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

  if (!deferThumbnail) {
    setThumbnail(thumbnail, thumbnailFallbacks);
  }
  thumb.appendChild(img);

  for (const overlay of overlayNodes) {
    if (overlay) thumb.appendChild(overlay);
  }

  mediaWrap.appendChild(thumb);

  if (showNotch) {
    const notch = document.createElement("div");
    notch.className = "wb-card__notch";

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
      iconImg.onerror = () => {
        iconImg.remove();
        iconBox.innerHTML =
          '<i class="fa-solid fa-question-circle" aria-hidden="true"></i>';
      };
      iconBox.appendChild(iconImg);
    } else {
      iconBox.innerHTML =
        '<i class="fa-solid fa-question-circle" aria-hidden="true"></i>';
    }

    notch.appendChild(iconBox);

    if (iconTooltip) {
      const tooltip = document.createElement("m3e-tooltip");
      tooltip.setAttribute("for", iconBox.id);
      tooltip.setAttribute("position", "below");
      tooltip.textContent = iconTooltip;
      notch.appendChild(tooltip);
    }

    mediaWrap.appendChild(notch);
  }

  card.appendChild(mediaWrap);

  const content = document.createElement("div");
  content.className = "wb-card__content home-card-details";

  const titleEl = document.createElement("strong");
  titleEl.className = "wb-card__title mod-title";
  titleEl.title = title;
  titleEl.textContent = title;
  content.appendChild(titleEl);

  const descEl = document.createElement("p");
  descEl.className = "wb-card__description";
  const cleanDesc = htmlToPlainText(description);
  if (cleanDesc) {
    descEl.textContent = cleanDesc;
  } else {
    descEl.hidden = true;
  }
  content.appendChild(descEl);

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
    if (nextAvatar) {
      const av = document.createElement("img");
      av.src = nextAvatar;
      av.alt = "";
      av.loading = "lazy";
      av.onerror = () => {
        av.remove();
        authorAvatarEl.innerHTML =
          '<span class="material-symbols-outlined">person</span>';
      };
      authorAvatarEl.appendChild(av);
    } else {
      authorAvatarEl.innerHTML =
        '<span class="material-symbols-outlined">person</span>';
    }
  };
  setAuthor(author, authorAvatar);
  content.appendChild(authorRow);

  if (footerNode) {
    const footerWrap = document.createElement("div");
    footerWrap.className = "wb-card__footer";
    footerWrap.appendChild(footerNode);
    content.appendChild(footerWrap);
  }

  card.appendChild(content);

  if (showNotch) {
    observeNotchClip(thumb, thumbPathEl, getThumbnailNotchPath);
    observeNotchClip(card, cardPathEl, getCardNotchPath);
  }

  if (onClick) {
    card.addEventListener("click", (event) => {
      if (event.target.closest("button, a, input, select")) return;
      onClick(event);
    });
    card.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        if (event.target !== card) return;
        event.preventDefault();
        onClick(event);
      }
    });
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
