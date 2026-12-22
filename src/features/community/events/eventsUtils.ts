import type {
  WeekBoxEvent,
  WeekBoxEventMod,
} from "core/native/events/eventsService";
import type { CarouselCardItem } from "core/types/carousel";

const EVENT_DATE_FORMATTER = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

export function formatEventDate(
  start: string | null,
  end: string | null,
): string {
  if (!start) return "Coming soon";
  const startDate = new Date(start);
  if (Number.isNaN(startDate.getTime())) return "Coming soon";
  const startLabel = EVENT_DATE_FORMATTER.format(startDate);
  if (!end) return startLabel;
  const endDate = new Date(end);
  return Number.isNaN(endDate.getTime())
    ? startLabel
    : `${startLabel} – ${EVENT_DATE_FORMATTER.format(endDate)}`;
}

export function gameBananaModId(url: string): number | undefined {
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

export function eventCard(event: WeekBoxEvent): CarouselCardItem {
  return {
    id: `weekbox-event:${event.id}`,
    title: event.name,
    subtitle: event.status,
    image: event.bannerUrl ?? undefined,
  };
}

export function modCard(mod: WeekBoxEventMod): CarouselCardItem {
  return {
    id: `weekbox-event-mod:${mod.id ?? mod.position}`,
    title: mod.title ?? "???",
    image: mod.artworkUrl ?? undefined,
    url: mod.externalUrl ?? undefined,
  };
}

export function isHiddenMod(mod: WeekBoxEventMod): boolean {
  return mod.revealed === false || !mod.title;
}

export function htmlToText(markup: string): string {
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

export function uniqueById(items: CarouselCardItem[]): CarouselCardItem[] {
  const seen = new Set<string>();
  return items.reduce<CarouselCardItem[]>((unique, item) => {
    const id = String(item.id);
    if (seen.has(id)) return unique;
    seen.add(id);
    unique.push({ ...item, id });
    return unique;
  }, []);
}
