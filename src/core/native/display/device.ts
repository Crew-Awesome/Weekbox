export const mobile: boolean =
  typeof window !== "undefined" &&
  (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    window.matchMedia("(hover: none) and (pointer: coarse)").matches);
