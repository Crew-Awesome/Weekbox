import { setModalBackdrop } from "./modalBackdrop.js";
import { t } from "../../i18n/index.js";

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

export const modModalCarousel = {
  slideInterval: null,
  normalizeTimer: null,
  wheelCooldown: 0,
  images: [],
  currentIndex: 0,
  domIndex: 0,
  isLooping: false,
  slideDuration: 5000,

  setup(imagesArray) {
    const images = Array.isArray(imagesArray)
      ? imagesArray.filter((image) => typeof image === "string" && image)
      : [];
    this.images = images.length ? images : ["assets/img/placeholder-mini.jpg"];
    this.currentIndex = 0;
    this.isLooping = this.images.length >= 2;
    this.domIndex = this.isLooping ? this.images.length * MIDDLE_COPY : 0;
    this.clearNormalizeTimer();

    const mainCarousel = document.getElementById("modal-main-carousel");
    const thumbsStrip = document.getElementById("modal-thumbnails");
    const thumbsDock = document.getElementById("modal-thumbs-dock");
    if (!mainCarousel || !thumbsStrip) return;

    mainCarousel.replaceChildren();
    thumbsStrip.replaceChildren();
    mainCarousel.classList.toggle("is-single", this.images.length <= 1);

    const renderedImages = this.isLooping
      ? Array.from({ length: LOOP_COPIES }, () => this.images).flat()
      : this.images;

    renderedImages.forEach((imgSrc, domIdx) => {
      const realIndex = domIdx % this.images.length;
      const src = imgSrc || "assets/img/placeholder-mini.jpg";

      const item = document.createElement("m3e-carousel-item");
      item.label = t("modModal.showPreview", { index: realIndex + 1 });
      const slideImg = document.createElement("img");
      slideImg.src = src;
      slideImg.alt = t("modModal.preview");
      slideImg.loading = domIdx === this.domIndex ? "eager" : "lazy";
      slideImg.onerror = () => {
        slideImg.onerror = null;
        slideImg.src = "assets/img/placeholder-mini.jpg";
      };
      item.appendChild(slideImg);
      item.addEventListener("click", (event) => {
        const carouselWidth = mainCarousel.getBoundingClientRect().width;
        const itemWidth = item.getBoundingClientRect().width;
        const isFocused = carouselWidth > 0 && itemWidth > carouselWidth * 0.45;
        if (!isFocused) {
          event.preventDefault();
          event.stopPropagation();
          this.goToDomIndex(domIdx);
        }
      });
      mainCarousel.appendChild(item);
    });

    if (thumbsDock) thumbsDock.hidden = this.images.length <= 1;

    this.images.forEach((imgSrc, index) => {
      const src = imgSrc || "assets/img/placeholder-mini.jpg";
      const thumbBtn = document.createElement("button");
      thumbBtn.type = "button";
      thumbBtn.className = `mdm-thumb-btn ${index === 0 ? "active" : ""}`;
      thumbBtn.setAttribute(
        "aria-label",
        t("modModal.showPreview", { index: index + 1 }),
      );
      thumbBtn.addEventListener("click", () => this.goToSlide(index));

      const thumbImg = document.createElement("img");
      thumbImg.src = src;
      thumbImg.alt = "";
      thumbImg.loading = "lazy";
      thumbImg.draggable = false;
      thumbImg.onerror = () => {
        thumbImg.onerror = null;
        thumbImg.src = "assets/img/placeholder-mini.jpg";
      };
      thumbBtn.appendChild(thumbImg);
      thumbsStrip.appendChild(thumbBtn);
    });

    const prevBtn = document.getElementById("modal-thumb-prev");
    const nextBtn = document.getElementById("modal-thumb-next");
    if (prevBtn && !prevBtn.dataset.bound) {
      prevBtn.dataset.bound = "true";
      prevBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        this.prevSlide();
      });
    }
    if (nextBtn && !nextBtn.dataset.bound) {
      nextBtn.dataset.bound = "true";
      nextBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        this.nextSlide();
      });
    }
    if (thumbsDock && !thumbsDock.dataset.hoverBound) {
      thumbsDock.dataset.hoverBound = "true";
      thumbsDock.addEventListener("pointerenter", () => this.stopAutoPlay());
      thumbsDock.addEventListener("pointerleave", () => this.startAutoPlay());
    }

    if (!mainCarousel.dataset.changeBound) {
      mainCarousel.dataset.changeBound = "true";
      mainCarousel.addEventListener("change", (event) => {
        const nextDomIdx = Number(event.detail?.index);
        if (!Number.isNaN(nextDomIdx) && nextDomIdx !== this.domIndex) {
          this.domIndex = nextDomIdx;
          this.currentIndex =
            ((nextDomIdx % this.images.length) + this.images.length) %
            this.images.length;
          this.scheduleLoopNormalize(mainCarousel);
          this.syncIndicators();
        }
      });

      mainCarousel.addEventListener(
        "wheel",
        (event) => {
          if (this.images.length <= 1) return;
          const delta =
            Math.abs(event.deltaX) > Math.abs(event.deltaY)
              ? event.deltaX
              : event.deltaY;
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

      mainCarousel.addEventListener("pointerenter", () => this.stopAutoPlay());
      mainCarousel.addEventListener("pointerleave", () => this.startAutoPlay());
    }

    mainCarousel.selectedIndex = this.domIndex;
    mainCarousel.setAttribute("selected-index", String(this.domIndex));
    requestAnimationFrame(() => {
      if (this.isLooping) {
        silentJumpToIndex(
          mainCarousel,
          this.domIndex,
          this.images.length * LOOP_COPIES,
        );
      }
    });
    this.syncIndicators();
  },

  clearNormalizeTimer() {
    if (this.normalizeTimer) {
      clearTimeout(this.normalizeTimer);
      this.normalizeTimer = null;
    }
  },

  scheduleLoopNormalize(mainCarousel) {
    if (!this.isLooping || this.images.length < 2) return;
    const total = this.images.length * LOOP_COPIES;
    if (this.domIndex > 1 && this.domIndex < total - 2) {
      this.clearNormalizeTimer();
      return;
    }
    this.clearNormalizeTimer();
    this.normalizeTimer = setTimeout(() => {
      this.normalizeTimer = null;
      const n = this.images.length;
      if (this.domIndex <= 1 || this.domIndex >= total - 2) {
        const normalized = n * MIDDLE_COPY + (((this.domIndex % n) + n) % n);
        this.domIndex = normalized;
        silentJumpToIndex(mainCarousel, normalized, total);
      }
    }, 480);
  },

  goToDomIndex(domIdx) {
    const mainCarousel = document.getElementById("modal-main-carousel");
    if (!mainCarousel || !this.images.length) return;
    const maxDom = this.isLooping
      ? this.images.length * LOOP_COPIES - 1
      : this.images.length - 1;
    const clamped = Math.max(0, Math.min(Number(domIdx) || 0, maxDom));
    this.domIndex = clamped;
    this.currentIndex =
      ((clamped % this.images.length) + this.images.length) % this.images.length;
    if (typeof mainCarousel.moveTo === "function") {
      mainCarousel.moveTo(clamped);
    } else {
      mainCarousel.selectedIndex = clamped;
      mainCarousel.setAttribute("selected-index", String(clamped));
    }
    this.scheduleLoopNormalize(mainCarousel);
    this.syncIndicators();
  },

  goToSlide(index) {
    if (!this.images.length) return;
    const n = this.images.length;
    const realIndex = (((Number(index) || 0) % n) + n) % n;
    if (!this.isLooping) {
      this.goToDomIndex(realIndex);
      return;
    }
    const currentCopy = Math.floor(this.domIndex / n);
    let bestTarget = currentCopy * n + realIndex;
    for (const copyOffset of [-1, 0, 1]) {
      const candidate = (currentCopy + copyOffset) * n + realIndex;
      if (
        candidate >= 0 &&
        candidate < n * LOOP_COPIES &&
        Math.abs(candidate - this.domIndex) < Math.abs(bestTarget - this.domIndex)
      ) {
        bestTarget = candidate;
      }
    }
    this.goToDomIndex(bestTarget);
  },

  nextSlide() {
    if (this.images.length <= 1) return;
    if (this.isLooping) {
      const total = this.images.length * LOOP_COPIES;
      let next = this.domIndex + 1;
      if (next >= total - 1) {
        const mainCarousel = document.getElementById("modal-main-carousel");
        const normalized = this.images.length * MIDDLE_COPY + this.currentIndex;
        this.domIndex = normalized;
        silentJumpToIndex(mainCarousel, normalized, total);
        next = normalized + 1;
      }
      this.goToDomIndex(next);
      return;
    }
    this.goToSlide((this.currentIndex + 1) % this.images.length);
  },

  prevSlide() {
    if (this.images.length <= 1) return;
    if (this.isLooping) {
      const total = this.images.length * LOOP_COPIES;
      let prev = this.domIndex - 1;
      if (prev <= 0) {
        const mainCarousel = document.getElementById("modal-main-carousel");
        const normalized = this.images.length * MIDDLE_COPY + this.currentIndex;
        this.domIndex = normalized;
        silentJumpToIndex(mainCarousel, normalized, total);
        prev = normalized - 1;
      }
      this.goToDomIndex(prev);
      return;
    }
    this.goToSlide(
      (this.currentIndex - 1 + this.images.length) % this.images.length,
    );
  },

  updateMainImage() {
    this.syncIndicators();
  },

  syncIndicators() {
    if (!this.images.length) return;
    const imageSrc =
      this.images[this.currentIndex] || "assets/img/placeholder-mini.jpg";
    setModalBackdrop(document.getElementById("mod-modal"), imageSrc);

    const thumbsStrip = document.getElementById("modal-thumbnails");
    const thumbsDock = document.getElementById("modal-thumbs-dock");
    if (thumbsStrip && !thumbsDock?.hidden) {
      const items = thumbsStrip.querySelectorAll(".mdm-thumb-btn");
      items.forEach((item, idx) => {
        item.classList.toggle("active", idx === this.currentIndex);
      });
      const activeButton = items[this.currentIndex];
      if (activeButton) {
        const scrollLeft =
          activeButton.offsetLeft -
          thumbsStrip.clientWidth / 2 +
          activeButton.clientWidth / 2;
        thumbsStrip.scrollTo({ left: scrollLeft, behavior: "smooth" });
      }
    }

    const progressBar = document.getElementById("modal-progress-bar");
    if (progressBar) {
      progressBar.style.transition = "none";
      progressBar.style.width = "0%";

      void progressBar.offsetWidth;

      progressBar.style.transition = `width ${this.slideDuration}ms linear`;
      progressBar.style.width = "100%";
    }

    this.startAutoPlay();
  },

  startAutoPlay() {
    this.stopAutoPlay();
    const mainCarousel = document.getElementById("modal-main-carousel");
    const thumbsDock = document.getElementById("modal-thumbs-dock");
    if (
      this.images.length <= 1 ||
      mainCarousel?.matches(":hover") ||
      thumbsDock?.matches(":hover")
    ) {
      return;
    }

    this.slideInterval = setTimeout(() => {
      this.nextSlide();
    }, this.slideDuration);
  },

  stopAutoPlay() {
    if (this.slideInterval) {
      clearTimeout(this.slideInterval);
    }
    this.slideInterval = null;
    this.clearNormalizeTimer();
  },
};
