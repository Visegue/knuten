import type { DayKey } from "@/domain/day";
import {
  touchesRange,
  type CalendarEvent,
  type UnassignedEvent,
} from "@/domain/event";
import type { CalendarSettings, Settings } from "@/settings/settings";
import { fetchCalendar } from "./calendar-link";
import type {
  CalendarFailure,
  CalendarSnapshot,
  CalendarSource,
} from "./calendar-source";
import { readSavedCalendar, saveCalendar } from "./saved-calendar";

/** Combines calendars, joining an event that several people share into one. */
function mergeEvents(calendars: readonly CalendarEvent[][]): CalendarEvent[] {
  const merged = new Map<string, CalendarEvent>();
  for (const event of calendars.flat()) {
    const existing = merged.get(event.id);
    merged.set(
      event.id,
      existing
        ? {
            ...existing,
            memberIds: [
              ...new Set([...existing.memberIds, ...event.memberIds]),
            ],
          }
        : event,
    );
  }
  return [...merged.values()];
}

/** Reads calendars from secret iCal links, with a saved copy for offline use. */
export class IcalCalendarSource implements CalendarSource {
  constructor(private readonly settings: Settings) {}

  async loadSaved(
    firstDay: DayKey,
    lastDay: DayKey,
  ): Promise<CalendarSnapshot | null> {
    const calendars = await Promise.all(
      this.settings.calendars.map(async (calendar) => {
        const saved = await readSavedCalendar(calendar.id);
        return (
          saved && {
            fetchedAt: saved.fetchedAt.getTime(),
            events: this.assign(calendar, saved.events, firstDay, lastDay),
          }
        );
      }),
    );
    const available = calendars.filter((calendar) => calendar !== null);
    if (available.length === 0) return null;
    return {
      events: mergeEvents(available.map(({ events }) => events)),
      failures: [],
      savedAt: new Date(
        Math.min(...available.map(({ fetchedAt }) => fetchedAt)),
      ),
    };
  }

  async refresh(
    firstDay: DayKey,
    lastDay: DayKey,
    signal?: AbortSignal,
  ): Promise<CalendarSnapshot> {
    const failures: CalendarFailure[] = [];
    const calendars = await Promise.all(
      this.settings.calendars.map(async (calendar) => {
        try {
          const ical = await fetchCalendar(calendar.link, signal);
          const events = await saveCalendar(
            calendar.id,
            ical,
            firstDay,
            signal,
          );
          return this.assign(calendar, events, firstDay, lastDay);
        } catch {
          const saved = await readSavedCalendar(calendar.id);
          failures.push({
            calendarName: calendar.name,
            showingFrom: saved?.fetchedAt ?? null,
          });
          return this.assign(calendar, saved?.events ?? [], firstDay, lastDay);
        }
      }),
    );
    return { events: mergeEvents(calendars), failures };
  }

  private assign(
    calendar: CalendarSettings,
    events: readonly UnassignedEvent[],
    firstDay: DayKey,
    lastDay: DayKey,
  ): CalendarEvent[] {
    const memberIds =
      calendar.assignedTo === "everyone"
        ? this.settings.members.map(({ id }) => id)
        : calendar.assignedTo;
    return events
      .filter((event) => touchesRange(event, firstDay, lastDay))
      .map((event) => ({ ...event, memberIds }));
  }
}
