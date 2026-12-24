const API_ROOT = "https://api.fxtwitter.com/2";
const CACHE_KEY = "weekbox:twitter-news:v1";
export const TWITTER_NEWS_STALE_AFTER_MS = 15 * 60 * 1000;

export const APPROVED_TWITTER_ACCOUNTS = [
  {
    handle: "FNF_Developers",
    id: "1761614539559194624",
    label: "FNF Developers",
  },
  {
    handle: "News_Funkin",
    id: "1450177954084839843",
    label: "Funkin' News",
  },
] as const;

type ApprovedHandle = (typeof APPROVED_TWITTER_ACCOUNTS)[number]["handle"];

export interface TwitterNewsMedia {
  kind: "image" | "video" | "gif";
  url: string;
  mimeType: "video/mp4" | null;
  thumbnailUrl: string | null;
  width: number;
  height: number;
  altText: string;
}

export interface TwitterNewsPost {
  id: string;
  url: string;
  text: string;
  createdTimestamp: number;
  authorId: string;
  handle: ApprovedHandle;
  displayName: string;
  avatarUrl: string | null;
  media: TwitterNewsMedia[];
}

interface TwitterNewsCache {
  posts: TwitterNewsPost[];
  cursors: Partial<Record<ApprovedHandle, PaginationCursor>>;
  updatedAtByHandle: Partial<Record<ApprovedHandle, number>>;
  updatedAt: number;
}

type PaginationCursor =
  | { state: "uninitialized" }
  | { state: "available"; value: string }
  | { state: "exhausted" };

interface TimelinePage {
  handle: ApprovedHandle;
  posts: TwitterNewsPost[];
  cursorBottom: string | null;
  error: string | null;
}

export interface TwitterNewsRefreshResult {
  cache: TwitterNewsCache;
  unavailableAccounts: ApprovedHandle[];
  errors: string[];
}

const retryState = new Map<
  ApprovedHandle,
  { failures: number; retryAt: number }
>();
const refreshRequests = new Map<boolean, Promise<TwitterNewsRefreshResult>>();
let refreshQueue: Promise<void> = Promise.resolve();

class TwitterApiError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly retryAfterMs: number | null = null,
  ) {
    super(message);
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function safeHttpsUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

function validReplyingTo(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.status === "string" &&
    value.status.length > 0 &&
    typeof value.screen_name === "string" &&
    value.screen_name.length > 0
  );
}

function validRepostedBy(value: unknown): boolean {
  return (
    isRecord(value) &&
    ((typeof value.id === "string" && value.id.length > 0) ||
      (typeof value.screen_name === "string" && value.screen_name.length > 0))
  );
}

function validQuote(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (value.type === "tombstone") return true;
  return typeof value.id === "string" && value.id.length > 0;
}

function safeMp4Url(value: unknown): string | null {
  const url = safeHttpsUrl(value);
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.hostname === "video.twimg.com" &&
      /\.mp4$/i.test(parsed.pathname)
      ? url
      : null;
  } catch {
    return null;
  }
}

