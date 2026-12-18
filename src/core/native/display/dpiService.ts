function applyDpiVariables(): number {
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const root = document.documentElement;
  root.style.setProperty("--wb-dpi", String(dpr));
  root.dataset.dpi = dpr >= 1.5 ? "high" : "standard";
  return dpr;
}

export const dpiService = {
  observe(): () => void {
    let active = true;
    let mediaCleanup: (() => void) | null = null;

    const bind = () => {
      if (!active) return;
      if (mediaCleanup) {
        mediaCleanup();
        mediaCleanup = null;
      }

      const dpr = applyDpiVariables();
      const query = window.matchMedia(`(resolution: ${dpr}dppx)`);
      const onChange = () => bind();

      query.addEventListener("change", onChange);
      mediaCleanup = () => query.removeEventListener("change", onChange);
    };

    bind();
    window.addEventListener("resize", bind, { passive: true });

    return () => {
      active = false;
      window.removeEventListener("resize", bind);
      if (mediaCleanup) mediaCleanup();
    };
  },
};
