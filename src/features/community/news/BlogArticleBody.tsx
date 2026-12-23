import { createElement, type ReactNode } from "react";
import {
  openExternalLink,
  videoEmbedUrl,
  youtubeVideoId,
} from "features/browse/mod-details/modDetailsUtils";

const CONTENT_TAGS = new Set([
  "a",
  "b",
  "blockquote",
  "br",
  "code",
  "dd",
  "del",
  "details",
  "div",
  "dl",
  "dt",
  "em",
  "figcaption",
  "figure",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "i",
  "img",
  "li",
  "mark",
  "ol",
  "p",
  "pre",
  "s",
  "source",
  "span",
  "strong",
  "sub",
  "summary",
  "sup",
  "table",
  "tbody",
  "td",
  "tfoot",
  "th",
  "thead",
  "tr",
  "u",
  "ul",
  "video",
  "iframe",
]);

function safeUrl(value: string, baseUrl: string): string | null {
  if (value.startsWith("#")) return value;
  try {
    const url = new URL(value, baseUrl);
    if (["https:", "http:"].includes(url.protocol)) return url.href;
    if (url.protocol === "mailto:") return url.href;
  } catch {}
  return null;
}

function videoFrameUrl(value: string, baseUrl: string): string | null {
  const source = safeUrl(value, baseUrl);
  if (!source) return null;
  const sharedEmbed = videoEmbedUrl(source);
  if (sharedEmbed) return sharedEmbed;
  try {
    const url = new URL(source);
    const parts = url.pathname.split("/").filter(Boolean);
    if (
      ["youtube-nocookie.com", "www.youtube-nocookie.com"].includes(
        url.hostname,
      ) &&
      parts[0] === "embed" &&
      parts[1]
    ) {
      const id = youtubeVideoId(source);
      return id
        ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}`
        : null;
    }
    if (
      url.hostname === "player.vimeo.com" &&
      parts[0] === "video" &&
      parts[1]
    ) {
      return `https://player.vimeo.com/video/${encodeURIComponent(parts[1])}`;
    }
  } catch {
    return null;
  }
  return null;
}

function sanitizedId(element: Element): string | undefined {
  const id = element.getAttribute("id")?.trim();
  return id && /^[\w:.-]{1,160}$/.test(id) ? id : undefined;
}

