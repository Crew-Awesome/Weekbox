import type { SparrowFrame } from "core/types/sparrow";

export function parseSparrowXml(
  xmlText: string,
  prefix?: string,
): SparrowFrame[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, "text/xml");
  const nodes = Array.from(doc.querySelectorAll("SubTexture"));

  const frames: SparrowFrame[] = [];

  for (const node of nodes) {
    const name = node.getAttribute("name") ?? "";
    if (prefix && !name.startsWith(prefix)) continue;

    const x = Number(node.getAttribute("x") ?? 0);
    const y = Number(node.getAttribute("y") ?? 0);
    const width = Number(node.getAttribute("width") ?? 0);
    const height = Number(node.getAttribute("height") ?? 0);

    if (width > 0 && height > 0) {
      frames.push({ name, x, y, width, height });
    }
  }

  return frames;
}