function compatibleVideoUrl(value: Record<string, unknown>): string | null {
  const formats = Array.isArray(value.formats)
    ? value.formats.filter(isRecord)
    : [];
  const mp4Formats = formats.filter(
    (format) =>
      format.container === "mp4" &&
      (format.codec === "h264" || typeof format.codec !== "string") &&
      safeMp4Url(format.url),
  );
  const browserSizedFormats = mp4Formats.filter((format) => {
    if (typeof format.width === "number") return format.width <= 1280;
    const match =
      typeof format.url === "string" &&
      new URL(format.url).pathname.match(/\/(\d{3,4})x\d{3,4}\//);
    return match ? Number(match[1]) <= 1280 : false;
  });
  const preferredFormats = browserSizedFormats.length
    ? browserSizedFormats
    : mp4Formats;
  preferredFormats.sort(
    (a, b) =>
      (typeof b.bitrate === "number" ? b.bitrate : 0) -
      (typeof a.bitrate === "number" ? a.bitrate : 0),
  );
  return safeMp4Url(preferredFormats[0]?.url) ?? safeMp4Url(value.url);
}

function mediaFromStatus(status: Record<string, unknown>): TwitterNewsMedia[] {
  if (!isRecord(status.media)) return [];
  const media = status.media;
  const videos = Array.isArray(media.videos)
    ? media.videos.filter(isRecord)
    : [];
  const values = Array.isArray(media.all)
    ? media.all.map((value) => {
        if (
          !isRecord(value) ||
          (value.type !== "video" && value.type !== "gif")
        ) {
          return value;
        }
        const detail = videos.find(
          (video) =>
            (typeof value.id === "string" && video.id === value.id) ||
            (typeof value.url === "string" && video.url === value.url),
        );
        return detail ? { ...value, ...detail } : value;
      })
    : [...(Array.isArray(media.photos) ? media.photos : []), ...videos];
  const output: TwitterNewsMedia[] = [];
  for (const item of values) {
    if (!isRecord(item)) continue;
    const kind =
      item.type === "photo" || item.type === "mosaic_photo"
        ? "image"
        : item.type === "gif"
          ? "gif"
          : item.type === "video"
            ? "video"
            : null;
    const url =
      kind === "video" || kind === "gif"
        ? compatibleVideoUrl(item)
        : twitterPhotoUrl(item.url);
    if (!kind || !url) continue;
    output.push({
      kind,
      url,
      mimeType: kind === "video" || kind === "gif" ? "video/mp4" : null,
      thumbnailUrl: twitterPhotoUrl(item.thumbnail_url),
      width: typeof item.width === "number" ? item.width : 0,
      height: typeof item.height === "number" ? item.height : 0,
      altText: typeof item.altText === "string" ? item.altText : "",
    });
  }
  return output;
}

function twitterPhotoUrl(value: unknown): string | null {
  const url = safeHttpsUrl(value);
  if (!url) return null;
  try {
    return new URL(url).hostname === "pbs.twimg.com" ? url : null;
  } catch {
    return null;
  }
}

export function parseStandaloneTwitterPost(
  value: unknown,
): TwitterNewsPost | null {
  if (!isRecord(value) || value.type !== "status") return null;
  if (
    typeof value.id !== "string" ||
    !/^\d+$/.test(value.id) ||
    typeof value.text !== "string" ||
    typeof value.created_timestamp !== "number" ||
    !Number.isFinite(value.created_timestamp) ||
    value.created_timestamp <= 0 ||
    validReplyingTo(value.replying_to) ||
    validRepostedBy(value.reposted_by) ||
    validQuote(value.quote)
  ) {
    return null;
  }
  const author = isRecord(value.author) ? value.author : null;
  if (
    !author ||
    typeof author.id !== "string" ||
    typeof author.screen_name !== "string"
  ) {
    return null;
  }
  const authorHandle = author.screen_name;
  const account = APPROVED_TWITTER_ACCOUNTS.find(
    (candidate) =>
      candidate.id === author.id &&
      candidate.handle.toLowerCase() === authorHandle.toLowerCase(),
  );
  if (!account) return null;
  const url = safeHttpsUrl(value.url);
  if (!url) return null;
  try {
    const parsedUrl = new URL(url);
    const expectedPath = new RegExp(
      `^/${account.handle}/status/${value.id}(?:/|$)`,
      "i",
    );
    if (
      !["x.com", "www.x.com", "twitter.com", "www.twitter.com"].includes(
        parsedUrl.hostname,
      ) ||
      !expectedPath.test(parsedUrl.pathname)
    ) {
      return null;
    }
  } catch {
    return null;
  }
  return {
    id: value.id,
    url,
    text: value.text,
    createdTimestamp: value.created_timestamp,
    authorId: account.id,
    handle: account.handle,
    displayName:
      typeof author.name === "string" && author.name.trim()
        ? author.name.trim()
        : account.label,
    avatarUrl: twitterPhotoUrl(author.avatar_url),
    media: mediaFromStatus(value),
  };
}

function cachedPost(value: unknown): TwitterNewsPost | null {
  if (!isRecord(value) || typeof value.handle !== "string") return null;
  const account = APPROVED_TWITTER_ACCOUNTS.find(
    (item) => item.handle === value.handle,
  );
  if (
    !account ||
    typeof value.id !== "string" ||
    !/^\d+$/.test(value.id) ||
    typeof value.text !== "string" ||
    typeof value.createdTimestamp !== "number" ||
    !Number.isFinite(value.createdTimestamp) ||
    value.createdTimestamp <= 0 ||
    value.authorId !== account.id ||
    typeof value.displayName !== "string"
  )
    return null;
  const url = safeHttpsUrl(value.url);
  if (!url || !Array.isArray(value.media)) return null;
  try {
    const parsed = new URL(url);
    if (
      !["x.com", "www.x.com", "twitter.com", "www.twitter.com"].includes(
        parsed.hostname,
      ) ||
      !new RegExp(`^/${account.handle}/status/${value.id}(?:/|$)`, "i").test(
        parsed.pathname,
      )
    )
      return null;
  } catch {
    return null;
  }
  const media = value.media.flatMap((item): TwitterNewsMedia[] => {
    if (
      !isRecord(item) ||
      !["image", "video", "gif"].includes(String(item.kind))
    )
      return [];
    const kind = item.kind as TwitterNewsMedia["kind"];
    const source =
      kind === "image" ? twitterPhotoUrl(item.url) : safeMp4Url(item.url);
    if (!source) return [];
    return [
      {
        kind,
        url: source,
        mimeType: kind === "image" ? null : "video/mp4",
        thumbnailUrl: twitterPhotoUrl(item.thumbnailUrl),
        width: typeof item.width === "number" ? item.width : 0,
        height: typeof item.height === "number" ? item.height : 0,
        altText: typeof item.altText === "string" ? item.altText : "",
      },
    ];
  });
  return {
    id: value.id,
    url,
    text: value.text,
    createdTimestamp: value.createdTimestamp,
    authorId: account.id,
    handle: account.handle,
    displayName: value.displayName,
    avatarUrl: twitterPhotoUrl(value.avatarUrl),
    media,
  };
}

function validatedPosts(values: unknown[], cached = false): TwitterNewsPost[] {
  const posts = values
    .map((value) =>
      cached ? cachedPost(value) : parseStandaloneTwitterPost(value),
    )
    .filter((post): post is TwitterNewsPost => post !== null);
  return [...new Map(posts.map((post) => [post.id, post])).values()].sort(
    (a, b) => b.createdTimestamp - a.createdTimestamp,
  );
}

function readCacheValue(value: unknown): TwitterNewsCache | null {
  if (!isRecord(value) || !Array.isArray(value.posts)) return null;
  const posts = validatedPosts(value.posts, true);
  const cursors: TwitterNewsCache["cursors"] = {};
  if (isRecord(value.cursors)) {
    for (const account of APPROVED_TWITTER_ACCOUNTS) {
      const cursor = value.cursors[account.handle];
      if (
        typeof cursor === "string" &&
        cursor.trim() &&
        cursor.length <= 2048
      ) {
        cursors[account.handle] = { state: "available", value: cursor.trim() };
      } else if (
        isRecord(cursor) &&
        cursor.state === "available" &&
        typeof cursor.value === "string" &&
        cursor.value.trim() &&
        cursor.value.length <= 2048
      ) {
        cursors[account.handle] = {
          state: "available",
          value: cursor.value.trim(),
        };
      } else if (isRecord(cursor) && cursor.state === "exhausted") {
        cursors[account.handle] = { state: "exhausted" };
      } else if (isRecord(cursor) && cursor.state === "uninitialized") {
        cursors[account.handle] = { state: "uninitialized" };
      }
    }
  }
  const updatedAt = typeof value.updatedAt === "number" ? value.updatedAt : 0;
  const updatedAtByHandle: TwitterNewsCache["updatedAtByHandle"] = {};
  if (isRecord(value.updatedAtByHandle)) {
    for (const account of APPROVED_TWITTER_ACCOUNTS) {
      const timestamp = value.updatedAtByHandle[account.handle];
      if (
        typeof timestamp === "number" &&
        Number.isFinite(timestamp) &&
        timestamp > 0
      ) {
        updatedAtByHandle[account.handle] = timestamp;
      }
    }
  }
  return { posts, cursors, updatedAtByHandle, updatedAt };
}

export function readCachedTwitterNews(): TwitterNewsCache | null {
  try {
    const value = localStorage.getItem(CACHE_KEY);
    return value ? readCacheValue(JSON.parse(value)) : null;
  } catch {
    return null;
  }
}

function writeCache(cache: TwitterNewsCache): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {}
}

