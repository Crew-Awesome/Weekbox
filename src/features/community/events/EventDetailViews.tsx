import { useMemo, type RefObject } from "react";
import type {
  WeekBoxEvent,
  WeekBoxEventMod,
} from "core/native/events/eventsService";
import type { GameBananaJamDetails } from "core/native/gamebanana/gamebananaService";
import type { CarouselCardItem } from "core/types/carousel";
import { MediaCard } from "components/atoms/MediaCard";
import { playUiSound } from "core/audio/uiSound";
import {
  formatEventDate,
  htmlToText,
  isHiddenMod,
  modCard,
} from "features/community/events/eventsUtils";

export function EventsBackButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      className="grid h-[2.5rem] w-[2.5rem] flex-none place-items-center rounded-[0.375rem] border-0 bg-transparent text-[var(--wb-text-muted)] transition-colors hover:text-[var(--wb-accent)]"
      onClick={onClick}
    >
      <svg
        viewBox="0 0 16 16"
        className="h-5 w-5 fill-none stroke-current"
        aria-hidden="true"
      >
        <path
          d="M10 3 5 8l5 5M5 8h8"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}

interface JamDetailViewProps {
  jam: CarouselCardItem;
  details: GameBananaJamDetails | null;
  detailsLoading: boolean;
  detailsError: boolean;
  entries: CarouselCardItem[];
  entriesTotal: number;
  entriesLoading: boolean;
  entriesError: boolean;
  hasMoreEntries: boolean;
  sentinelRef: RefObject<HTMLDivElement>;
  onBack: () => void;
  onSelectCard: (item: CarouselCardItem) => void;
  onRetryEntries: () => void;
  onLoadMoreEntries: () => void;
}

export function JamDetailView({
  jam,
  details,
  detailsLoading,
  detailsError,
  entries,
  entriesTotal,
  entriesLoading,
  entriesError,
  hasMoreEntries,
  sentinelRef,
  onBack,
  onSelectCard,
  onRetryEntries,
  onLoadMoreEntries,
}: JamDetailViewProps) {
  const descriptionText = useMemo(
    () => (details?.description ? htmlToText(details.description) : ""),
    [details?.description],
  );

  return (
    <>
      <header className="flex w-full items-center gap-[0.75rem]">
        <EventsBackButton label="Back to Events" onClick={onBack} />
        <h1 className="min-w-0 truncate text-[1.25rem] uppercase tracking-[0.04em] text-[var(--wb-text-topbar)]">
          {jam.title}
        </h1>
      </header>
      <div className="grid w-full grid-cols-1 items-stretch gap-[1.25rem] md:grid-cols-2 md:gap-[1.75rem]">
        <div className="h-full min-h-[clamp(7rem,16vw,12rem)] overflow-hidden rounded-[0.5rem] bg-[var(--wb-bg-surface)]">
          {jam.image && (
            <img src={jam.image} alt="" className="h-full w-full object-cover" />
          )}
        </div>
        <div className="flex min-w-0 flex-col items-start justify-center gap-[0.875rem] py-[0.25rem]">
          {jam.author && (
            <p className="text-[0.9375rem] text-[var(--wb-text-muted)]">
              Hosted by {jam.author}
            </p>
          )}
          {jam.period && (
            <p className="text-[0.875rem] text-[var(--wb-text-muted)]">
              {jam.period}
            </p>
          )}
          {detailsLoading && (
            <p className="text-[0.875rem] text-[var(--wb-text-muted)]">
              Loading jam details…
            </p>
          )}
          {detailsError && (
            <p className="text-[0.875rem] text-[var(--wb-text-muted)]">
              Could not load jam details.
            </p>
          )}
          {details && (
            <>
              {details.state && (
                <p className="text-[0.8125rem] uppercase tracking-[0.04em] text-[var(--wb-accent)]">
                  {details.state}
                </p>
              )}
              {descriptionText && (
                <p className="whitespace-pre-line text-[0.875rem] text-[var(--wb-text-primary)]">
                  {descriptionText}
                </p>
              )}
            </>
          )}
        </div>
      </div>
      <section
        className="flex w-full flex-col gap-[0.75rem]"
        aria-label="Jam entries"
      >
        <h2 className="text-[1.125rem] uppercase tracking-[0.04em] text-[var(--wb-text-primary)]">
          Entries
          {details?.entryCount || entriesTotal
            ? ` (${details?.entryCount || entriesTotal})`
            : ""}
        </h2>
        {entriesLoading && entries.length === 0 && (
          <p className="text-[0.875rem] text-[var(--wb-text-muted)]">
            Loading entries…
          </p>
        )}
        {entriesError && entries.length === 0 && (
          <div className="flex flex-col items-center gap-[0.5rem] text-[0.875rem] text-[var(--wb-text-muted)]">
            <span>Could not load jam entries.</span>
            <button
              type="button"
              className="rounded-[0.375rem] border-0 bg-[var(--wb-bg-control)] px-[0.875rem] py-[0.5rem] text-[var(--wb-text-topbar)] transition-colors hover:text-[var(--wb-accent)]"
              onClick={() => {
                playUiSound("refresh");
                onRetryEntries();
              }}
            >
              Retry
            </button>
          </div>
        )}
        {!entriesLoading && !entriesError && entries.length === 0 && (
          <p className="text-[0.875rem] text-[var(--wb-text-muted)]">
            No entries found.
          </p>
        )}
        {entries.length > 0 && (
          <div className="grid w-full grid-cols-1 gap-[0.875rem] sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {entries.map((entry) => (
              <MediaCard
                key={entry.id}
                item={entry}
                layout="grid"
                onSelect={onSelectCard}
              />
            ))}
          </div>
        )}
        {entriesError && entries.length > 0 && (
          <button
            type="button"
            className="self-center rounded-[0.375rem] border-0 bg-[var(--wb-bg-control)] px-[0.875rem] py-[0.5rem] text-[0.875rem] text-[var(--wb-text-topbar)] transition-colors hover:text-[var(--wb-accent)]"
            onClick={onLoadMoreEntries}
          >
            Could not load more entries. Retry
          </button>
        )}
        {entriesLoading && entries.length > 0 && (
          <p
            className="py-[0.5rem] text-center text-[0.875rem] text-[var(--wb-text-muted)]"
            role="status"
          >
            Loading more entries…
          </p>
        )}
        {hasMoreEntries && !entriesError && (
          <div ref={sentinelRef} className="min-h-[1rem] w-full">
            <span className="sr-only" role="status" aria-live="polite">
              {entriesLoading ? "Loading more entries…" : ""}
            </span>
          </div>
        )}
      </section>
      <div className="h-[3rem] w-full flex-none" aria-hidden="true" />
    </>
  );
}

