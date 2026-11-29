import { modCatalogService } from "../../../backend/services/mod-catalog.service.js";
import { modModal } from "./modal/index.js";
import { t } from "../i18n/index.js";

const featuredLabelKeys = {
  "best of today": "home.bestOfToday",
  "best of this week": "home.bestOfThisWeek",
  "best of this month": "home.bestOfThisMonth",
  "best of 3 months": "home.bestOfThreeMonths",
  "best of 6 months": "home.bestOfSixMonths",
  "best of this year": "home.bestOfThisYear",
  "best of all time": "home.bestOfAllTime",
};

const LOOP_COPIES = 5;
const MIDDLE_COPY = 2;

function silentJumpToIndex(carouselEl, toIdx, totalSlides) {
  const viewport = carouselEl?.shadowRoot?.querySelector("#viewport");
  if (viewport && totalSlides > 1) {
    const maxScroll = viewport.scrollWidth - viewport.clientWidth;
    if (maxScroll > 0) {
      const step = maxScroll / (totalSlides - 1);
      viewport.scrollLeft = Math.round(toIdx * step);
    }
  }
  if (carouselEl) {
    carouselEl.selectedIndex = toIdx;
    carouselEl.setAttribute("selected-index", String(toIdx));
  }
}

function getFeaturedLabelKey(label) {
  return (
    featuredLabelKeys[
      String(label || "")
        .trim()
        .toLowerCase()
    ] || ""
  );
}

function attachFallbackImage(img, primaryUrl, fallbacks = []) {
  const sources = [primaryUrl, ...fallbacks].filter(
    (src, index, all) => src && all.indexOf(src) === index,
  );
  let idx = 0;
  const loadNext = () => {
    const src = sources[idx];
    if (!src) {
      img.onerror = null;
      img.src = "assets/img/placeholder-mini.jpg";
      return;
    }
    img.src = src;
  };
  img.onerror = () => {
    idx += 1;
    loadNext();
  };
  loadNext();
}

function createM3eCarouselItem(mod, domIndex, carouselEl, controller) {
  const item = document.createElement("m3e-carousel-item");
  item.label = mod.title || t("common.mods");
  item.dataset.index = String(domIndex);

  const img = document.createElement("img");
  img.alt = mod.title || "";
  img.loading = "lazy";
  attachFallbackImage(img, mod.featureImage || mod.image, [
    mod.image,
    ...(mod.imageFallbacks || []),
  ]);

  const titleSpan = document.createElement("span");
  titleSpan.slot = "title";
  titleSpan.textContent = mod.title || "";

  const labelKey = getFeaturedLabelKey(mod.label);
  const badgeText = labelKey ? t(labelKey) : mod.label || "";
  const authorText = mod.author ? t("home.byAuthor", { author: mod.author }) : "";
  const subtitleText = [badgeText, authorText].filter(Boolean).join(" · ");

  const subtitleSpan = document.createElement("span");
  subtitleSpan.slot = "subtitle";
  subtitleSpan.textContent = subtitleText;

  item.append(img, titleSpan, subtitleSpan);

  let wasFocusedOnPress = false;
  let pressX = 0;

  item.addEventListener(
    "pointerdown",
    (event) => {
      pressX = event.clientX;
      const carouselRect = carouselEl.getBoundingClientRect();
      const itemRect = item.getBoundingClientRect();
      const carouselCenterX = carouselRect.left + carouselRect.width / 2;
      const itemCenterX = itemRect.left + itemRect.width / 2;
      const isCentered =
        carouselRect.width > 0 &&
        Math.abs(itemCenterX - carouselCenterX) < carouselRect.width * 0.2;
      wasFocusedOnPress =
        isCentered && domIndex === controller.currentSlideIndex;
    },
    true,
  );

  item.addEventListener(
    "click",
    (event) => {
      const moved = Math.abs(event.clientX - pressX) > 10;
      const shouldOpen = wasFocusedOnPress && !moved;
      wasFocusedOnPress = false;
      if (!shouldOpen) {
        event.preventDefault();
        event.stopPropagation();
        if (!moved) controller.goToSlide(domIndex);
        return;
      }
      modModal.open(mod.id);
    },
    true,
  );

  return item;
}

