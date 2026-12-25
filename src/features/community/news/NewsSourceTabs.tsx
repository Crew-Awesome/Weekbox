import { useTranslation } from "react-i18next";

export type NewsSource = "blog" | "twitter";

export function NewsSourceTabs({
  source,
  onChange,
}: {
  source: NewsSource;
  onChange: (source: NewsSource) => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      role="tablist"
      aria-label={t("nav.newsSources")}
      className="flex items-center"
    >
      <button
        id="news-source-funkin-blog"
        type="button"
        role="tab"
        aria-selected={source === "blog"}
        aria-controls="news-source-panel"
        data-cursor="pointer"
        onClick={() => onChange("blog")}
        className={`relative -mb-px border-0 px-[1rem] py-[0.75rem] text-[0.9375rem] font-normal leading-none tracking-[0.04em] transition-colors duration-200 cursor-pointer ${
          source === "blog"
            ? "border-b-2 border-[var(--wb-accent)] bg-transparent text-[var(--wb-accent)]"
            : "border-b-2 border-transparent bg-transparent text-[var(--wb-text-muted)] hover:text-[var(--wb-text-topbar)]"
        }`}
      >
        Funkin' Blog
      </button>
      <button
        id="news-source-twitter"
        type="button"
        role="tab"
        aria-selected={source === "twitter"}
        aria-controls="news-source-panel"
        data-cursor="pointer"
        onClick={() => onChange("twitter")}
        className={`relative -mb-px border-0 px-[1rem] py-[0.75rem] text-[0.9375rem] font-normal leading-none tracking-[0.04em] transition-colors duration-200 cursor-pointer ${
          source === "twitter"
            ? "border-b-2 border-[var(--wb-accent)] bg-transparent text-[var(--wb-accent)]"
            : "border-b-2 border-transparent bg-transparent text-[var(--wb-text-muted)] hover:text-[var(--wb-text-topbar)]"
        }`}
      >
        Twitter
      </button>
    </div>
  );
}
