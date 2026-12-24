import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, RefreshCw } from "lucide-react";
import { convertFileSrc, invoke, isTauri } from "@tauri-apps/api/core";
import {
  openExternalLink,
  type GalleryItem,
} from "features/browse/mod-details/modDetailsUtils";
import { ModMediaGallery } from "features/browse/mod-details/ModMediaGallery";
import { formatLocalizedDate } from "core/i18n";
import {
  APPROVED_TWITTER_ACCOUNTS,
  isTwitterNewsStale,
  readCachedTwitterNews,
  refreshTwitterNews,
  type TwitterNewsPost,
} from "core/native/news/twitterService";
import {
  NewsSourceTabs,
  type NewsSource,
} from "features/community/news/NewsSourceTabs";

function linkedText(text: string) {
  const tokens = text.split(/(https?:\/\/[^\s]+)/g);
  return tokens.map((token, index) => {
    if (!/^https?:\/\//i.test(token)) {
      return token
        .split("\n")
        .flatMap((line, lineIndex, lines) =>
          lineIndex < lines.length - 1
            ? [line, <br key={`${index}-${lineIndex}`} />]
            : [line],
        );
    }
    const url = token.replace(/[.,!?;:]+$/, "");
    const suffix = token.slice(url.length);
    return (
      <span key={index}>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          data-cursor="pointer"
          onClick={(event) => openExternalLink(event, url)}
          className="text-[var(--wb-accent)] underline decoration-[var(--wb-accent-muted)] underline-offset-2 hover:decoration-[var(--wb-accent)]"
        >
          {url}
        </a>
        {suffix}
      </span>
    );
  });
}

function TweetText({ text }: { text: string }) {
  const textRef = useRef<HTMLDivElement | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useLayoutEffect(() => {
    const element = textRef.current;
    if (!element || expanded) return;

    const measure = () =>
      setOverflows(element.scrollHeight > element.clientHeight + 1);
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    void document.fonts.ready.then(measure);
    return () => observer.disconnect();
  }, [expanded, text]);

  return (
    <>
      <div
        ref={textRef}
        style={{ maxHeight: expanded ? undefined : "9.9em" }}
        className="mt-[0.75rem] overflow-hidden whitespace-pre-wrap break-words font-[family-name:var(--wb-font-secondary)] text-[1rem] font-normal leading-[1.65] text-[var(--wb-text-primary)]"
      >
        {linkedText(text)}
      </div>
      {overflows && (
        <button
          type="button"
          data-cursor="pointer"
          onClick={() => setExpanded((current) => !current)}
          className="mt-[0.375rem] border-0 bg-transparent p-0 font-[family-name:var(--wb-font-secondary)] text-[0.8125rem] text-[var(--wb-accent)] hover:underline cursor-pointer"
        >
          Show {expanded ? "less" : "more"}
        </button>
      )}
    </>
  );
}

function TwitterMedia({ post }: { post: TwitterNewsPost }) {
  const gallery = useMemo<GalleryItem[]>(
    () =>
      post.media.map((media) =>
        media.kind === "image"
          ? {
              kind: "image",
              url: media.url,
              thumbnailUrl: media.thumbnailUrl ?? media.url,
              width: media.width,
              height: media.height,
            }
          : {
              kind: "video",
              url: media.url,
              thumbnailUrl: media.thumbnailUrl ?? undefined,
              mimeType: media.mimeType ?? "video/mp4",
              width: media.width,
              height: media.height,
              loop: media.kind === "gif",
            },
      ),
    [post.media],
  );
  if (!gallery.length) return null;
  return (
    <div className="mt-[0.875rem]">
      <ModMediaGallery
        modId={0}
        modName={post.displayName}
        gallery={gallery}
        preserveAspectRatio
        loadVideo={async (url, forceRefresh = false) => {
          if (!isTauri()) return url;
          const path = await invoke<string>("cache_twitter_media", {
            url,
            forceRefresh,
          });
          return convertFileSrc(path);
        }}
      />
    </div>
  );
}