async function loadFeaturedMods(service) {
  return modCatalogService.getHomeFeaturedMods(service);
}

export const homeCarousel = {
  currentSlideIndex: 0,
  slideInterval: null,
  normalizeTimer: null,
  wheelCooldown: 0,
  totalSlides: 0,
  baseCount: 0,
  isLooping: false,
  loadToken: 0,

  async init(service = "gamebanana") {
    const container = document.getElementById("featured-carousel");
    const carouselEl = document.getElementById("featured-m3e-carousel");
    const loadingEl = document.getElementById("featured-carousel-loading");
    if (!carouselEl) return;

    const loadToken = ++this.loadToken;
    this.stopAutoSlide();
    this.clearNormalizeTimer();
    this.totalSlides = 0;
    this.baseCount = 0;
    this.isLooping = false;
    this.currentSlideIndex = 0;

    if (container) container.hidden = service === "gamejolt";
    if (service === "gamejolt") {
      carouselEl.replaceChildren();
      carouselEl.hidden = true;
      if (loadingEl) loadingEl.hidden = true;
      return;
    }

    carouselEl.replaceChildren();
    carouselEl.hidden = true;
    if (loadingEl) {
      loadingEl.hidden = false;
      const span = loadingEl.querySelector("span");
      if (span) span.textContent = t("home.loadingFeatured");
    }

    try {
      let mods = await loadFeaturedMods(service);
      if (loadToken !== this.loadToken) return;

      if (!mods.length && service === "backstage") {
        const fallback = await modCatalogService.getBackstageCarouselFallback();
        if (loadToken !== this.loadToken) return;
        mods = fallback.mods.slice(0, 5);
      }

      if (!mods.length) {
        carouselEl.hidden = true;
        if (loadingEl) {
          loadingEl.hidden = false;
          loadingEl.textContent = t("home.noFeaturedMods");
        }
        return;
      }

      this.baseCount = mods.length;
      this.isLooping = mods.length >= 2;
      const renderedMods = this.isLooping
        ? Array.from({ length: LOOP_COPIES }, () => mods).flat()
        : mods;

      const items = renderedMods.map((mod, domIndex) =>
        createM3eCarouselItem(mod, domIndex, carouselEl, this),
      );

      this.totalSlides = renderedMods.length;
      const startIndex = this.isLooping ? this.baseCount * MIDDLE_COPY : 0;
      this.currentSlideIndex = startIndex;

      carouselEl.replaceChildren(...items);
      carouselEl.selectedIndex = startIndex;
      carouselEl.setAttribute("selected-index", String(startIndex));
      carouselEl.hidden = false;
      if (loadingEl) loadingEl.hidden = true;
      requestAnimationFrame(() => {
        if (this.isLooping) {
          silentJumpToIndex(carouselEl, startIndex, this.totalSlides);
        }
      });

      this.setupCarouselEvents(carouselEl);
      this.setupMotionPause();
      this.startAutoSlide();
    } catch (error) {
      if (loadToken !== this.loadToken) return;
      console.error(`[WeekBox] ${service} featured carousel request failed`, error);
      carouselEl.hidden = true;
      if (loadingEl) {
        loadingEl.hidden = false;
        loadingEl.textContent = t("home.carouselError");
      }
    }
  },

  clearNormalizeTimer() {
    if (this.normalizeTimer) {
      clearTimeout(this.normalizeTimer);
      this.normalizeTimer = null;
    }
  },

  scheduleLoopNormalize(carouselEl) {
    if (!this.isLooping || this.baseCount < 2) return;
    const idx = this.currentSlideIndex;
    const nearLeftEdge = idx <= 1;
    const nearRightEdge = idx >= this.totalSlides - 2;
    if (!nearLeftEdge && !nearRightEdge) {
      this.clearNormalizeTimer();
      return;
    }
    this.clearNormalizeTimer();
    this.normalizeTimer = setTimeout(() => {
      this.normalizeTimer = null;
      const current = this.currentSlideIndex;
      if (current <= 1 || current >= this.totalSlides - 2) {
        const normalized =
          this.baseCount * MIDDLE_COPY +
          (((current % this.baseCount) + this.baseCount) % this.baseCount);
        this.currentSlideIndex = normalized;
        silentJumpToIndex(carouselEl, normalized, this.totalSlides);
      }
    }, 480);
  },

  setupCarouselEvents(carouselEl) {
    if (!carouselEl || carouselEl.dataset.changeBound) return;
    carouselEl.dataset.changeBound = "true";

    carouselEl.addEventListener("change", (event) => {
      const nextIndex = Number(event.detail?.index);
      if (!Number.isNaN(nextIndex)) {
        this.currentSlideIndex = nextIndex;
        this.scheduleLoopNormalize(carouselEl);
        this.startAutoSlide();
      }
    });

    carouselEl.addEventListener(
      "wheel",
      (event) => {
        if (this.totalSlides <= 1) return;
        const delta =
          Math.abs(event.deltaX) > Math.abs(event.deltaY)
            ? event.deltaX
            : event.shiftKey
              ? event.deltaY
              : 0;
        if (!delta) return;
        event.preventDefault();
        const now = Date.now();
        if (now - this.wheelCooldown < 240) return;
        this.wheelCooldown = now;
        if (delta > 0) this.nextSlide();
        else this.prevSlide();
      },
      { passive: false },
    );
  },

  setupMotionPause() {
    const carousel = document.getElementById("featured-carousel");
    if (!carousel || carousel.dataset.motionPauseBound) return;
    carousel.dataset.motionPauseBound = "true";
    carousel.addEventListener("pointerenter", () => this.stopAutoSlide());
    carousel.addEventListener("pointerleave", () => this.startAutoSlide());
    carousel.addEventListener("focusin", () => this.stopAutoSlide());
    carousel.addEventListener("focusout", (event) => {
      if (!carousel.contains(event.relatedTarget)) this.startAutoSlide();
    });
  },

  goToSlide(index) {
    const carouselEl = document.getElementById("featured-m3e-carousel");
    if (!carouselEl || this.totalSlides === 0) return;
    const clamped = Math.max(
      0,
      Math.min(Number(index) || 0, this.totalSlides - 1),
    );
    this.currentSlideIndex = clamped;
    if (typeof carouselEl.moveTo === "function") {
      carouselEl.moveTo(clamped);
    } else {
      carouselEl.selectedIndex = clamped;
      carouselEl.setAttribute("selected-index", String(clamped));
    }
    this.scheduleLoopNormalize(carouselEl);
    this.startAutoSlide();
  },

  nextSlide() {
    if (this.totalSlides <= 1) return;
    if (this.isLooping) {
      let next = this.currentSlideIndex + 1;
      if (next >= this.totalSlides - 1) {
        const carouselEl = document.getElementById("featured-m3e-carousel");
        const normalized =
          this.baseCount * MIDDLE_COPY +
          (this.currentSlideIndex % this.baseCount);
        this.currentSlideIndex = normalized;
        silentJumpToIndex(carouselEl, normalized, this.totalSlides);
        next = normalized + 1;
      }
      this.goToSlide(next);
      return;
    }
    this.goToSlide((this.currentSlideIndex + 1) % this.totalSlides);
  },

  prevSlide() {
    if (this.totalSlides <= 1) return;
    if (this.isLooping) {
      let prev = this.currentSlideIndex - 1;
      if (prev <= 0) {
        const carouselEl = document.getElementById("featured-m3e-carousel");
        const normalized =
          this.baseCount * MIDDLE_COPY +
          (this.currentSlideIndex % this.baseCount);
        this.currentSlideIndex = normalized;
        silentJumpToIndex(carouselEl, normalized, this.totalSlides);
        prev = normalized - 1;
      }
      this.goToSlide(prev);
      return;
    }
    this.goToSlide(
      (this.currentSlideIndex - 1 + this.totalSlides) % this.totalSlides,
    );
  },

  startAutoSlide() {
    this.stopAutoSlide();
    const carousel = document.getElementById("featured-carousel");
    if (
      this.totalSlides <= 1 ||
      carousel?.matches(":hover") ||
      carousel?.contains(document.activeElement)
    ) {
      return;
    }
    this.slideInterval = setInterval(() => this.nextSlide(), 4500);
  },

  stopAutoSlide() {
    if (this.slideInterval) clearInterval(this.slideInterval);
    this.slideInterval = null;
  },
};
