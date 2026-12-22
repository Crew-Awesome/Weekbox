import { useEffect, useState } from "react";
import { ArrowLeft, Clock3, ExternalLink } from "lucide-react";
import { isTauri } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  isBlogDocumentStale,
  NEWS_BLOG_URL,
  parseBlogArticle,
  parseBlogListing,
  readCachedBlogDocument,
  refreshBlogDocument,
  type BlogArticleSummary,
  type ParsedBlogArticle,
} from "core/native/news/newsService";
import { BlogArticleBody } from "features/community/news/BlogArticleBody";
import { NewsTimeline } from "features/community/news/NewsTimeline";
import { TwitterNewsFeed } from "features/community/news/TwitterNewsFeed";
import type { NewsSource } from "features/community/news/NewsSourceTabs";

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function ArticleMeta({
  article,
  showDate = false,
}: {
  article: BlogArticleSummary;
  showDate?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-[1rem] gap-y-[0.375rem] font-[var(--wb-font-secondary)] text-[0.75rem] text-[var(--wb-text-muted)]">
      {showDate && <span>{formatDate(article.publishedAt)}</span>}
      {article.readingMinutes !== null && (
        <span className="inline-flex items-center gap-[0.375rem]">
          <Clock3 aria-hidden="true" className="h-[0.875rem] w-[0.875rem]" />
          {article.readingMinutes} min read
        </span>
      )}
    </div>
  );
}

function openOriginal(event: React.MouseEvent<HTMLAnchorElement>, url: string) {
  if (!isTauri()) return;
  event.preventDefault();
  void openUrl(url).catch(() => undefined);
}

