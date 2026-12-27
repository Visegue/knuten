import type { DayKey } from "@/domain/day";
import type { CalendarEvent } from "@/domain/event";

export type CalendarFailure = {
  calendarName: string;
  /** When the events still being shown were fetched, if there are any. */
  showingFrom: Date | null;
};

export type CalendarSnapshot = {
  events: CalendarEvent[];
  /** Calendars that could not be updated. The others are unaffected. */
  failures: CalendarFailure[];
  /** When saved events were fetched, until they have been refreshed. */
  savedAt?: Date;
};

/**
 * Where events come from. The external calendar owns the data; views only
 * depend on this interface, so sources can be swapped without touching them.
 * Both methods return every event that touches a day in the inclusive range.
 */
export interface CalendarSource {
  /** What the device already has, or null when nothing has been saved. */
  loadSaved(
    firstDay: DayKey,
    lastDay: DayKey,
  ): Promise<CalendarSnapshot | null>;
  /** An aborted refresh saves nothing, and its result should be ignored. */
  refresh(
    firstDay: DayKey,
    lastDay: DayKey,
    signal?: AbortSignal,
  ): Promise<CalendarSnapshot>;
}
