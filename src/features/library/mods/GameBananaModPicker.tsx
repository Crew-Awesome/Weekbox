import { useState } from "react";
import { useTranslation } from "react-i18next";
import placeholderImg from "assets/img/placeholder.webp";
import { gamebananaService } from "core/native/gamebanana/gamebananaService";
import {
  getGameBananaModProfile,
  type GameBananaModProfile,
} from "core/native/gamebanana/modProfile";
import type { CarouselCardItem } from "core/types/carousel";

function gameBananaModId(value: string): number | undefined {
  try {
    const url = new URL(
      /^https?:\/\//i.test(value) ? value : `https://${value}`,
    );
    if (
      !["gamebanana.com", "www.gamebanana.com"].includes(
        url.hostname.toLowerCase(),
      )
    ) {
      return undefined;
    }
    const match = url.pathname.match(/^\/mods\/(\d+)(?:\/|$)/);
    const id = Number(match?.[1]);
    return Number.isSafeInteger(id) && id > 0 ? id : undefined;
  } catch {
    return undefined;
  }
}

export function GameBananaModPicker({
  initialQuery,
  actionLabel,
  onCancel,
  onBack,
  onSelect,
}: {
  initialQuery: string;
  actionLabel?: string;
  onCancel: () => void;
  onBack?: () => void;
  onSelect: (profile: GameBananaModProfile) => Promise<void> | void;
}) {
  const { t } = useTranslation();
  const resolvedActionLabel = actionLabel ?? t("library.importChoice.title");
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<CarouselCardItem[]>([]);
  const [profile, setProfile] = useState<GameBananaModProfile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const search = async (event?: React.FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    const term = query.trim();
    if (!term) return;
    setBusy(true);
    setError(null);
    setProfile(null);
    setResults([]);
    try {
      const id = gameBananaModId(term);
      if (id) {
        const loaded = await getGameBananaModProfile(id);
        setProfile(loaded);
        setResults([
          {
            id: String(loaded.id),
            title: loaded.name,
            author: loaded.author,
            authorAvatar: loaded.authorAvatar,
            image: loaded.cover || placeholderImg,
            url: `https://gamebanana.com/mods/${loaded.id}`,
          },
        ]);
      } else {
        const normalized = term
          .normalize("NFKD")
          .replace(/[^\p{L}\p{N}]+/gu, " ")
          .trim()
          .replace(/\s+/g, " ");
        const page = await gamebananaService.getGameMods(
          1,
          "ripe",
          null,
          normalized,
        );
        setResults(page.mods);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };

  const selectResult = async (item: CarouselCardItem) => {
    const id = Number(item.id);
    if (!Number.isSafeInteger(id) || id <= 0) return;
    if (profile?.id === id) return;
    setBusy(true);
    setError(null);
    try {
      const loaded = await getGameBananaModProfile(id);
      setProfile(loaded);
      setResults((current) =>
        current.map((result) =>
          result.id === String(loaded.id)
            ? {
                ...result,
                title: loaded.name,
                author: loaded.author,
                authorAvatar: loaded.authorAvatar,
                image: loaded.cover || result.image,
              }
            : result,
        ),
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    if (!profile) return;
    setBusy(true);
    setError(null);
    try {
      await onSelect(profile);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[220] grid place-items-center bg-black/60 p-[1rem]"
      onClick={onCancel}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="gamebanana-import-title"
        className="flex max-h-[min(88vh,44rem)] w-full max-w-[34rem] flex-col overflow-hidden rounded-[0.75rem] bg-[var(--wb-bg-surface)] text-[var(--wb-text-topbar)] shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex items-center gap-[0.75rem] px-[1.25rem] pb-[0.75rem] pt-[1rem]">
          {onBack && (
            <button
              type="button"
              aria-label={t("nav.backToImportChoices")}
              onClick={onBack}
              className="rounded-[0.375rem] bg-transparent px-[0.5rem] py-[0.375rem] text-[var(--wb-text-muted)] hover:text-[var(--wb-text-topbar)]"
            >
              ←
            </button>
          )}
          <h2 id="gamebanana-import-title" className="flex-1 text-[1.125rem]">
            {t("manage.linkGameBanana")}
          </h2>
          <button
            type="button"
            aria-label={t("common.close")}
            onClick={onCancel}
            className="rounded-[0.375rem] bg-transparent px-[0.5rem] py-[0.25rem] text-[1.25rem] text-[var(--wb-text-muted)] hover:text-[var(--wb-text-topbar)]"
          >
            ×
          </button>
        </header>

        <form
          className="flex gap-[0.5rem] px-[1.25rem] pb-[0.75rem]"
          onSubmit={(event) => void search(event)}
        >
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("search.gameBanana")}
            aria-label={t("search.gameBananaLabel")}
            className="min-w-0 flex-1 rounded-[0.375rem] border-0 bg-[var(--wb-bg-control)] px-[0.75rem] py-[0.625rem] text-[0.875rem] text-[var(--wb-text-primary)] outline-none focus:ring-1 focus:ring-[var(--wb-accent)]"
          />
          <button
            type="submit"
            disabled={busy || !query.trim()}
            className="rounded-[0.375rem] bg-[var(--wb-bg-control)] px-[0.75rem] py-[0.625rem] text-[0.8125rem] transition-colors hover:bg-[var(--wb-bg-control-hover)] disabled:opacity-50"
          >
            {gameBananaModId(query) ? "Open" : "Search"}
          </button>
        </form>

        {error && (
          <p
            role="alert"
            className="px-[1.25rem] pb-[0.625rem] text-[0.75rem] text-[var(--wb-danger)]"
          >
            {error}
          </p>
        )}

        <div className="wb-mobile-hide-y-scrollbar min-h-0 max-h-[16rem] flex-1 overflow-y-auto px-[1.25rem] pb-[1rem]">
          {busy && !profile && (
            <p className="py-[0.75rem] text-[0.8125rem] text-[var(--wb-text-muted)]">
              {t("library.ui.loadingGameBanana")}
            </p>
          )}
          <div className="space-y-[0.125rem]">
            {results.map((item) => {
              const selected = profile?.id === Number(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={selected}
                  disabled={busy}
                  onClick={() => void selectResult(item)}
                  className={`flex w-full items-center gap-[0.625rem] rounded-[0.375rem] px-[0.5rem] py-[0.375rem] text-left transition-colors ${selected ? "bg-[var(--wb-bg-surface-active)] text-[var(--wb-accent)]" : "bg-transparent text-[var(--wb-text-primary)] hover:bg-[var(--wb-bg-control)]"}`}
                >
                  <img
                    src={item.image || placeholderImg}
                    alt=""
                    className="h-[2.5rem] w-[3.5rem] rounded-[0.25rem] object-cover"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[0.8125rem]">
                      {item.title}
                    </span>
                    <span className="block truncate text-[0.6875rem] text-[var(--wb-text-muted)]">
                      {item.author || "Unknown creator"}
                    </span>
                  </span>
                  {item.authorAvatar ? (
                    <img
                      src={item.authorAvatar}
                      alt=""
                      className="h-[1.75rem] w-[1.75rem] rounded-full object-cover"
                    />
                  ) : (
                    <span className="grid h-[1.75rem] w-[1.75rem] place-items-center rounded-full bg-[var(--wb-bg-control-hover)] text-[0.625rem] text-[var(--wb-text-muted)]">
                      {item.author?.slice(0, 1) || "?"}
                    </span>
                  )}
                </button>
              );
            })}
            {!busy && !results.length && (
              <p className="rounded-[0.375rem] px-[0.5rem] py-[0.75rem] text-center text-[0.75rem] text-[var(--wb-text-muted)]">
                {query.trim()
                  ? "No matching mods found. Try a different name or URL."
                  : "Search for a mod or paste a GameBanana URL."}
              </p>
            )}
          </div>
        </div>

        <footer className="flex justify-end gap-[0.5rem] px-[1.25rem] pb-[1rem] pt-[0.5rem]">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-[0.375rem] bg-[var(--wb-bg-control)] px-[0.875rem] py-[0.625rem] text-[0.8125rem]"
          >
            {t("common.cancel")}
          </button>
          <button
            type="button"
            disabled={!profile || busy}
            onClick={() => void confirm()}
            className="rounded-[0.375rem] bg-[var(--wb-accent)] px-[0.875rem] py-[0.625rem] text-[0.8125rem] text-[var(--wb-bg-app)] disabled:opacity-50"
          >
            {busy ? t("common.loading") : resolvedActionLabel}
          </button>
        </footer>
      </section>
    </div>
  );
}
