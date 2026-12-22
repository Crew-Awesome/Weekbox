import { invoke, isTauri } from "@tauri-apps/api/core";

export const NEWS_BLOG_URL = "https://funkin.me/blog/";
const CACHE_PREFIX = "weekbox:official-blog:";
const MAX_CACHED_ARTICLES = 7;
const THUMBNAIL_CACHE_PREFIX = `${CACHE_PREFIX}thumbnail:`;
const BLOG_STALE_AFTER_MS = 30 * 60 * 1000;
const THUMBNAIL_STALE_AFTER_MS = 30 * 24 * 60 * 60 * 1000;

const documentRequests = new Map<string, Promise<string>>();

export interface BlogArticleSummary {
  id: string;
  title: string;
  publishedAt: string;
  readingMinutes: number | null;
  summary: string;
  thumbnailUrl: string | null;
}

export interface CachedBlogDocument {
  html: string;
  etag: string | null;
  lastModified: string | null;
  updatedAt: number;
}

export interface CachedBlogThumbnail {
  url: string | null;
  urls?: string[];
  updatedAt: number;
}

interface NewsHttpResponse {
  status: number;
  html: string | null;
  etag: string | null;
  lastModified: string | null;
  finalUrl: string;
}

function cacheKey(url: string): string {
  return `${CACHE_PREFIX}${url}`;
}

function thumbnailCacheKey(url: string): string {
  return `${THUMBNAIL_CACHE_PREFIX}${url}`;
}

export function isBlogDocumentStale(
  document: CachedBlogDocument | null,
  now = Date.now(),
): boolean {
  return (
    !document ||
    !Number.isFinite(document.updatedAt) ||
    now - document.updatedAt >= BLOG_STALE_AFTER_MS
  );
}

export function readCachedBlogDocument(url: string): CachedBlogDocument | null {
  try {
    const value = localStorage.getItem(cacheKey(url));
    if (!value) return null;
    const parsed = JSON.parse(value) as CachedBlogDocument;
    return typeof parsed.html === "string" ? parsed : null;
  } catch {
    return null;
  }
}

function saveCachedBlogDocument(url: string, value: CachedBlogDocument): void {
  try {
    localStorage.setItem(cacheKey(url), JSON.stringify(value));
    if (url === NEWS_BLOG_URL) return;

    const articleEntries: Array<{ key: string; updatedAt: number }> = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (
        !key?.startsWith(CACHE_PREFIX) ||
        key.startsWith(THUMBNAIL_CACHE_PREFIX) ||
        key === cacheKey(NEWS_BLOG_URL)
      )
        continue;
      try {
        const entry = JSON.parse(
          localStorage.getItem(key) ?? "null",
        ) as CachedBlogDocument | null;
        if (entry && typeof entry.html === "string") {
          articleEntries.push({ key, updatedAt: entry.updatedAt ?? 0 });
        }
      } catch {
        localStorage.removeItem(key);
      }
    }
    articleEntries.sort((a, b) => b.updatedAt - a.updatedAt);
    articleEntries.slice(MAX_CACHED_ARTICLES).forEach(({ key }) => {
      localStorage.removeItem(key);
    });
  } catch {}
}

async function requestBlogDocument(
  url: string,
  cached: CachedBlogDocument | null,
): Promise<NewsHttpResponse> {
  if (isTauri()) {
    return invoke<NewsHttpResponse>("fetch_news_html", {
      url,
      etag: cached?.etag ?? null,
      lastModified: cached?.lastModified ?? null,
    });
  }

  const headers = new Headers();
  if (cached?.etag) headers.set("If-None-Match", cached.etag);
  if (cached?.lastModified)
    headers.set("If-Modified-Since", cached.lastModified);
  const response = await fetch(url, { headers });
  if (response.status !== 304 && !response.ok) {
    throw new Error(`The official blog returned HTTP ${response.status}.`);
  }
  return {
    status: response.status,
    html: response.status === 304 ? null : await response.text(),
    etag: response.headers.get("ETag"),
    lastModified: response.headers.get("Last-Modified"),
    finalUrl: response.url,
  };
}

async function fetchAndCacheBlogDocument(url: string): Promise<string> {
  const cached = readCachedBlogDocument(url);
  const response = await requestBlogDocument(url, cached);
  const finalUrl = new URL(response.finalUrl || url);
  if (
    finalUrl.protocol !== "https:" ||
    finalUrl.hostname !== "funkin.me" ||
    !finalUrl.pathname.startsWith("/blog/")
  ) {
    throw new Error("The official blog redirected to an unexpected website.");
  }

  if (response.status === 304) {
    if (!cached)
      throw new Error(
        "The blog returned a cache response without cached content.",
      );
    const refreshed = {
      ...cached,
      etag: response.etag ?? cached.etag,
      lastModified: response.lastModified ?? cached.lastModified,
      updatedAt: Date.now(),
    };
    saveCachedBlogDocument(url, refreshed);
    return cached.html;
  }
  if (typeof response.html !== "string") {
    throw new Error("The official blog returned an empty response.");
  }
  saveCachedBlogDocument(url, {
    html: response.html,
    etag: response.etag,
    lastModified: response.lastModified,
    updatedAt: Date.now(),
  });
  return response.html;
}

