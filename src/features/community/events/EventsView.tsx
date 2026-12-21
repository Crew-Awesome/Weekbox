import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CarouselCardItem } from "core/types/carousel";
import {
  eventsService,
  type WeekBoxEvent,
  type WeekBoxEventMod,
} from "core/native/events/eventsService";
import {
  gamebananaService,
  type GameBananaJamDetails,
} from "core/native/gamebanana/gamebananaService";
import { usePopularJams } from "features/browse/usePopularJams";
import { CustomScrollArea } from "components/atoms/CustomScrollArea";
import { MediaCard } from "components/atoms/MediaCard";
import { CardSectionRow } from "components/organisms/CardSectionRow";
import { SquareCarousel } from "components/organisms/SquareCarousel";
import { playUiSound } from "core/audio/uiSound";

function formatEventDate(start: string | null, end: string | null): string {
  if (!start) return "Coming soon";
  const formatter = new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const startDate = new Date(start);
  if (Number.isNaN(startDate.getTime())) return "Coming soon";
  const startLabel = formatter.format(startDate);
  if (!end) return startLabel;
  const endDate = new Date(end);
  return Number.isNaN(endDate.getTime())
    ? startLabel
    : `${startLabel} – ${formatter.format(endDate)}`;
}

function gameBananaModId(url: string): number | undefined {
  try {
    const parsed = new URL(url);
    if (!/(^|\.)gamebanana\.com$/i.test(parsed.hostname)) return undefined;
    const match = parsed.pathname.match(/^\/mods\/(\d+)(?:\/|$)/i);
    const id = match ? Number(match[1]) : NaN;
    return Number.isSafeInteger(id) && id > 0 ? id : undefined;
  } catch {
    return undefined;
  }
}

function eventCard(event: WeekBoxEvent): CarouselCardItem {
  return {
    id: `weekbox-event:${event.id}`,
    title: event.name,
    subtitle: event.status,
    image: event.bannerUrl ?? undefined,
  };
}

function modCard(mod: WeekBoxEventMod): CarouselCardItem {
  return {
    id: `weekbox-event-mod:${mod.id ?? mod.position}`,
    title: mod.title ?? "???",
    image: mod.artworkUrl ?? undefined,
    url: mod.externalUrl ?? undefined,
  };
}

function isHiddenMod(mod: WeekBoxEventMod): boolean {
  return mod.revealed === false || !mod.title;
}

