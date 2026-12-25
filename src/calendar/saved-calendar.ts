import { addDays, type DayKey } from "@/domain/day";
import type { UnassignedEvent } from "@/domain/event";
import { readCalendar, writeCalendar } from "@/settings/device-storage";
import { CalendarLinkError } from "./calendar-link";
import { parseIcal } from "./parse-ical";

/** How far ahead events stay available without a network connection. */
const SAVED_DAYS = 28;

type SavedCalendar = { fetchedAt: Date; events: UnassignedEvent[] };

/**
 * Reads a fetched calendar and saves the coming weeks. Only what Knuten shows
 * is kept: history, descriptions and participants never reach the disk.
 */
export async function saveCalendar(
  id: string,
  ical: string,
  today: DayKey,
): Promise<UnassignedEvent[]> {
  let events: UnassignedEvent[];
  try {
    events = parseIcal(ical, today, addDays(today, SAVED_DAYS));
  } catch {
    // The parser's own error can quote private event details.
    throw new CalendarLinkError("not-a-calendar");
  }
  const saved: SavedCalendar = { fetchedAt: new Date(), events };
  // A full disk should not hide events that were just fetched.
  await writeCalendar(id, JSON.stringify(saved)).catch(() => undefined);
  return events;
}

export async function readSavedCalendar(
  id: string,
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
  } catch {
    // A damaged copy is replaced by the next successful fetch.
    return null;
  }
}
