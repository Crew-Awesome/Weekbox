export function createHourglass(size = 24) {
  const numericSize = Math.max(16, Number(size) || 24);
  const loader = document.createElement("m3e-loading-indicator");
  loader.className = "weekbox-hourglass";
  loader.setAttribute("variant", "uncontained");
  loader.style.setProperty(
    "--m3e-loading-indicator-container-size",
    `${numericSize}px`,
  );
  loader.style.setProperty(
    "--m3e-loading-indicator-active-indicator-size",
    `${Math.round(numericSize * 0.78)}px`,
  );
  loader.setAttribute("aria-hidden", "true");
  return loader;
}

export function createLoadingState(text = "", size = 56, className = "") {
  const state = document.createElement("div");
  state.className = `weekbox-loading ${className}`.trim();
  state.setAttribute("role", "status");
  state.setAttribute("aria-live", "polite");
  state.appendChild(createHourglass(size));
  if (text)
    state.appendChild(
      Object.assign(document.createElement("span"), { textContent: text }),
    );
  return state;
}

export function setButtonLoading(button, text = "") {
  if (!button) return;
  button.replaceChildren(createHourglass(18));
  if (text)
    button.appendChild(
      Object.assign(document.createElement("span"), { textContent: text }),
    );
}
