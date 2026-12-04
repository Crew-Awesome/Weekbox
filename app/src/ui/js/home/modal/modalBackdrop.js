export function setModalBackdrop(modal, imageUrl) {
  if (!modal) return;
  const value = String(imageUrl || "").trim();
  const backdropImg = modal.querySelector(".mdm-backdrop-img");
  if (!value) {
    modal.style.removeProperty("--modal-backdrop-image");
    modal.classList.remove("has-backdrop");
    if (backdropImg) backdropImg.removeAttribute("src");
    return;
  }

  const escaped = value.replace(/[\\"\r\n]/g, (character) => `\\${character}`);
  modal.style.setProperty("--modal-backdrop-image", `url("${escaped}")`);
  if (backdropImg && backdropImg.getAttribute("src") !== value) {
    backdropImg.src = value;
  }
  modal.classList.add("has-backdrop");
}
