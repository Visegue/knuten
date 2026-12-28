import { addDays, type DayKey } from "@/domain/day";
import type { UnassignedEvent } from "@/domain/event";
import type { CalendarPlace } from "@/diagnostics/log-entry";
import { reportError, reporting } from "@/diagnostics/report-error";
import {
  keepOnlyCalendars,
  readCalendar,
  writeCalendar,
} from "@/settings/device-storage";
import { createQueue } from "@/settings/in-order";
import { parseIcal } from "./parse-ical";

/** How far ahead events stay available without a network connection. */
const SAVED_DAYS = 28;

type SavedCalendar = { fetchedAt: Date; events: UnassignedEvent[] };

/** Calendars that may be on the disk. Null until the settings are read. */
let currentIds: ReadonlySet<string> | null = null;

const inOrder = createQueue();

/**
 * Deletes the saved events of every other calendar. A fetch that is still
 * running for one of them can no longer save its events afterwards.
 */
export function keepSavedCalendars(ids: readonly string[]): Promise<void> {
  currentIds = new Set(ids);
  return inOrder(() => keepOnlyCalendars(ids));
}

/**
 * Reads a fetched calendar and saves the coming weeks. Only what Knuten shows
 * is kept: history, descriptions and participants never reach the disk.
 */
export async function saveCalendar(
  id: string,
  ical: string,
  today: DayKey,
  signal?: AbortSignal,
  calendar?: CalendarPlace,
): Promise<UnassignedEvent[]> {
  const events = parseIcal(ical, today, addDays(today, SAVED_DAYS), (error) =>
    reportError(error, { area: "calendar", step: "read-event", calendar }),
  );
  const saved: SavedCalendar = { fetchedAt: new Date(), events };
  await inOrder(async () => {
    // An aborted fetch has been replaced by a newer one.
    if (signal?.aborted) return;
    if (!currentIds?.has(id)) return;
    await reporting({ area: "storage", step: "write-calendar", calendar }, () =>
      writeCalendar(id, JSON.stringify(saved)),
    );
  }).catch(() => undefined);
  // A full disk should not hide events that were just fetched.
  return events;
}

export async function readSavedCalendar(
  id: string,
  calendar?: CalendarPlace,
): Promise<SavedCalendar | null> {
  try {
    const value = await readCalendar(id);
    if (!value) return null;
    const saved = JSON.parse(value) as SavedCalendar;
    return {
      fetchedAt: new Date(saved.fetchedAt),
      events: saved.events.map((event) =>
        event.kind === "timed"
          ? {
              ...event,
              start: new Date(event.start),
              end: new Date(event.end),
            }
          : event,
      ),
    };
  } catch (caught) {
    reportError(caught, { area: "storage", step: "read-calendar", calendar });
    // A damaged copy is replaced by the next successful fetch.
    return null;
  }
}
