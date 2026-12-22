import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import {
  getBlogArticleThumbnails,
  readCachedBlogThumbnail,
  type BlogArticleSummary,
} from "core/native/news/newsService";
import {
  NewsSourceTabs,
  type NewsSource,
} from "features/community/news/NewsSourceTabs";

function displayTitle(title: string): string {
  return title
    .replace(
      /^(?:WEEK OF\s+)?\d{4}[/-]\d{2}[/-]\d{2}\s*[-:\u2013\u2014]\s*/i,
      "",
    )
    .trim();
}

function groupArticlesByYear(
  articles: BlogArticleSummary[],
): Array<[number, BlogArticleSummary[]]> {
  const groups = new Map<number, BlogArticleSummary[]>();
  for (const article of articles) {
    const year = new Date(article.publishedAt).getUTCFullYear();
    if (!Number.isFinite(year)) continue;
    groups.set(year, [...(groups.get(year) ?? []), article]);
  }
  return [...groups.entries()].sort(([a], [b]) => b - a);
}

function TimelineDate({ article }: { article: BlogArticleSummary }) {
  const date = new Date(article.publishedAt);
  return (
    <time
      dateTime={article.publishedAt}
      className="relative z-[1] flex w-full flex-col items-center bg-[var(--wb-bg-stage)] leading-none"
    >
      <span className="font-[var(--wb-font-primary)] text-[1.625rem] font-semibold text-[var(--wb-text-primary)]">
        {Number.isNaN(date.getTime())
          ? "--"
          : new Intl.DateTimeFormat(undefined, {
              day: "2-digit",
              timeZone: "UTC",
            }).format(date)}
      </span>
      <span className="mt-[0.25rem] text-[0.6875rem] font-medium uppercase tracking-[0.04em] text-[var(--wb-text-muted)]">
        {Number.isNaN(date.getTime())
          ? ""
          : new Intl.DateTimeFormat(undefined, {
              month: "short",
              timeZone: "UTC",
            }).format(date)}
      </span>
    </time>
  );
}

