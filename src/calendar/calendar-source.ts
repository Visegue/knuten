import type { DayKey } from "@/domain/day";
import type { CalendarEvent } from "@/domain/event";

/**
 * Where events come from. The external calendar owns the data; views only
 * depend on this interface, so sources can be swapped without touching them.
 */
export interface CalendarSource {
  /** Returns every event that touches a day in the inclusive range. */
  loadEvents(firstDay: DayKey, lastDay: DayKey): Promise<CalendarEvent[]>;
}
