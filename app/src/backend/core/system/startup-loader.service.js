var screen, bar, shapeEl, label, title, percentage, versionEl, startupLoader;
import { t } from "../../../ui/js/i18n/index.js";

const APP_REVEAL_DELAY = 260;
const APP_REVEAL_DURATION = 560;
const SHAPE_MORPH_INTERVAL = 900;
const MORPH_SHAPES = [
  "12-sided-cookie",
  "4-leaf-clover",
  "soft-burst",
  "7-sided-cookie",
  "flower",
  "sunny",
  "6-sided-cookie",
  "puffy",
  "8-leaf-clover",
  "9-sided-cookie",
  "very-sunny",
  "circle",
];

let shapeMorphTimer = null;
let shapeMorphIndex = 0;

function stopShapeMorph() {
  if (shapeMorphTimer !== null) {
    window.clearInterval(shapeMorphTimer);
    shapeMorphTimer = null;
  }
}

function startShapeMorph() {
  if (!shapeEl || shapeMorphTimer !== null) return;
  shapeMorphTimer = window.setInterval(() => {
    shapeMorphIndex = (shapeMorphIndex + 1) % MORPH_SHAPES.length;
    shapeEl.setAttribute("name", MORPH_SHAPES[shapeMorphIndex]);
  }, SHAPE_MORPH_INTERVAL);
}

function releaseAppIntro() {
  window.setTimeout(() => {
    const app = document.getElementById("app");
    if (!app) return;
    app.classList.remove("app-layout--intro");
    app.classList.add("app-layout--revealing");
    window.setTimeout(
      () => app.classList.remove("app-layout--revealing"),
      APP_REVEAL_DURATION,
    );
  }, APP_REVEAL_DELAY);
}

screen = document.getElementById("startup-loading-screen");
bar = document.getElementById("startup-loading-progress");
shapeEl = document.getElementById("startup-loading-shape");
label = document.getElementById("startup-loading-label");
title = document.getElementById("startup-loading-title");
percentage = document.getElementById("startup-loading-percentage");
versionEl = document.getElementById("startup-loading-version");
startShapeMorph();

async function readConfigVersion() {
  try {
    const res = await fetch("neutralino.config.json");
    if (res.ok) return (await res.json())?.version || "";
  } catch {}
  return "";
}

async function readNeutralinoVersion() {
  if (
    typeof window === "undefined" ||
    !window.NL_TOKEN ||
    typeof Neutralino === "undefined" ||
    !Neutralino.app?.getConfig
  )
    return "";
  try {
    return (await Neutralino.app.getConfig())?.version || "";
  } catch {
    return "";
  }
}

async function initVersion() {
  if (!versionEl) return;
  const ver =
    (typeof window !== "undefined" && window.NL_APPVERSION) ||
    (await readConfigVersion()) ||
    (await readNeutralinoVersion());
  if (ver) versionEl.textContent = ver.startsWith("v") ? ver : `v${ver}`;
}

initVersion();

startupLoader = {
  progress: 0,
  isComplete: false,
  initVersion,
  setPhase(message, progress) {
    if (this.isComplete) return;
    if (label) label.textContent = message;
    if (bar) {
      const value = Math.max(
        this.progress,
        Math.min(100, Number(progress) || 0),
      );
      this.progress = value;
      bar.value = value;
      bar.setAttribute("value", String(value));
      if (percentage) {
        percentage.textContent = `${Math.round(value)}%`;
      }
    }
  },
  async complete() {
    this.setPhase(t("startup.ready"), 100);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    this.isComplete = true;
    stopShapeMorph();
    screen?.classList.add("startup-loading--complete");
    releaseAppIntro();
    if (typeof document !== "undefined") {
      document.dispatchEvent(new CustomEvent("startup-loader:complete"));
    }
    window.setTimeout(() => screen?.remove(), 240);
  },
  fail(message = t("startup.couldNotStart")) {
    if (title) title.textContent = t("startup.failed");
    this.setPhase(message, 100);
    this.isComplete = true;
    stopShapeMorph();
    screen?.classList.remove("startup-loading--complete");
    screen?.classList.add("startup-loading--failed");
    if (typeof document !== "undefined") {
      document.dispatchEvent(new CustomEvent("startup-loader:complete"));
    }
    requestAnimationFrame(() => {
      screen?.classList.add("startup-loading--complete");
      releaseAppIntro();
    });
    window.setTimeout(() => screen?.remove(), 200);
  },
};

export { startupLoader };
