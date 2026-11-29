let clipCounter = 0;

export function nextCardClipId() {
  clipCounter += 1;
  return `wb-card-${clipCounter}`;
}

export function getThumbnailNotchPath(
  w,
  h,
  nw = 72,
  nh = 72,
  r = 10,
  f = 10,
  cr = 16,
) {
  if (w <= 0 || h <= 0) return "";
  const actualNw = Math.min(nw, w * 0.45);
  const actualNh = Math.min(nh, h * 0.48);
  const actualCr = Math.min(cr, w * 0.1, h * 0.1);

  return (
    `M ${actualNw + f} 0 ` +
    `L ${w - actualCr} 0 ` +
    `A ${actualCr} ${actualCr} 0 0 1 ${w} ${actualCr} ` +
    `L ${w} ${h} ` +
    `L 0 ${h} ` +
    `L 0 ${actualNh + f} ` +
    `A ${f} ${f} 0 0 1 ${f} ${actualNh} ` +
    `L ${actualNw - r} ${actualNh} ` +
    `A ${r} ${r} 0 0 0 ${actualNw} ${actualNh - r} ` +
    `L ${actualNw} ${f} ` +
    `A ${f} ${f} 0 0 1 ${actualNw + f} 0 Z`
  );
}

export function getCardNotchPath(
  w,
  h,
  nw = 72,
  nh = 72,
  r = 10,
  f = 10,
  cr = 16,
) {
  if (w <= 0 || h <= 0) return "";
  const actualNw = Math.min(nw, w * 0.45);
  const actualNh = Math.min(nh, h * 0.48);
  const actualCr = Math.min(cr, w * 0.1, h * 0.1);

  return (
    `M ${actualNw + f} 0 ` +
    `L ${w - actualCr} 0 ` +
    `A ${actualCr} ${actualCr} 0 0 1 ${w} ${actualCr} ` +
    `L ${w} ${h - actualCr} ` +
    `A ${actualCr} ${actualCr} 0 0 1 ${w - actualCr} ${h} ` +
    `L ${actualCr} ${h} ` +
    `A ${actualCr} ${actualCr} 0 0 1 0 ${h - actualCr} ` +
    `L 0 ${actualNh + f} ` +
    `A ${f} ${f} 0 0 1 ${f} ${actualNh} ` +
    `L ${actualNw - r} ${actualNh} ` +
    `A ${r} ${r} 0 0 0 ${actualNw} ${actualNh - r} ` +
    `L ${actualNw} ${f} ` +
    `A ${f} ${f} 0 0 1 ${actualNw + f} 0 Z`
  );
}

const observedTargets = new WeakMap();

const sharedResizeObserver =
  typeof ResizeObserver !== "undefined"
    ? new ResizeObserver((entries) => {
        for (const entry of entries) {
          const update = observedTargets.get(entry.target);
          if (update) {
            update(
              Math.round(entry.contentRect.width),
              Math.round(entry.contentRect.height),
            );
          }
        }
      })
    : null;

export function observeNotchClip(element, pathElement, pathBuilder) {
  if (!element || !pathElement) return;
  const apply = (w, h) => {
    const d = pathBuilder(w, h, 72, 72, 10, 10, 16);
    if (d) pathElement.setAttribute("d", d);
  };
  if (sharedResizeObserver) {
    observedTargets.set(element, apply);
    sharedResizeObserver.observe(element);
  }
}
