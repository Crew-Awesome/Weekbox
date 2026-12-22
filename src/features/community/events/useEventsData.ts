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
import {
  eventCard,
  gameBananaModId,
  uniqueById,
} from "features/community/events/eventsUtils";

export function useEventsData(onSelectMod?: (modId: number) => void) {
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

  const openCard = useCallback(
    (item: CarouselCardItem) => {
      const itemId = String(item.id);
      if (itemId.startsWith("weekbox-event:")) {
        const event = events.find(
          ({ id }) => itemId === `weekbox-event:${id}`,
        );
        if (event) setSelectedEvent(event);
        return;
      }
      if (item.url?.includes("gamebanana.com/jams/entries/")) {
        setSelectedJam({ ...item, id: itemId });
        return;
      }
      const modId =
        (item.url ? gameBananaModId(item.url) : undefined) ??
        (/^\d+$/.test(itemId) ? Number(itemId) : undefined);
      if (modId && onSelectMod) {
        onSelectMod(modId);
        return;
      }
      if (item.url) window.open(item.url, "_blank", "noopener,noreferrer");
    },
    [events, onSelectMod],
  );

  return {
    setScrollRoot,
    jamEntriesSentinelRef,
    jamsLoading,
    jamsError,
    eventsLoading,
    eventsError,
    selectedEvent,
    setSelectedEvent,
    selectedJam,
    setSelectedJam,
    jamDetails,
    jamDetailsLoading,
    jamDetailsError,
    jamEntries,
    jamEntriesTotal,
    jamEntriesLoading,
    jamEntriesError,
    hasMoreJamEntries,
    loadMoreJamEntries,
    retryJamEntries,
    eventMods,
    modsLoading,
    modsError,
    showAllJams,
    setShowAllJams,
    showAllEvents,
    setShowAllEvents,
    upcomingEventCards,
    eventCards,
    jamCards,
    openCard,
  };
}