function htmlToText(markup: string): string {
  if (!markup) return "";
  const document = new DOMParser().parseFromString(markup, "text/html");
  document.body
    .querySelectorAll("br")
    .forEach((node) => node.replaceWith("\n"));
  document.body
    .querySelectorAll("p,div,li")
    .forEach((node) => node.append("\n"));
  return (document.body.textContent ?? "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function uniqueById(items: CarouselCardItem[]): CarouselCardItem[] {
  const seen = new Set<string>();
  return items.reduce<CarouselCardItem[]>((unique, item) => {
    const id = String(item.id);
    if (seen.has(id)) return unique;
    seen.add(id);
    unique.push({ ...item, id });
    return unique;
  }, []);
}

export function EventsView({
  onSelectMod,
}: {
  onSelectMod?: (modId: number) => void;
}) {
  const {
    items: jams,
    loading: jamsLoading,
    error: jamsError,
  } = usePopularJams();
  const [scrollRoot, setScrollRoot] = useState<HTMLDivElement | null>(null);
  const jamEntriesSentinelRef = useRef<HTMLDivElement | null>(null);
  const jamEntriesRequestInFlightRef = useRef(false);
  const [events, setEvents] = useState<WeekBoxEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsError, setEventsError] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<WeekBoxEvent | null>(null);
  const [selectedJam, setSelectedJam] = useState<CarouselCardItem | null>(null);
  const [jamDetails, setJamDetails] = useState<GameBananaJamDetails | null>(
    null,
  );
  const [jamDetailsLoading, setJamDetailsLoading] = useState(false);
  const [jamDetailsError, setJamDetailsError] = useState(false);
  const [jamEntries, setJamEntries] = useState<CarouselCardItem[]>([]);
  const [jamEntriesTotal, setJamEntriesTotal] = useState(0);
  const [jamEntriesPage, setJamEntriesPage] = useState(1);
  const [jamEntriesPerPage, setJamEntriesPerPage] = useState(15);
  const [jamEntriesLoading, setJamEntriesLoading] = useState(false);
  const [jamEntriesError, setJamEntriesError] = useState(false);
  const [eventMods, setEventMods] = useState<WeekBoxEventMod[]>([]);
  const [modsLoading, setModsLoading] = useState(false);
  const [modsError, setModsError] = useState(false);
  const [showAllJams, setShowAllJams] = useState(false);
  const [showAllEvents, setShowAllEvents] = useState(false);

  useEffect(() => {
    let active = true;
    eventsService
      .getEvents()
      .then((data) => {
        if (active)
          setEvents([
            ...new Map(data.map((event) => [event.id, event])).values(),
          ]);
      })
      .catch(() => {
        if (active) setEventsError(true);
      })
      .finally(() => {
        if (active) setEventsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedEvent) {
      setEventMods([]);
      return;
    }
    let active = true;
    setModsLoading(true);
    setModsError(false);
    eventsService
      .getEventMods(selectedEvent.id)
      .then((data) => {
        if (active) setEventMods(data);
      })
      .catch(() => {
        if (active) setModsError(true);
      })
      .finally(() => {
        if (active) setModsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedEvent]);

  useEffect(() => {
    if (!selectedJam) {
      setJamDetails(null);
      setJamEntries([]);
      setJamEntriesTotal(0);
      setJamEntriesPage(1);
      setJamEntriesPerPage(15);
      return;
    }

    let active = true;
    setJamDetails(null);
    setJamDetailsLoading(true);
    setJamDetailsError(false);
    setJamEntries([]);
    setJamEntriesTotal(0);
    setJamEntriesPage(1);
    setJamEntriesPerPage(15);
    setJamEntriesLoading(true);
    setJamEntriesError(false);

    gamebananaService
      .getJamDetails(selectedJam.id)
      .then((details) => {
        if (active) setJamDetails(details);
      })
      .catch(() => {
        if (active) setJamDetailsError(true);
      })
      .finally(() => {
        if (active) setJamDetailsLoading(false);
      });

    gamebananaService
      .getJamEntries(selectedJam.id, 1)
      .then((page) => {
        if (!active) return;
        setJamEntries(uniqueById(page.entries));
        setJamEntriesTotal(page.totalCount);
        setJamEntriesPage(page.page);
        setJamEntriesPerPage(page.perPage);
      })
      .catch(() => {
        if (active) setJamEntriesError(true);
      })
      .finally(() => {
        if (active) setJamEntriesLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedJam]);

  const hasMoreJamEntries =
    jamEntriesPage * jamEntriesPerPage < jamEntriesTotal;

  const loadMoreJamEntries = useCallback(async () => {
    if (
      !selectedJam ||
      jamEntriesLoading ||
      jamEntriesRequestInFlightRef.current ||
      !hasMoreJamEntries
    )
      return;
    jamEntriesRequestInFlightRef.current = true;
    setJamEntriesLoading(true);
    setJamEntriesError(false);
    try {
      const page = await gamebananaService.getJamEntries(
        selectedJam.id,
        jamEntriesPage + 1,
      );
      setJamEntries((current) => uniqueById([...current, ...page.entries]));
      setJamEntriesPage(page.page);
      setJamEntriesTotal(page.totalCount);
      setJamEntriesPerPage(page.perPage);
    } catch {
      setJamEntriesError(true);
    } finally {
      jamEntriesRequestInFlightRef.current = false;
      setJamEntriesLoading(false);
    }
  }, [hasMoreJamEntries, jamEntriesLoading, jamEntriesPage, selectedJam]);

  const retryJamEntries = useCallback(async () => {
    if (
      !selectedJam ||
      jamEntriesLoading ||
      jamEntriesRequestInFlightRef.current
    )
      return;
    jamEntriesRequestInFlightRef.current = true;
    setJamEntriesLoading(true);
    setJamEntriesError(false);
    try {
      const page = await gamebananaService.getJamEntries(selectedJam.id, 1);
      setJamEntries(uniqueById(page.entries));
      setJamEntriesPage(page.page);
      setJamEntriesTotal(page.totalCount);
      setJamEntriesPerPage(page.perPage);
    } catch {
      setJamEntriesError(true);
    } finally {
      jamEntriesRequestInFlightRef.current = false;
      setJamEntriesLoading(false);
    }
  }, [jamEntriesLoading, selectedJam]);

  useEffect(() => {
    const sentinel = jamEntriesSentinelRef.current;
    if (
      !scrollRoot ||
      !sentinel ||
      !selectedJam ||
      !hasMoreJamEntries ||
      jamEntriesLoading ||
      jamEntriesError
    ) {
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) void loadMoreJamEntries();
      },
      { root: scrollRoot, rootMargin: "700px 0px", threshold: 0 },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [
    hasMoreJamEntries,
    jamEntriesError,
    jamEntriesLoading,
    loadMoreJamEntries,
    scrollRoot,
    selectedJam,
  ]);

  const now = useMemo(() => Date.now(), []);
  const upcomingEvents = useMemo(
    () =>
      events
        .filter((event) => {
          const time = event.startsAt ? Date.parse(event.startsAt) : NaN;
          const status = event.status.toLowerCase();
          return (
            (Number.isFinite(time) && time >= now) ||
            (!Number.isFinite(time) &&
              (status.includes("upcoming") || status.includes("coming")))
          );
        })
        .sort((a, b) => {
          const left = a.startsAt
            ? Date.parse(a.startsAt)
            : Number.POSITIVE_INFINITY;
          const right = b.startsAt
            ? Date.parse(b.startsAt)
            : Number.POSITIVE_INFINITY;
          return left - right;
        }),
    [events, now],
  );
  const eventCards = useMemo(
    () =>
      uniqueById(
        [...events]
          .sort((a, b) => {
            const left = a.startsAt ? Date.parse(a.startsAt) : NaN;
            const right = b.startsAt ? Date.parse(b.startsAt) : NaN;
            const leftHasDate = Number.isFinite(left);
            const rightHasDate = Number.isFinite(right);
            if (!leftHasDate && rightHasDate) return -1;
            if (leftHasDate && !rightHasDate) return 1;
            if (!leftHasDate && !rightHasDate) return 0;
            return right - left;
          })
          .map(eventCard),
      ),
    [events],
  );
  const jamCards = useMemo(() => uniqueById(jams), [jams]);
  const upcomingEventCards = useMemo<CarouselCardItem[]>(
    () =>
      upcomingEvents.map((event) => ({
        id: `weekbox-event:${event.id}`,
        title: event.name,
        period: event.status,
        image: event.bannerUrl ?? undefined,
      })),
    [upcomingEvents],
  );
  const openCard = (item: CarouselCardItem) => {
    const itemId = String(item.id);
    if (itemId.startsWith("weekbox-event:")) {
      const event = events.find(({ id }) => itemId === `weekbox-event:${id}`);
      if (event) setSelectedEvent(event);
      return;
    }
    if (item.url?.includes("gamebanana.com/jams/entries/")) {
      setSelectedJam({ ...item, id: itemId });
      return;
    }
    const modId = (item.url ? gameBananaModId(item.url) : undefined) ??
      (/^\d+$/.test(itemId) ? Number(itemId) : undefined);
    if (modId && onSelectMod) {
      onSelectMod(modId);
      return;
    }
    if (item.url) window.open(item.url, "_blank", "noopener,noreferrer");
  };

  const backButton = (label: string, onClick: () => void) => (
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

  return (
    <section
      className="relative flex min-h-0 w-full flex-1"
      aria-label="Events"
    >
      <CustomScrollArea onViewportReady={setScrollRoot}>
        <div className="mx-auto flex min-h-full w-full max-w-[100rem] flex-col gap-[1.5rem] px-[clamp(1rem,2.5vw,1.75rem)] pt-[clamp(1rem,2.5vw,1.75rem)] pb-[3rem]">
          {selectedJam ? (
            <>
              <header className="flex w-full items-center gap-[0.75rem]">
                {backButton("Back to Events", () => setSelectedJam(null))}
                <h1 className="min-w-0 truncate text-[1.25rem] uppercase tracking-[0.04em] text-[var(--wb-text-topbar)]">
                  {selectedJam.title}
                </h1>
              </header>
              <div className="grid w-full grid-cols-1 items-stretch gap-[1.25rem] md:grid-cols-2 md:gap-[1.75rem]">
                <div className="h-full min-h-[clamp(7rem,16vw,12rem)] overflow-hidden rounded-[0.5rem] bg-[var(--wb-bg-surface)]">
                  {selectedJam.image && (
                    <img
                      src={selectedJam.image}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  )}
                </div>
                <div className="flex min-w-0 flex-col items-start justify-center gap-[0.875rem] py-[0.25rem]">
                  {selectedJam.author && (
                    <p className="text-[0.9375rem] text-[var(--wb-text-muted)]">
                      Hosted by {selectedJam.author}
                    </p>
                  )}
                  {selectedJam.period && (
                    <p className="text-[0.875rem] text-[var(--wb-text-muted)]">
                      {selectedJam.period}
                    </p>
                  )}
                  {jamDetailsLoading && (
                    <p className="text-[0.875rem] text-[var(--wb-text-muted)]">
                      Loading jam details…
                    </p>
                  )}
                  {jamDetailsError && (
                    <p className="text-[0.875rem] text-[var(--wb-text-muted)]">
                      Could not load jam details.
                    </p>
                  )}
                  {jamDetails && (
                    <>
                      {jamDetails.state && (
                        <p className="text-[0.8125rem] uppercase tracking-[0.04em] text-[var(--wb-accent)]">
                          {jamDetails.state}
                        </p>
                      )}
                      {jamDetails.description && (
                        <p className="whitespace-pre-line text-[0.875rem] text-[var(--wb-text-primary)]">
                          {htmlToText(jamDetails.description)}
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
                  {jamDetails?.entryCount || jamEntriesTotal
                    ? ` (${jamDetails?.entryCount || jamEntriesTotal})`
                    : ""}
                </h2>
                {jamEntriesLoading && jamEntries.length === 0 && (
                  <p className="text-[0.875rem] text-[var(--wb-text-muted)]">
                    Loading entries…
                  </p>
                )}
                {jamEntriesError && jamEntries.length === 0 && (
                  <div className="flex flex-col items-center gap-[0.5rem] text-[0.875rem] text-[var(--wb-text-muted)]">
                    <span>Could not load jam entries.</span>
                    <button
                      type="button"
                      className="rounded-[0.375rem] border-0 bg-[var(--wb-bg-control)] px-[0.875rem] py-[0.5rem] text-[var(--wb-text-topbar)] transition-colors hover:text-[var(--wb-accent)]"
                      onClick={() => {
                        playUiSound("refresh");
                        void retryJamEntries();
                      }}
                    >
                      Retry
                    </button>
                  </div>
                )}
                {!jamEntriesLoading &&
                  !jamEntriesError &&
                  jamEntries.length === 0 && (
                    <p className="text-[0.875rem] text-[var(--wb-text-muted)]">
                      No entries found.
                    </p>
                  )}
                {jamEntries.length > 0 && (
                  <div className="grid w-full grid-cols-1 gap-[0.875rem] sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                    {jamEntries.map((entry) => (
                      <MediaCard
                        key={entry.id}
                        item={entry}
                        layout="grid"
                        onSelect={openCard}
                      />
                    ))}
                  </div>
                )}
                {jamEntriesError && jamEntries.length > 0 && (
                  <button
                    type="button"
                    className="self-center rounded-[0.375rem] border-0 bg-[var(--wb-bg-control)] px-[0.875rem] py-[0.5rem] text-[0.875rem] text-[var(--wb-text-topbar)] transition-colors hover:text-[var(--wb-accent)]"
                    onClick={() => void loadMoreJamEntries()}
                  >
                    Could not load more entries. Retry
                  </button>
                )}
                {jamEntriesLoading && jamEntries.length > 0 && (
                  <p
                    className="py-[0.5rem] text-center text-[0.875rem] text-[var(--wb-text-muted)]"
                    role="status"
                  >
                    Loading more entries…
                  </p>
                )}
                {hasMoreJamEntries && !jamEntriesError && (
                  <div
                    ref={jamEntriesSentinelRef}
                    className="min-h-[1rem] w-full"
                  >
                    <span className="sr-only" role="status" aria-live="polite">
                      {jamEntriesLoading ? "Loading more entries…" : ""}
                    </span>
                  </div>
                )}
              </section>
              <div className="h-[3rem] w-full flex-none" aria-hidden="true" />
            </>
          ) : selectedEvent ? (
            <>
              <header className="flex w-full items-center gap-[0.75rem]">
                {backButton("Back to Events", () => setSelectedEvent(null))}
                <h1 className="min-w-0 truncate text-[1.25rem] uppercase tracking-[0.04em] text-[var(--wb-text-topbar)]">
                  {selectedEvent.name}
                </h1>
              </header>
              <div className="grid w-full grid-cols-1 items-stretch gap-[1.25rem] md:grid-cols-2 md:gap-[1.75rem]">
                {selectedEvent.bannerUrl && (
                  <div className="h-[clamp(7rem,16vw,12rem)] overflow-hidden rounded-[0.5rem] bg-[var(--wb-bg-surface)]">
                    <img
                      src={selectedEvent.bannerUrl}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  </div>
                )}
                <div className="flex min-w-0 flex-col items-start justify-center gap-[0.5rem] py-[0.25rem]">
                  <p className="text-[0.8125rem] uppercase tracking-[0.06em] text-[var(--wb-accent)]">
                    {selectedEvent.status}
                  </p>
                  <p className="text-[0.875rem] text-[var(--wb-text-muted)]">
                    {formatEventDate(
                      selectedEvent.startsAt,
                      selectedEvent.endsAt,
                    )}
                  </p>
                  <p className="whitespace-pre-line text-[0.9375rem] text-[var(--wb-text-primary)]">
                    {selectedEvent.description}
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
                {!modsLoading && !modsError && eventMods.length === 0 && (
                  <p className="text-[0.875rem] text-[var(--wb-text-muted)]">
                    No mods have been revealed yet.
                  </p>
                )}
                {eventMods.length > 0 && (
                  <div className="grid w-full grid-cols-1 gap-[0.875rem] sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                    {eventMods.map((mod, index) =>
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
                          onSelect={openCard}
                        />
                      ),
                    )}
                  </div>
                )}
              </section>
              <div className="h-[3rem] w-full flex-none" aria-hidden="true" />
            </>
          ) : showAllJams ? (
            <>
              <header className="flex w-full items-center gap-[0.75rem]">
                {backButton("Back to Events", () => setShowAllJams(false))}
                <h1 className="min-w-0 truncate text-[1.25rem] uppercase tracking-[0.04em] text-[var(--wb-text-topbar)]">
                  Mod Jams
                </h1>
              </header>
              <div className="grid w-full grid-cols-1 gap-[0.875rem] sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                {jamCards.map((jam) => (
                  <MediaCard
                    key={jam.id}
                    item={jam}
                    layout="grid"
                    onSelect={openCard}
                  />
                ))}
              </div>
              {jamsLoading && (
                <p className="py-[1rem] text-center text-[0.875rem] text-[var(--wb-text-muted)]">
                  Loading all jams…
                </p>
              )}
              {!jamsLoading && jamsError && (
                <p className="py-[1rem] text-center text-[0.875rem] text-[var(--wb-text-muted)]">
                  Could not load all jams. Showing the jams already available.
                </p>
              )}
            </>
          ) : showAllEvents ? (
            <>
              <header className="flex w-full items-center gap-[0.75rem]">
                {backButton("Back to Events", () => setShowAllEvents(false))}
                <h1 className="min-w-0 truncate text-[1.25rem] uppercase tracking-[0.04em] text-[var(--wb-text-topbar)]">
                  Events
                </h1>
              </header>
              {eventsLoading && (
                <p className="py-[1rem] text-center text-[0.875rem] text-[var(--wb-text-muted)]">
                  Loading events…
                </p>
              )}
              {eventsError && (
                <p className="py-[1rem] text-center text-[0.875rem] text-[var(--wb-text-muted)]">
                  Could not load events.
                </p>
              )}
              {!eventsLoading && !eventsError && eventCards.length === 0 && (
                <p className="py-[1rem] text-center text-[0.875rem] text-[var(--wb-text-muted)]">
                  No events are available.
                </p>
              )}
              {eventCards.length > 0 && (
                <div className="grid w-full grid-cols-1 gap-[0.875rem] sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                  {eventCards.map((event) => (
                    <MediaCard
                      key={event.id}
                      item={event}
                      layout="grid"
                      onSelect={openCard}
                    />
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              {upcomingEventCards.length > 0 && (
                <section
                  className="flex w-full flex-col gap-[0.75rem]"
                  aria-label="Upcoming events"
                >
                  <h2 className="text-[1.125rem] uppercase tracking-[0.04em] text-[var(--wb-text-primary)]">
                    Upcoming events
                  </h2>
                  <SquareCarousel
                    items={upcomingEventCards}
                    onSelect={openCard}
                  />
                </section>
              )}
              {(jamsLoading || jamCards.length > 0) && (
                <CardSectionRow
                  title="Mod Jams"
                  items={jamCards}
                  onSelect={openCard}
                  onViewAll={() => setShowAllJams(true)}
                />
              )}
              {eventsLoading && (
                <p className="py-[1rem] text-[0.8125rem] text-[var(--wb-text-muted)]">
                  Loading events…
                </p>
              )}
              {!eventsLoading && eventsError && (
                <p className="py-[1rem] text-[0.8125rem] text-[var(--wb-text-muted)]">
                  Could not load events.
                </p>
              )}
              {!eventsLoading && eventCards.length > 0 && (
                <CardSectionRow
                  title="Events"
                  items={eventCards}
                  onSelect={openCard}
                  onViewAll={() => setShowAllEvents(true)}
                />
              )}
            </>
          )}
        </div>
      </CustomScrollArea>
    </section>
  );
}