function imageCandidates(element: Element, baseUrl: string): string[] {
  const candidates: string[] = [];
  const add = (value: string | null) => {
    if (!value) return;
    const url = safeUrl(value, baseUrl);
    if (url && !candidates.includes(url)) candidates.push(url);
  };
  for (const attribute of [
    "src",
    "data-src",
    "data-original",
    "data-lazy-src",
  ]) {
    add(element.getAttribute(attribute));
  }
  const srcset =
    element.getAttribute("srcset") ?? element.getAttribute("data-srcset");
  if (srcset) {
    for (const entry of srcset.split(","))
      add(entry.trim().split(/\s+/)[0] ?? null);
  }
  const parentLink = element.closest("a[href]");
  const linkedSource = parentLink?.getAttribute("href");
  if (
    linkedSource &&
    /\.(?:avif|gif|jpe?g|png|webp)(?:$|[?#])/i.test(linkedSource)
  ) {
    add(linkedSource);
  }
  return candidates;
}

function renderNode(node: Node, key: string, baseUrl: string): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent;
  if (!(node instanceof Element)) return null;

  const tag = node.tagName.toLowerCase();
  if (
    [
      "script",
      "style",
      "noscript",
      "nav",
      "footer",
      "form",
      "object",
      "embed",
    ].includes(tag)
  ) {
    return null;
  }
  const children = Array.from(node.childNodes).map((child, index) =>
    renderNode(child, `${key}-${index}`, baseUrl),
  );

  if (tag === "iframe") {
    const src = videoFrameUrl(node.getAttribute("src") ?? "", baseUrl);
    return src
      ? createElement("iframe", {
          key,
          src,
          title:
            node.getAttribute("title") || "Friday Night Funkin' blog video",
          className: "wb-news-video-frame",
          referrerPolicy: "strict-origin-when-cross-origin",
          sandbox: "allow-scripts allow-same-origin allow-presentation",
          allow:
            "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share",
          allowFullScreen: true,
          loading: "lazy",
        })
      : null;
  }

  if (tag === "img") {
    const sources = imageCandidates(node, baseUrl);
    const src = sources[0];
    return src
      ? createElement("img", {
          key,
          src,
          alt: node.getAttribute("alt") ?? "",
          loading: "lazy",
          decoding: "async",
          onError: (event: React.SyntheticEvent<HTMLImageElement>) => {
            const image = event.currentTarget;
            const current = Number(image.dataset.fallbackIndex ?? "0");
            const next = sources[current + 1];
            if (next) {
              image.dataset.fallbackIndex = String(current + 1);
              image.src = next;
            } else {
              image.hidden = true;
            }
          },
        })
      : null;
  }

  if (tag === "source") {
    const src = safeUrl(node.getAttribute("src") ?? "", baseUrl);
    return src
      ? createElement("source", {
          key,
          src,
          type: node.getAttribute("type") ?? undefined,
        })
      : null;
  }

  if (tag === "video") {
    const srcValue = node.getAttribute("src");
    const src = srcValue ? safeUrl(srcValue, baseUrl) : undefined;
    return createElement(
      "video",
      {
        key,
        src: src ?? undefined,
        controls: true,
        playsInline: true,
        preload: "metadata",
      },
      ...children,
    );
  }

  if (!CONTENT_TAGS.has(tag))
    return createElement("span", { key }, ...children);
  const props: Record<string, unknown> = { key };
  const id = sanitizedId(node);
  if (id) props.id = id;

  if (tag === "a") {
    const href = safeUrl(node.getAttribute("href") ?? "", baseUrl);
    if (!href) return createElement("span", { key }, ...children);
    try {
      const linkedUrl = new URL(href);
      if (
        [".mp4", ".webm", ".ogg", ".mov"].some((extension) =>
          linkedUrl.pathname.toLowerCase().endsWith(extension),
        )
      ) {
        return createElement(
          "video",
          {
            key,
            src: href,
            controls: true,
            playsInline: true,
            preload: "metadata",
          },
          ...children,
        );
      }
    } catch {
      return createElement("span", { key }, ...children);
    }
    props.href = href;
    if (href.startsWith("#")) {
      props.onClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
        event.preventDefault();
        let id: string;
        try {
          id = decodeURIComponent(href.slice(1));
        } catch {
          return;
        }
        const content = event.currentTarget.closest(".wb-news-prose");
        const target =
          content &&
          Array.from(content.querySelectorAll("[id]")).find(
            (element) => element.id === id,
          );
        target?.scrollIntoView({ behavior: "smooth", block: "start" });
      };
    } else {
      props.target = "_blank";
      props.rel = "noopener noreferrer";
      props.onClick = (event: React.MouseEvent<HTMLAnchorElement>) =>
        openExternalLink(event, href);
    }
  }
  if (tag === "th" || tag === "td") {
    const colspan = Number(node.getAttribute("colspan"));
    const rowspan = Number(node.getAttribute("rowspan"));
    if (colspan > 0 && colspan <= 20) props.colSpan = colspan;
    if (rowspan > 0 && rowspan <= 100) props.rowSpan = rowspan;
  }
  if (tag === "ol") {
    const start = Number(node.getAttribute("start"));
    if (Number.isSafeInteger(start) && start > 1) props.start = start;
  }
  return createElement(tag, props, ...children);
}

export function BlogArticleBody({
  html,
  canonicalUrl,
}: {
  html: string;
  canonicalUrl: string;
}) {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  return (
    <div className="wb-news-prose">
      {Array.from(parsed.body.childNodes).map((node, index) =>
        renderNode(node, `blog-content-${index}`, canonicalUrl),
      )}
    </div>
  );
}