export function refreshBlogDocument(url: string): Promise<string> {
  const existing = documentRequests.get(url);
  if (existing) return existing;
  const request = fetchAndCacheBlogDocument(url).finally(() => {
    documentRequests.delete(url);
  });
  documentRequests.set(url, request);
  return request;
}

function articleDateFromText(text: string): string | null {
  const lower = text.toLowerCase();
  const publishedAt = lower.indexOf("published");
  if (publishedAt < 0) return null;
  const colon = text.indexOf(":", publishedAt);
  if (colon < 0) return null;
  const dateText = text
    .slice(colon + 1)
    .trim()
    .split(/\s+/)[0]
    ?.split("/")
    .join("-");
  if (!dateText) return null;
  const date = new Date(`${dateText}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function articleReadingTime(text: string): number | null {
  const parts = text.trim().split(/\s+/);
  const minutes = Number(parts[0]);
  return Number.isSafeInteger(minutes) &&
    parts[1]?.toLowerCase().startsWith("minute")
    ? minutes
    : null;
}

function textOf(element: Element | null): string {
  return (element?.textContent ?? "").replace(/\s+/g, " ").trim();
}

function absoluteBlogUrl(value: string | null, baseUrl: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value, baseUrl);
    if (url.protocol !== "https:" || url.hostname !== "funkin.me") return null;
    return url.href;
  } catch {
    return null;
  }
}

export function parseBlogListing(html: string): BlogArticleSummary[] {
  const document = new DOMParser().parseFromString(html, "text/html");
  const articles: BlogArticleSummary[] = [];
  for (const link of document.querySelectorAll<HTMLAnchorElement>("a[href]")) {
    const heading = link.querySelector("h2");
    if (!heading) continue;
    const id = absoluteBlogUrl(link.getAttribute("href"), NEWS_BLOG_URL);
    if (!id || new URL(id).pathname === "/blog/") continue;
    const metadata = textOf(link.querySelector("hgroup p"));
    const summaryElement = link.querySelector("div.my-4");
    const thumbnail =
      summaryElement?.querySelector("img") ?? link.querySelector("img");
    articles.push({
      id,
      title: textOf(heading),
      publishedAt: articleDateFromText(metadata) ?? "",
      readingMinutes: articleReadingTime(metadata),
      summary: textOf(summaryElement),
      thumbnailUrl: thumbnail
        ? safeArticleMediaUrl(thumbnail.getAttribute("src"), id)
        : null,
    });
  }
  return [
    ...new Map(articles.map((article) => [article.id, article])).values(),
  ].sort(
    (a, b) =>
      (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0),
  );
}

export interface ParsedBlogArticle extends BlogArticleSummary {
  canonicalUrl: string;
  contentHtml: string;
}

export function parseBlogArticle(
  html: string,
  requestedUrl: string,
): ParsedBlogArticle {
  const document = new DOMParser().parseFromString(html, "text/html");
  const article = document.querySelector("article");
  if (!article) throw new Error("This blog post has no article content.");
  const canonical = absoluteBlogUrl(
    document.querySelector('link[rel="canonical"]')?.getAttribute("href") ??
      requestedUrl,
    requestedUrl,
  );
  if (!canonical || new URL(canonical).pathname === "/blog/") {
    throw new Error("This blog post has an invalid canonical address.");
  }
  const title = textOf(article.querySelector("hgroup h1"));
  const metadata = textOf(article.querySelector("hgroup p"));
  const body = document.createElement("div");
  for (const child of Array.from(article.childNodes)) {
    if (
      child instanceof Element &&
      (child.matches("hgroup") || child.tagName === "SCRIPT")
    ) {
      continue;
    }
    body.append(child.cloneNode(true));
  }
  return {
    id: canonical,
    canonicalUrl: canonical,
    title: title || "Friday Night Funkin' Developer Blog",
    publishedAt: articleDateFromText(metadata) ?? "",
    readingMinutes: articleReadingTime(metadata),
    summary: "",
    thumbnailUrl: absoluteBlogUrl(
      document
        .querySelector('meta[property="og:image"]')
        ?.getAttribute("content") ?? null,
      canonical,
    ),
    contentHtml: body.innerHTML,
  };
}

function safeArticleMediaUrl(
  value: string | null,
  baseUrl: string,
): string | null {
  if (!value) return null;
  try {
    const url = new URL(value, baseUrl);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

function youtubeThumbnailUrl(value: string, baseUrl: string): string | null {
  try {
    const url = new URL(value, baseUrl);
    let videoId: string | null = null;
    const parts = url.pathname.split("/").filter(Boolean);
    if (url.hostname === "youtu.be") {
      videoId = parts[0] ?? null;
    } else if (
      [
        "youtube.com",
        "www.youtube.com",
        "m.youtube.com",
        "youtube-nocookie.com",
        "www.youtube-nocookie.com",
      ].includes(url.hostname)
    ) {
      videoId =
        url.searchParams.get("v") ??
        (parts[0] === "embed" || parts[0] === "shorts" ? parts[1] : null);
    }
    if (!videoId || !/^[A-Za-z0-9_-]{6,20}$/.test(videoId)) return null;
    return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;
  } catch {
    return null;
  }
}

function mediaSourceCandidates(media: Element, articleUrl: string): string[] {
  const candidates: string[] = [];
  const add = (value: string | null) => {
    const url = safeArticleMediaUrl(value, articleUrl);
    if (url && !candidates.includes(url)) candidates.push(url);
  };

  if (media.tagName === "IMG") {
    for (const attribute of [
      "src",
      "data-src",
      "data-original",
      "data-lazy-src",
    ]) {
      add(media.getAttribute(attribute));
    }
    const srcset =
      media.getAttribute("srcset") ?? media.getAttribute("data-srcset");
    if (srcset) {
      for (const candidate of srcset.split(",")) {
        add(candidate.trim().split(/\s+/)[0] ?? null);
      }
    }
  } else if (media.tagName === "VIDEO") {
    add(media.getAttribute("poster"));
  } else if (media.tagName === "IFRAME") {
    add(youtubeThumbnailUrl(media.getAttribute("src") ?? "", articleUrl));
  }
  return candidates;
}

export function extractArticleThumbnails(
  html: string,
  articleUrl: string,
): string[] {
  const document = new DOMParser().parseFromString(html, "text/html");
  const article = document.querySelector("article");
  if (!article) return [];
  const candidates: string[] = [];
  for (const media of article.querySelectorAll("img, video, iframe")) {
    if (media.closest(".toc")) continue;
    if (media.tagName === "IMG") {
      const width = Number(media.getAttribute("width"));
      const height = Number(media.getAttribute("height"));
      if (width > 0 && height > 0 && (width < 96 || height < 54)) continue;
      const sources = mediaSourceCandidates(media, articleUrl).filter(
        (source) => {
          const fileName = new URL(source).pathname
            .split("/")
            .pop()
            ?.toLowerCase();
          return (
            !fileName?.startsWith("avatar") && !fileName?.startsWith("favicon")
          );
        },
      );
      for (const source of sources) {
        if (!candidates.includes(source)) candidates.push(source);
      }
      continue;
    }
    for (const source of mediaSourceCandidates(media, articleUrl)) {
      if (!candidates.includes(source)) candidates.push(source);
    }
  }
  return candidates;
}

export function readCachedBlogThumbnail(
  articleUrl: string,
): CachedBlogThumbnail | null {
  try {
    const value = localStorage.getItem(thumbnailCacheKey(articleUrl));
    if (!value) return null;
    const parsed = JSON.parse(value) as CachedBlogThumbnail;
    if (!Number.isFinite(parsed.updatedAt)) return null;
    const urls = parsed.urls ?? (parsed.url ? [parsed.url] : []);
    const safeUrls = urls.filter((value) => {
      try {
        return new URL(value).protocol === "https:";
      } catch {
        return false;
      }
    });
    if (parsed.url === null && safeUrls.length === 0) return parsed;
    return { ...parsed, urls: safeUrls, url: safeUrls[0] ?? null };
  } catch {
    return null;
  }
}

function saveCachedBlogThumbnail(
  articleUrl: string,
  thumbnail: CachedBlogThumbnail,
): void {
  try {
    localStorage.setItem(
      thumbnailCacheKey(articleUrl),
      JSON.stringify(thumbnail),
    );
  } catch {}
}

export async function getBlogArticleThumbnails(
  articleUrl: string,
): Promise<string[]> {
  const cachedThumbnail = readCachedBlogThumbnail(articleUrl);
  if (
    cachedThumbnail &&
    Date.now() - cachedThumbnail.updatedAt < THUMBNAIL_STALE_AFTER_MS
  ) {
    return (
      cachedThumbnail.urls ?? (cachedThumbnail.url ? [cachedThumbnail.url] : [])
    );
  }

  const cachedDocument = readCachedBlogDocument(articleUrl);
  const html = cachedDocument?.html ?? (await refreshBlogDocument(articleUrl));
  const urls = extractArticleThumbnails(html, articleUrl);
  saveCachedBlogThumbnail(articleUrl, {
    url: urls[0] ?? null,
    urls,
    updatedAt: Date.now(),
  });
  return urls;
}
