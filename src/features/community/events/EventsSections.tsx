import type { CarouselCardItem } from "core/types/carousel";
import { EventsBackButton } from "features/community/events/EventDetailViews";
import { MediaCard } from "components/atoms/MediaCard";
import { CardSectionRow } from "components/organisms/CardSectionRow";
import { SquareCarousel } from "components/organisms/SquareCarousel";

export function AllJamsSection({
  jamCards,
  jamsLoading,
  jamsError,
  onBack,
  onSelectCard,
}: {
  jamCards: CarouselCardItem[];
  jamsLoading: boolean;
  jamsError: boolean;
  onBack: () => void;
  onSelectCard: (item: CarouselCardItem) => void;
}) {
  return (
    <>
      <header className="flex w-full items-center gap-[0.75rem]">
        <EventsBackButton label="Back to Events" onClick={onBack} />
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
            onSelect={onSelectCard}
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
  );
}

export function AllEventsSection({
  eventCards,
  eventsLoading,
  eventsError,
  onBack,
  onSelectCard,
}: {
  eventCards: CarouselCardItem[];
  eventsLoading: boolean;
  eventsError: boolean;
  onBack: () => void;
  onSelectCard: (item: CarouselCardItem) => void;
}) {
  return (
    <>
      <header className="flex w-full items-center gap-[0.75rem]">
        <EventsBackButton label="Back to Events" onClick={onBack} />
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
              onSelect={onSelectCard}
            />
          ))}
        </div>
      )}
    </>
  );
}

export function EventsOverviewSection({
  upcomingEventCards,
  jamCards,
  jamsLoading,
  eventCards,
  eventsLoading,
  eventsError,
  onSelectCard,
  onViewAllJams,
  onViewAllEvents,
}: {
  upcomingEventCards: CarouselCardItem[];
  jamCards: CarouselCardItem[];
  jamsLoading: boolean;
  eventCards: CarouselCardItem[];
  eventsLoading: boolean;
  eventsError: boolean;
  onSelectCard: (item: CarouselCardItem) => void;
  onViewAllJams: () => void;
  onViewAllEvents: () => void;
}) {
  return (
    <>
      {upcomingEventCards.length > 0 && (
        <section
          className="flex w-full flex-col gap-[0.75rem]"
          aria-label="Upcoming events"
        >
          <h2 className="text-[1.125rem] uppercase tracking-[0.04em] text-[var(--wb-text-primary)]">
            Upcoming events
          </h2>
          <SquareCarousel items={upcomingEventCards} onSelect={onSelectCard} />
        </section>
      )}
      {(jamsLoading || jamCards.length > 0) && (
        <CardSectionRow
          title="Mod Jams"
          items={jamCards}
          onSelect={onSelectCard}
          onViewAll={onViewAllJams}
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
          onSelect={onSelectCard}
          onViewAll={onViewAllEvents}
        />
      )}
    </>
  );
}