export function isTwitterNewsStale(cache: TwitterNewsCache | null): boolean {
  return (
    !cache ||
    APPROVED_TWITTER_ACCOUNTS.some((account) => {
      const updatedAt = cache.updatedAtByHandle[account.handle] ?? 0;
      return (
        !Number.isFinite(updatedAt) ||
        Date.now() - updatedAt >= TWITTER_NEWS_STALE_AFTER_MS
      );
    })
  );
}

async function readJsonResponse(response: Response): Promise<unknown> {
  if (!response.ok) {
    let message = `HTTP ${response.status}`;
    try {
      const errorPayload: unknown = await response.json();
      if (isRecord(errorPayload) && typeof errorPayload.message === "string") {
        message = errorPayload.message;
      }
    } catch {}
    const retryAfter = response.headers.get("retry-after");
    let retryAfterMs: number | null = null;
    if (retryAfter) {
      const seconds = Number(retryAfter);
      const date = Date.parse(retryAfter);
      if (Number.isFinite(seconds) && seconds >= 0)
        retryAfterMs = seconds * 1000;
      else if (Number.isFinite(date))
        retryAfterMs = Math.max(0, date - Date.now());
    }
    throw new TwitterApiError(
      `FxTwitter HTTP error (${response.status}): ${message}`,
      response.status === 408 ||
        response.status === 425 ||
        response.status === 429 ||
        response.status >= 500,
      retryAfterMs,
    );
  }
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error("FxTwitter returned invalid JSON.");
  }
  if (
    isRecord(payload) &&
    typeof payload.code === "number" &&
    payload.code >= 400
  ) {
    const message =
      typeof payload.message === "string" ? payload.message : "API error";
    throw new TwitterApiError(
      `FxTwitter JSON API error (${payload.code}): ${message}`,
      payload.code === 408 ||
        payload.code === 425 ||
        payload.code === 429 ||
        payload.code >= 500,
    );
  }
  return payload;
}