function TimelineArticle({
  article,
  featured,
  allowThumbnail,
  onSelect,
}: {
  article: BlogArticleSummary;
  featured: boolean;
  allowThumbnail: boolean;
  onSelect: (article: BlogArticleSummary) => void;
}) {
  const articleRef = useRef<HTMLButtonElement>(null);
  const [thumbnailUrls, setThumbnailUrls] = useState<string[]>(() => {
    if (!allowThumbnail) return [];
    const cached = readCachedBlogThumbnail(article.id);
    return article.thumbnailUrl
      ? [article.thumbnailUrl]
      : (cached?.urls ?? (cached?.url ? [cached.url] : []));
  });
  const [thumbnailIndex, setThumbnailIndex] = useState(0);

  useEffect(() => {
    if (!allowThumbnail) {
      setThumbnailUrls([]);
      return;
    }
    const cached = readCachedBlogThumbnail(article.id);
    if (cached) {
      const cachedUrls = cached.urls ?? (cached.url ? [cached.url] : []);
      setThumbnailUrls(
        article.thumbnailUrl && !cachedUrls.includes(article.thumbnailUrl)
          ? [article.thumbnailUrl, ...cachedUrls]
          : cachedUrls,
      );
    } else if (article.thumbnailUrl) {
      setThumbnailUrls([article.thumbnailUrl]);
    }
    let active = true;
    let requested = false;
    const discover = () => {
      if (requested) return;
      requested = true;
      void getBlogArticleThumbnails(article.id)
        .then((urls) => {
          if (active) {
            const candidates = article.thumbnailUrl
              ? [
                  article.thumbnailUrl,
                  ...urls.filter((url) => url !== article.thumbnailUrl),
                ]
              : urls;
            setThumbnailUrls(candidates);
            setThumbnailIndex(0);
          }
        })
        .catch(() => undefined);
    };
    const target = articleRef.current;
    if (!target || typeof IntersectionObserver === "undefined") {
      discover();
    } else {
      const observer = new IntersectionObserver(
        ([entry]) => {
          if (!entry.isIntersecting) return;
          observer.disconnect();
          discover();
        },
        { rootMargin: "240px 0px" },
      );
      observer.observe(target);
      return () => {
        active = false;
        observer.disconnect();
      };
    }
    return () => {
      active = false;
    };
  }, [allowThumbnail, article.id, article.thumbnailUrl]);

  const thumbnailUrl = thumbnailUrls[thumbnailIndex] ?? null;

  return (
    <button
      ref={articleRef}
      type="button"
      data-cursor="pointer"
      aria-label={`Open ${displayTitle(article.title)}`}
      onClick={() => onSelect(article)}
      className={`group w-full min-w-0 border-0 text-left text-[var(--wb-text-primary)] cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wb-accent)] ${
        featured
          ? "flex flex-row-reverse items-center gap-[0.875rem] rounded-[0.5rem] bg-[var(--wb-bg-surface)] p-[0.875rem] hover:bg-[var(--wb-bg-surface-hover)]"
          : "flex flex-row-reverse items-center gap-[0.75rem] rounded-[0.5rem] bg-[var(--wb-bg-surface)] p-[0.625rem] hover:bg-[var(--wb-bg-surface-hover)]"
      }`}
    >
      {thumbnailUrl && (
        <div
          className={`aspect-video flex-none overflow-hidden rounded-[0.375rem] bg-[var(--wb-bg-control)] ${
            featured ? "w-[clamp(7rem,24vw,15rem)]" : "w-[6.5rem] sm:w-[7.5rem]"
          }`}
        >
          <img
            src={thumbnailUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
            onError={() => setThumbnailIndex((index) => index + 1)}
          />
        </div>
      )}
      <span className="flex min-w-0 flex-1 flex-col items-start gap-[0.375rem]">
        <span
          className={`font-[var(--wb-font-primary)] leading-tight text-[var(--wb-text-topbar)] group-hover:text-[var(--wb-accent)] ${
            featured
              ? "text-[clamp(1.125rem,2.2vw,1.625rem)]"
              : "text-[0.9375rem]"
          }`}
        >
          {displayTitle(article.title)}
        </span>
        {article.readingMinutes !== null && (
          <span className="font-[var(--wb-font-secondary)] text-[0.6875rem] text-[var(--wb-text-muted)]">
            {article.readingMinutes} min read
          </span>
        )}
        {article.summary && (
          <span
            className={`font-[var(--wb-font-secondary)] text-[0.8125rem] leading-relaxed text-[var(--wb-text-muted)] ${
              featured ? "line-clamp-3" : "line-clamp-2"
            }`}
          >
            {article.summary}
          </span>
        )}
      </span>
    </button>
  );
}

export function NewsTimeline({
  articles,
  listLoading,
  refreshing,
  error,
  onRefresh,
  onSelect,
  onSourceChange,
}: {
  articles: BlogArticleSummary[];
  listLoading: boolean;
  refreshing: boolean;
  error: string | null;
  onRefresh: () => void;
  onSelect: (article: BlogArticleSummary) => void;
  onSourceChange: (source: NewsSource) => void;
}) {
  const yearGroups = groupArticlesByYear(articles);
  const latestId = articles[0]?.id;
  const thumbnailArticleIds = new Set(articles.slice(0, 5).map(({ id }) => id));
  return (
    <section
      className="flex min-h-0 w-full flex-1 flex-col overflow-x-hidden overflow-y-auto p-[clamp(1rem,2.5vw,1.75rem)]"
      aria-label="News"
    >
      <div className="mx-auto flex w-full max-w-[72rem] flex-col gap-[1rem]">
        <div className="flex flex-wrap items-center justify-between gap-[0.5rem]">
          <NewsSourceTabs source="blog" onChange={onSourceChange} />
          <button
            type="button"
            data-cursor="pointer"
            aria-label="Refresh Funkin' Blog"
            title="Refresh blog posts"
            onClick={onRefresh}
            disabled={refreshing}
            className="grid h-[2rem] w-[2rem] place-items-center rounded-[0.375rem] border-0 bg-transparent text-[var(--wb-text-muted)] transition-colors hover:bg-[var(--wb-bg-control)] hover:text-[var(--wb-text-topbar)] disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw aria-hidden="true" className="h-[1rem] w-[1rem]" />
          </button>
        </div>

        {error && (
          <p
            role="status"
            className="rounded-[0.375rem] bg-[var(--wb-bg-surface)] px-[0.875rem] py-[0.625rem] text-[0.8125rem] text-[var(--wb-text-muted)]"
          >
            Showing saved posts when available. {error}
          </p>
        )}

        <div
          id="news-source-panel"
          role="tabpanel"
          aria-labelledby="news-source-funkin-blog"
          className="flex flex-col gap-[1.25rem]"
        >
          {yearGroups.map(([year, yearArticles]) => (
            <section key={year} aria-labelledby={`news-year-${year}`}>
              <h2
                id={`news-year-${year}`}
                className="mb-[0.75rem] font-[var(--wb-font-primary)] text-[1rem] font-semibold text-[var(--wb-text-muted)]"
              >
                {year}
              </h2>
              <div className="relative flex flex-col gap-[0.625rem] before:absolute before:bottom-[0.75rem] before:left-[4rem] before:top-[0.75rem] before:w-px before:bg-[var(--wb-border-subtle)] before:content-['']">
                {yearArticles.map((article) => (
                  <div
                    key={article.id}
                    className="grid grid-cols-[3rem_1rem_minmax(0,1fr)] items-start gap-x-[0.5rem]"
                  >
                    <TimelineDate article={article} />
                    <span
                      className="relative z-[1] flex justify-center pt-[0.75rem]"
                      aria-hidden="true"
                    >
                      <span className="h-[0.5rem] w-[0.5rem] rounded-full bg-[var(--wb-accent-muted)] ring-[0.25rem] ring-[var(--wb-bg-stage)]" />
                    </span>
                    <TimelineArticle
                      article={article}
                      featured={article.id === latestId}
                      allowThumbnail={thumbnailArticleIds.has(article.id)}
                      onSelect={onSelect}
                    />
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>

        {listLoading && articles.length === 0 && (
          <p className="py-[1rem] text-[0.875rem] text-[var(--wb-text-muted)]">
            Loading official blog posts...
          </p>
        )}
        {!listLoading && articles.length === 0 && !error && (
          <p className="py-[1rem] text-[0.875rem] text-[var(--wb-text-muted)]">
            No blog posts are available right now.
          </p>
        )}
      </div>
    </section>
  );
}