function TweetCard({ post }: { post: TwitterNewsPost }) {
  const date = new Date(post.createdTimestamp * 1000);
  return (
    <article className="rounded-[0.5rem] bg-[var(--wb-bg-surface)] p-[clamp(0.875rem,2vw,1.125rem)]">
      <header className="flex min-w-0 items-center gap-[0.75rem]">
        {post.avatarUrl ? (
          <img
            src={post.avatarUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-[2.5rem] w-[2.5rem] flex-none rounded-full object-cover"
          />
        ) : (
          <span
            aria-hidden="true"
            className="grid h-[2.5rem] w-[2.5rem] flex-none place-items-center rounded-full bg-[var(--wb-bg-control)] text-[0.75rem] text-[var(--wb-text-muted)]"
          >
            X
          </span>
        )}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-[family-name:var(--wb-font-primary)] text-[0.9375rem] leading-tight text-[var(--wb-text-topbar)]">
            {post.displayName}
          </span>
          <span className="truncate font-[family-name:var(--wb-font-secondary)] text-[0.75rem] text-[var(--wb-text-muted)]">
            @{post.handle}
          </span>
        </span>
        <time
          dateTime={date.toISOString()}
          className="flex-none font-[family-name:var(--wb-font-secondary)] text-[0.75rem] text-[var(--wb-text-muted)]"
        >
          {formatLocalizedDate(date, {
            month: "short",
            day: "numeric",
            year: "numeric",
          })}
        </time>
      </header>

      <TweetText text={post.text} />
      <TwitterMedia post={post} />

      <div className="mt-[0.75rem] flex justify-end">
        <a
          href={post.url}
          target="_blank"
          rel="noopener noreferrer"
          data-cursor="pointer"
          onClick={(event) => openExternalLink(event, post.url)}
          className="inline-flex items-center gap-[0.375rem] font-[family-name:var(--wb-font-secondary)] text-[0.75rem] text-[var(--wb-text-muted)] hover:text-[var(--wb-accent)]"
        >
          <ExternalLink
            aria-hidden="true"
            className="h-[0.875rem] w-[0.875rem]"
          />
          Open original post
        </a>
      </div>
    </article>
  );
}

export function TwitterNewsFeed({
  onSourceChange,
}: {
  onSourceChange: (source: NewsSource) => void;
}) {
  const [cache, setCache] = useState(() => readCachedTwitterNews());
  const [filter, setFilter] = useState<"all" | string>("all");
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(() =>
    isTwitterNewsStale(readCachedTwitterNews()),
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unavailableAccounts, setUnavailableAccounts] = useState<string[]>([]);

  const refresh = async (older = false) => {
    setRefreshing(true);
    setError(null);
    try {
      const result = await refreshTwitterNews(cache, older);
      setCache(result.cache);
      setUnavailableAccounts(result.unavailableAccounts);
      const unavailableLabels = result.unavailableAccounts.map(
        (handle) => `@${handle}`,
      );
      setNotice(
        unavailableLabels.length
          ? `FxTwitter is temporarily unavailable for ${unavailableLabels.join(" and ")}; saved posts remain visible.`
          : null,
      );
      if (result.errors.length > 0 && result.cache.posts.length === 0) {
        setError(
          "FxTwitter is temporarily unavailable. Saved posts will remain visible when available.",
        );
      }
    } catch (reason) {
      setUnavailableAccounts(
        APPROVED_TWITTER_ACCOUNTS.map((account) => account.handle),
      );
      setNotice(
        "FxTwitter is temporarily unavailable; saved posts remain visible.",
      );
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not refresh Twitter posts.",
      );
    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isTwitterNewsStale(cache)) void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const posts = useMemo(
    () =>
      cache?.posts.filter(
        (post) => filter === "all" || post.handle === filter,
      ) ?? [],
    [cache, filter],
  );
  const hasOlderCursor = Boolean(
    cache &&
    APPROVED_TWITTER_ACCOUNTS.some((account) => {
      const cursor = cache.cursors[account.handle];
      return cursor?.state === "available";
    }),
  );
  const selectedAccountUnavailable = unavailableAccounts.some(
    (handle) => filter === "all" || filter === handle,
  );

  return (
    <section
      id="news-source-panel"
      role="tabpanel"
      aria-labelledby="news-source-twitter"
      aria-label="Twitter news"
      className="flex min-h-0 w-full flex-1 flex-col overflow-x-hidden overflow-y-auto p-[clamp(1rem,2.5vw,1.75rem)]"
    >
      <div className="mx-auto flex w-full max-w-[72rem] flex-col gap-[1rem]">
        <div className="flex flex-wrap items-center justify-between gap-[0.5rem]">
          <NewsSourceTabs source="twitter" onChange={onSourceChange} />
          <button
            type="button"
            data-cursor="pointer"
            aria-label="Refresh Twitter posts"
            title="Refresh Twitter posts"
            onClick={() => void refresh()}
            disabled={refreshing}
            className="grid h-[2rem] w-[2rem] place-items-center rounded-[0.375rem] border-0 bg-transparent text-[var(--wb-text-muted)] transition-colors hover:bg-[var(--wb-bg-control)] hover:text-[var(--wb-text-topbar)] disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw aria-hidden="true" className="h-[1rem] w-[1rem]" />
          </button>
        </div>

        <div
          role="group"
          className="flex flex-wrap items-center gap-[0.375rem]"
          aria-label="Twitter account filters"
        >
          {[
            { id: "all", label: "All" },
            ...APPROVED_TWITTER_ACCOUNTS.map((account) => ({
              id: account.handle,
              label: account.label,
            })),
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              data-cursor="pointer"
              aria-pressed={filter === item.id}
              onClick={() => setFilter(item.id)}
              className={`rounded-[0.375rem] border-0 px-[0.75rem] py-[0.45rem] font-[family-name:var(--wb-font-secondary)] text-[0.8125rem] transition-colors cursor-pointer ${
                filter === item.id
                  ? "bg-[var(--wb-bg-surface-active)] text-[var(--wb-accent)]"
                  : "bg-transparent text-[var(--wb-text-muted)] hover:bg-[var(--wb-bg-surface)] hover:text-[var(--wb-text-topbar)]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {notice && (
          <p className="font-[family-name:var(--wb-font-secondary)] text-[0.75rem] text-[var(--wb-text-muted)]">
            {notice}
          </p>
        )}
        {error && (
          <p
            role="status"
            className="rounded-[0.375rem] bg-[var(--wb-bg-surface)] px-[0.875rem] py-[0.625rem] font-[family-name:var(--wb-font-secondary)] text-[0.8125rem] text-[var(--wb-text-muted)]"
          >
            {cache?.posts.length ? `Showing saved posts. ${error}` : error}
          </p>
        )}

        <div className="flex flex-col gap-[0.75rem]">
          {posts.map((post) => (
            <TweetCard key={post.id} post={post} />
          ))}
        </div>
        {loading && posts.length === 0 && (
          <p className="py-[1rem] font-[family-name:var(--wb-font-secondary)] text-[0.875rem] text-[var(--wb-text-muted)]">
            Loading Twitter posts...
          </p>
        )}
        {!loading && posts.length === 0 && !error && (
          <p className="py-[1rem] font-[family-name:var(--wb-font-secondary)] text-[0.875rem] text-[var(--wb-text-muted)]">
            {selectedAccountUnavailable
              ? "FxTwitter is temporarily unavailable for this account. Saved posts will remain visible when available."
              : "No posts are available for this account filter."}
          </p>
        )}
        {hasOlderCursor && (
          <button
            type="button"
            data-cursor="pointer"
            disabled={refreshing}
            onClick={() => void refresh(true)}
            className="self-center rounded-[0.375rem] bg-[var(--wb-bg-control)] px-[0.875rem] py-[0.5rem] font-[family-name:var(--wb-font-secondary)] text-[0.8125rem] text-[var(--wb-text-muted)] transition-colors hover:text-[var(--wb-accent)] disabled:opacity-50 cursor-pointer"
          >
            Load older posts
          </button>
        )}
      </div>
    </section>
  );
}
