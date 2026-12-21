export function detectMobile(): boolean {
  if (typeof window === "undefined") return false;
  return (
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    window.matchMedia("(hover: none) and (pointer: coarse)").matches ||
    window.innerHeight > window.innerWidth
  );
}

export const mobile: boolean = detectMobile();

export function subscribeMobile(
  onChange: (isMobile: boolean) => void,
): () => void {
  if (typeof window === "undefined") return () => {};

  const update = () => onChange(detectMobile());
  const portraitQuery = window.matchMedia("(orientation: portrait)");

  window.addEventListener("resize", update, { passive: true });
  portraitQuery.addEventListener("change", update);

  return () => {
    window.removeEventListener("resize", update);
    portraitQuery.removeEventListener("change", update);
  };
}
