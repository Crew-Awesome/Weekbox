import { invoke } from "@tauri-apps/api/core";

export interface WeekBoxEvent {
  id: string;
  slug: string;
  name: string;
  description: string;
  bannerUrl: string | null;
  startsAt: string | null;
  endsAt: string | null;
  status: string;
}

export interface WeekBoxEventMod {
  id?: string;
  identifier?: string;
  title?: string;
  description?: string;
  artworkUrl?: string | null;
  externalUrl?: string | null;
  position: number;
  revealedAt?: string | null;
  revealed?: boolean;
}

const API_BASE = "https://weekbox-events-api.lefehanims.workers.dev/api/v1";

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

async function fetchPublicData<T>(path: string): Promise<T> {
  const url = import.meta.env.DEV ? `/events-api${path}` : `${API_BASE}${path}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Events API returned ${response.status}`);
  const payload = (await response.json()) as { data?: T };
  if (payload.data === undefined)
    throw new Error("Events API returned an invalid response");
  return payload.data;
}

export const eventsService = {
  getEvents(): Promise<WeekBoxEvent[]> {
    if (!isTauriRuntime()) return fetchPublicData<WeekBoxEvent[]>("/events");
    return invoke<WeekBoxEvent[]>("get_public_events").catch(
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        if (
          message.includes("get_public_events") &&
          message.toLowerCase().includes("not found")
        ) {
          return fetchPublicData<WeekBoxEvent[]>("/events");
        }
        throw error;
      },
    );
  },

  getEventMods(eventId: string): Promise<WeekBoxEventMod[]> {
    const path = `/events/${encodeURIComponent(eventId)}/mods?includeHiddenSlots=true`;
    if (!isTauriRuntime()) return fetchPublicData<WeekBoxEventMod[]>(path);
    return invoke<WeekBoxEventMod[]>("get_public_event_mods", {
      eventId,
    }).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      if (
        message.includes("get_public_event_mods") &&
        message.toLowerCase().includes("not found")
      ) {
        return fetchPublicData<WeekBoxEventMod[]>(path);
      }
      throw error;
    });
  },
};