export function NewsView() {
  const [source, setSource] = useState<NewsSource>("blog");
  const [initialArticles] = useState<BlogArticleSummary[] | null>(() => {
    const cached = readCachedBlogDocument(NEWS_BLOG_URL);
    if (!cached) return null;
    try {
      return parseBlogListing(cached.html);
    } catch {
      return null;
    }
  });
  const [articles, setArticles] = useState<BlogArticleSummary[]>(
    () => initialArticles ?? [],
  );
  const [selected, setSelected] = useState<BlogArticleSummary | null>(null);
  const [articleContent, setArticleContent] =
    useState<ParsedBlogArticle | null>(null);
  const [listLoading, setListLoading] = useState(initialArticles === null);
  const [articleLoading, setArticleLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const cached = readCachedBlogDocument(NEWS_BLOG_URL);
    const hasUsableCache = initialArticles !== null;
    if (!isBlogDocumentStale(cached) && hasUsableCache) {
      return () => {
        active = false;
      };
    }

    void refreshBlogDocument(NEWS_BLOG_URL)
      .then((html) => {
        if (!active) return;
        setArticles(parseBlogListing(html));
        setError(null);
        setListLoading(false);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        if (!hasUsableCache) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Could not load the official blog.",
          );
        }
        setListLoading(false);
      });
    return () => {
      active = false;
    };
  }, [initialArticles]);

  useEffect(() => {
    if (!selected) {
      setArticleContent(null);
      setArticleLoading(false);
      return;
    }
    let active = true;
    const cached = readCachedBlogDocument(selected.id);
    let hasUsableCache = false;
    if (cached) {
      try {
        setArticleContent(parseBlogArticle(cached.html, selected.id));
        hasUsableCache = true;
      } catch {
        setArticleContent(null);
      }
    }
    setArticleLoading(!hasUsableCache);
    void refreshBlogDocument(selected.id)
      .then((html) => {
        if (!active) return;
        setArticleContent(parseBlogArticle(html, selected.id));
        setError(null);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Could not load this blog article.",
        );
      })
      .finally(() => {
        if (active) setArticleLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selected]);

  const openArticle = (article: BlogArticleSummary) => {
    const cached = readCachedBlogDocument(article.id);
    let hasUsableCache = false;
    if (cached) {
      try {
        setArticleContent(parseBlogArticle(cached.html, article.id));
        hasUsableCache = true;
      } catch {
        setArticleContent(null);
      }
    } else {
      setArticleContent(null);
    }
    setArticleLoading(!hasUsableCache);
    setError(null);
    setSelected(article);
  };

  const refreshListing = async () => {
    setRefreshing(true);
    try {
      setArticles(parseBlogListing(await refreshBlogDocument(NEWS_BLOG_URL)));
      setError(null);
    } catch (refreshError) {
      setError(
        refreshError instanceof Error
          ? refreshError.message
          : "Could not refresh the official blog.",
      );
    } finally {
      setRefreshing(false);
      setListLoading(false);
    }
  };

  if (selected) {
    const displayArticle = articleContent ?? selected;
    const canonicalUrl = articleContent?.canonicalUrl ?? selected.id;
    return (
      <section
        className="flex min-h-0 w-full flex-1 flex-col overflow-x-hidden overflow-y-auto p-[clamp(1rem,2.5vw,1.75rem)]"
        aria-label="News article"
      >
        <div className="mx-auto flex w-full max-w-[60rem] flex-col gap-[1.25rem]">
          <div className="flex flex-wrap items-center justify-between gap-[0.75rem]">
            <button
              type="button"
              data-cursor="pointer"
              onClick={() => setSelected(null)}
              className="inline-flex items-center gap-[0.5rem] rounded-[0.375rem] border-0 bg-transparent px-[0.25rem] py-[0.375rem] text-[0.875rem] text-[var(--wb-text-muted)] transition-colors hover:text-[var(--wb-accent)] cursor-pointer"
            >
              <ArrowLeft aria-hidden="true" className="h-[1rem] w-[1rem]" />
              All news
            </button>
            <a
              href={canonicalUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-cursor="pointer"
              onClick={(event) => openOriginal(event, canonicalUrl)}
              className="inline-flex items-center gap-[0.5rem] rounded-[0.375rem] bg-[var(--wb-bg-control)] px-[0.75rem] py-[0.5rem] text-[0.8125rem] text-[var(--wb-text-topbar)] transition-colors hover:bg-[var(--wb-bg-control-hover)] hover:text-[var(--wb-accent)]"
            >
              <ExternalLink
                aria-hidden="true"
                className="h-[0.875rem] w-[0.875rem]"
              />
              Open original article
            </a>
          </div>

          <header className="rounded-[0.5rem] bg-[var(--wb-bg-surface)] p-[clamp(1rem,2vw,1.5rem)]">
            <h1 className="mb-[0.75rem] font-[var(--wb-font-primary)] text-[clamp(1.5rem,3.5vw,2.5rem)] leading-tight text-[var(--wb-text-topbar)]">
              {displayArticle.title}
            </h1>
            <ArticleMeta article={displayArticle} showDate />
            {articleLoading && (
              <p className="mt-[0.75rem] text-[0.75rem] text-[var(--wb-text-muted)]">
                Refreshing saved article...
              </p>
            )}
          </header>

          {articleContent ? (
            <article className="rounded-[0.5rem] bg-[var(--wb-bg-surface)] p-[clamp(1rem,2vw,1.5rem)]">
              <BlogArticleBody
                html={articleContent.contentHtml}
                canonicalUrl={articleContent.canonicalUrl}
              />
            </article>
          ) : articleLoading ? (
            <p className="px-[0.25rem] text-[0.875rem] text-[var(--wb-text-muted)]">
              Loading article...
            </p>
          ) : (
            <p
              role="status"
              className="rounded-[0.5rem] bg-[var(--wb-bg-surface)] p-[1rem] text-[0.875rem] text-[var(--wb-text-muted)]"
            >
              {error ?? "This article is unavailable right now."}
            </p>
          )}
        </div>
      </section>
    );
  }

  if (source === "twitter") {
    return <TwitterNewsFeed onSourceChange={setSource} />;
  }

  return (
    <NewsTimeline
      articles={articles}
      listLoading={listLoading}
      refreshing={refreshing}
      error={error}
      onRefresh={() => void refreshListing()}
      onSelect={openArticle}
      onSourceChange={setSource}
    />
  );
}
