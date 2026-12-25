import type { DayKey } from "@/domain/day";
import type { CalendarEvent } from "@/domain/event";
import { readCalendar, writeCalendar } from "@/settings/device-storage";
import type { CalendarSettings, Settings } from "@/settings/settings";
import { fetchCalendar } from "./calendar-link";
import type {
  CalendarFailure,
  CalendarSnapshot,
  CalendarSource,
} from "./calendar-source";
import { parseIcal } from "./parse-ical";

type SavedCalendar = { fetchedAt: string; ical: string };

async function readSaved(id: string): Promise<SavedCalendar | null> {
  try {
    const value = await readCalendar(id);
    return value ? (JSON.parse(value) as SavedCalendar) : null;
  } catch {
    // A damaged copy is replaced by the next successful fetch.
    return null;
  }
}

export async function saveFetchedCalendar(
  id: string,
  ical: string,
): Promise<void> {
  const saved: SavedCalendar = { fetchedAt: new Date().toISOString(), ical };
  await writeCalendar(id, JSON.stringify(saved));
}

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
        const saved = await readSaved(calendar.id);
        if (!saved) return null;
        try {
          return this.parse(calendar, saved.ical, firstDay, lastDay);
        } catch {
          return null;
        }
      }),
    );
    const available = calendars.filter((events) => events !== null);
    if (available.length === 0) return null;
    return { events: mergeEvents(available), failures: [] };
  }

  async refresh(firstDay: DayKey, lastDay: DayKey): Promise<CalendarSnapshot> {
    const failures: CalendarFailure[] = [];
    const calendars = await Promise.all(
      this.settings.calendars.map(async (calendar) => {
        try {
          const ical = await fetchCalendar(calendar.link);
          const events = this.parse(calendar, ical, firstDay, lastDay);
          // A full disk should not hide events that were just fetched.
          await saveFetchedCalendar(calendar.id, ical).catch(() => undefined);
          return events;
        } catch {
          return this.useSavedCopy(calendar, firstDay, lastDay, failures);
        }
      }),
    );
    return { events: mergeEvents(calendars), failures };
  }

  private async useSavedCopy(
    calendar: CalendarSettings,
    firstDay: DayKey,
    lastDay: DayKey,
    failures: CalendarFailure[],
  ): Promise<CalendarEvent[]> {
    const saved = await readSaved(calendar.id);
    let events: CalendarEvent[] = [];
    let showingFrom: Date | null = null;
    if (saved) {
      try {
        events = this.parse(calendar, saved.ical, firstDay, lastDay);
        showingFrom = new Date(saved.fetchedAt);
      } catch {
        // Report the failure below without any saved events.
      }
    }
    failures.push({ calendarName: calendar.name, showingFrom });
    return events;
  }

  private parse(
    calendar: CalendarSettings,
    ical: string,
    firstDay: DayKey,
    lastDay: DayKey,
  ): CalendarEvent[] {
    const memberIds =
      calendar.assignedTo === "everyone"
        ? this.settings.members.map(({ id }) => id)
        : calendar.assignedTo;
    return parseIcal(ical, firstDay, lastDay).map((event) => ({
      ...event,
      memberIds,
    }));
  }
}