async function fetchTimeline(
  account: (typeof APPROVED_TWITTER_ACCOUNTS)[number],
  since: number | null,
  cursor: string | null = null,
): Promise<TimelinePage> {
  const { handle } = account;
  const retry = retryState.get(handle);
  if (retry && Date.now() < retry.retryAt) {
    return {
      handle,
      posts: [],
      cursorBottom: null,
      error: `retry available in ${Math.ceil((retry.retryAt - Date.now()) / 1000)}s`,
    };
  }
  const query = new URLSearchParams({ count: "30" });
  query.set("with_replies", "1");
  if (since !== null && cursor === null) query.set("since", String(since));
  if (cursor) query.set("cursor", cursor);
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt += 1)
    try {
      const response = await fetch(
        `${API_ROOT}/profile/${encodeURIComponent(`id:${account.id}`)}/statuses?${query}`,
        {
          headers: { Accept: "application/json" },
          signal: AbortSignal.timeout(12000),
        },
      );
      if (response.status === 204) {
        retryState.delete(handle);
        return { handle, posts: [], cursorBottom: null, error: null };
      }
      const payload = await readJsonResponse(response);
      if (!isRecord(payload) || !Array.isArray(payload.results)) {
        throw new Error("FxTwitter returned an unexpected timeline response.");
      }
      if (typeof payload.code === "number" && payload.code !== 200) {
        throw new Error(`FxTwitter JSON API error (${payload.code}).`);
      }
      const cursorValue = isRecord(payload.cursor)
        ? payload.cursor.bottom
        : null;
      const cursorBottom =
        typeof cursorValue === "string" &&
        cursorValue.trim() &&
        cursorValue.length <= 2048
          ? cursorValue.trim()
          : null;
      retryState.delete(handle);
      return {
        handle,
        posts: validatedPosts(payload.results),
        cursorBottom,
        error: null,
      };
    } catch (error) {
      lastError = error;
      if (error instanceof TwitterApiError && error.retryAfterMs !== null) {
        retryState.set(handle, {
          failures: (retryState.get(handle)?.failures ?? 0) + 1,
          retryAt: Date.now() + error.retryAfterMs,
        });
        break;
      }
      if (
        attempt < 2 &&
        (!(error instanceof TwitterApiError) || error.retryable)
      )
        await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
      else break;
    }
  const failures = (retryState.get(handle)?.failures ?? 0) + 1;
  const retryAt =
    Date.now() + Math.min(15 * 60_000, 15_000 * 2 ** Math.min(failures - 1, 6));
  retryState.set(handle, { failures, retryAt });
  return {
    handle,
    posts: [],
    cursorBottom: null,
    error:
      lastError instanceof Error
        ? lastError.message
        : "Timeline request failed.",
  };
}

