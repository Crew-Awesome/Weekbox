import {
  JamDetailView,
  WeekBoxEventDetailView,
} from "features/community/events/EventDetailViews";
import {
  AllEventsSection,
  AllJamsSection,
  EventsOverviewSection,
} from "features/community/events/EventsSections";
import { useEventsData } from "features/community/events/useEventsData";
import { CustomScrollArea } from "components/atoms/CustomScrollArea";

export function EventsView({
  onSelectMod,
}: {
  onSelectMod?: (modId: number) => void;
}) {
  const {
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
  } = useEventsData(onSelectMod);

  return (
    <section
      className="relative flex min-h-0 w-full flex-1"
      aria-label="Events"
    >
      <CustomScrollArea onViewportReady={setScrollRoot}>
        <div className="mx-auto flex min-h-full w-full max-w-[100rem] flex-col gap-[1.5rem] px-[clamp(1rem,2.5vw,1.75rem)] pt-[clamp(1rem,2.5vw,1.75rem)] pb-[3rem]">
          {selectedJam ? (
            <JamDetailView
              jam={selectedJam}
              details={jamDetails}
              detailsLoading={jamDetailsLoading}
              detailsError={jamDetailsError}
              entries={jamEntries}
              entriesTotal={jamEntriesTotal}
              entriesLoading={jamEntriesLoading}
              entriesError={jamEntriesError}
              hasMoreEntries={hasMoreJamEntries}
              sentinelRef={jamEntriesSentinelRef}
              onBack={() => setSelectedJam(null)}
              onSelectCard={openCard}
              onRetryEntries={() => void retryJamEntries()}
              onLoadMoreEntries={() => void loadMoreJamEntries()}
            />
          ) : selectedEvent ? (
            <WeekBoxEventDetailView
              event={selectedEvent}
              mods={eventMods}
              modsLoading={modsLoading}
              modsError={modsError}
              onBack={() => setSelectedEvent(null)}
              onSelectCard={openCard}
            />
          ) : showAllJams ? (
            <AllJamsSection
              jamCards={jamCards}
              jamsLoading={jamsLoading}
              jamsError={jamsError}
              onBack={() => setShowAllJams(false)}
              onSelectCard={openCard}
            />
          ) : showAllEvents ? (
            <AllEventsSection
              eventCards={eventCards}
              eventsLoading={eventsLoading}
              eventsError={eventsError}
              onBack={() => setShowAllEvents(false)}
              onSelectCard={openCard}
            />
          ) : (
            <EventsOverviewSection
              upcomingEventCards={upcomingEventCards}
              jamCards={jamCards}
              jamsLoading={jamsLoading}
              eventCards={eventCards}
              eventsLoading={eventsLoading}
              eventsError={eventsError}
              onSelectCard={openCard}
              onViewAllJams={() => setShowAllJams(true)}
              onViewAllEvents={() => setShowAllEvents(true)}
            />
          )}
        </div>
      </CustomScrollArea>
    </section>
  );
}