interface WeekBoxEventDetailViewProps {
  event: WeekBoxEvent;
  mods: WeekBoxEventMod[];
  modsLoading: boolean;
  modsError: boolean;
  onBack: () => void;
  onSelectCard: (item: CarouselCardItem) => void;
}

export function WeekBoxEventDetailView({
  event,
  mods,
  modsLoading,
  modsError,
  onBack,
  onSelectCard,
}: WeekBoxEventDetailViewProps) {
  return (
    <>
      <header className="flex w-full items-center gap-[0.75rem]">
        <EventsBackButton label="Back to Events" onClick={onBack} />
        <h1 className="min-w-0 truncate text-[1.25rem] uppercase tracking-[0.04em] text-[var(--wb-text-topbar)]">
          {event.name}
        </h1>
      </header>
      <div className="grid w-full grid-cols-1 items-stretch gap-[1.25rem] md:grid-cols-2 md:gap-[1.75rem]">
        {event.bannerUrl && (
          <div className="h-[clamp(7rem,16vw,12rem)] overflow-hidden rounded-[0.5rem] bg-[var(--wb-bg-surface)]">
            <img
              src={event.bannerUrl}
              alt=""
              className="h-full w-full object-cover"
            />
          </div>
        )}
        <div className="flex min-w-0 flex-col items-start justify-center gap-[0.5rem] py-[0.25rem]">
          <p className="text-[0.8125rem] uppercase tracking-[0.06em] text-[var(--wb-accent)]">
            {event.status}
          </p>
          <p className="text-[0.875rem] text-[var(--wb-text-muted)]">
            {formatEventDate(event.startsAt, event.endsAt)}
          </p>
          <p className="whitespace-pre-line text-[0.9375rem] text-[var(--wb-text-primary)]">
            {event.description}
          </p>
        </div>
      </div>
      <section
        className="flex flex-col gap-[0.75rem]"
        aria-label="Revealed event mods"
      >
        <h2 className="text-[1.125rem] uppercase tracking-[0.04em] text-[var(--wb-text-primary)]">
          Revealed mods
        </h2>
        {modsLoading && (
          <p className="text-[0.875rem] text-[var(--wb-text-muted)]">
            Loading event mods…
          </p>
        )}
        {modsError && (
          <p className="text-[0.875rem] text-[var(--wb-text-muted)]">
            Could not load this event’s mods.
          </p>
        )}
        {!modsLoading && !modsError && mods.length === 0 && (
          <p className="text-[0.875rem] text-[var(--wb-text-muted)]">
            No mods have been revealed yet.
          </p>
        )}
        {mods.length > 0 && (
          <div className="grid w-full grid-cols-1 gap-[0.875rem] sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {mods.map((mod, index) =>
              isHiddenMod(mod) ? (
                <div
                  key={`hidden-event-mod:${mod.position ?? index}`}
                  className="relative flex aspect-video items-center justify-center overflow-hidden rounded-[0.5rem] bg-[var(--wb-bg-surface)]"
                  aria-label="Hidden mod"
                >
                  <span className="select-none text-[clamp(2rem,5vw,3.5rem)] font-semibold tracking-[0.12em] text-[var(--wb-text-muted)]">
                    ???
                  </span>
                </div>
              ) : (
                <MediaCard
                  key={mod.id ?? `event-mod-${index}`}
                  item={modCard(mod)}
                  layout="grid"
                  onSelect={onSelectCard}
                />
              ),
            )}
          </div>
        )}
      </section>
      <div className="h-[3rem] w-full flex-none" aria-hidden="true" />
    </>
  );
}