function mergePosts(...groups: TwitterNewsPost[][]): TwitterNewsPost[] {
  return [
    ...new Map(groups.flat().map((post) => [post.id, post])).values(),
  ].sort((a, b) => b.createdTimestamp - a.createdTimestamp);
}

async function refreshTwitterNewsInner(
  cached: TwitterNewsCache | null,
  older = false,
): Promise<TwitterNewsRefreshResult> {
  const base = cached ?? {
    posts: [],
    cursors: {},
    updatedAtByHandle: {},
    updatedAt: 0,
  };
  const newestByHandle = new Map<ApprovedHandle, number>();
  for (const post of base.posts) {
    newestByHandle.set(
      post.handle,
      Math.max(newestByHandle.get(post.handle) ?? 0, post.createdTimestamp),
    );
  }
  const timelinePages = await Promise.all(
    APPROVED_TWITTER_ACCOUNTS.filter(
      (account) =>
        !older || base.cursors[account.handle]?.state === "available",
    ).map((account) => {
      const pagination = base.cursors[account.handle];
      return fetchTimeline(
        account,
        older
          ? null
          : newestByHandle.has(account.handle)
            ? Math.max(0, (newestByHandle.get(account.handle) ?? 0) - 1)
            : null,
        older && pagination?.state === "available" ? pagination.value : null,
      );
    }),
  );
  const failedHandles = timelinePages
    .filter((page) => page.error)
    .map((page) => page.handle);
  const errors = timelinePages.flatMap((page) =>
    page.error ? [`@${page.handle}: ${page.error}`] : [],
  );

  const cursors = { ...base.cursors };
  const updatedAtByHandle = { ...base.updatedAtByHandle };
  for (const page of timelinePages) {
    if (page.error) continue;
    if (!older) updatedAtByHandle[page.handle] = Date.now();
    if (older) {
      cursors[page.handle] = page.cursorBottom
        ? { state: "available", value: page.cursorBottom }
        : { state: "exhausted" };
    } else if (!cursors[page.handle]) {
      cursors[page.handle] = page.cursorBottom
        ? { state: "available", value: page.cursorBottom }
        : { state: "exhausted" };
    }
  }
  const nextCache = readCacheValue({
    posts: mergePosts(base.posts, ...timelinePages.map((page) => page.posts)),
    cursors,
    updatedAtByHandle,
    updatedAt: Math.max(
      0,
      ...Object.values(updatedAtByHandle).filter(
        (time): time is number => typeof time === "number",
      ),
    ),
  }) ?? {
    posts: base.posts,
    cursors,
    updatedAtByHandle,
    updatedAt: base.updatedAt,
  };
  writeCache(nextCache);
  return { cache: nextCache, unavailableAccounts: failedHandles, errors };
}

export function refreshTwitterNews(
  cached: TwitterNewsCache | null,
  older = false,
): Promise<TwitterNewsRefreshResult> {
  const existing = refreshRequests.get(older);
  if (existing) return existing;
  const request = refreshQueue
    .then(() =>
      refreshTwitterNewsInner(readCachedTwitterNews() ?? cached, older),
    )
    .finally(() => {
      if (refreshRequests.get(older) === request) refreshRequests.delete(older);
    });
  refreshQueue = request.then(
    () => undefined,
    () => undefined,
  );
  refreshRequests.set(older, request);
  return request;
}
