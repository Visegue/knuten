import { addDays, startOfDay, type DayKey } from "./day";

type EventDetails = {
  id: string;
  title: string;
  memberIds: readonly string[];
  location?: string;
};

export type TimedEvent = EventDetails & {
  kind: "timed";
  start: Date;
  end: Date;
};

/** All-day events are dates, not instants, so they never shift time zone. */
export type AllDayEvent = EventDetails & {
  kind: "all-day";
  firstDay: DayKey;
  /** Inclusive. */
  lastDay: DayKey;
};

export type CalendarEvent = TimedEvent | AllDayEvent;

export function isOnDay(event: CalendarEvent, day: DayKey): boolean {
  if (event.kind === "all-day") {
    return event.firstDay <= day && day <= event.lastDay;
  }
  const dayStart = startOfDay(day);
  const nextDayStart = startOfDay(addDays(day, 1));
  // The second start check keeps zero-length events that begin at midnight.
  return (
    event.start < nextDayStart &&
    (event.end > dayStart || event.start >= dayStart)
  );
}

function compareEvents(a: CalendarEvent, b: CalendarEvent): number {
  if (a.kind !== b.kind) return a.kind === "all-day" ? -1 : 1;
  if (a.kind === "timed" && b.kind === "timed") {
    const difference = a.start.getTime() - b.start.getTime();
    if (difference !== 0) return difference;
  }
  return a.title.localeCompare(b.title, "sv");
}

export function eventsOnDay(
  events: readonly CalendarEvent[],
  day: DayKey,
): CalendarEvent[] {
  return events.filter((event) => isOnDay(event, day)).sort(compareEvents);
}

export function eventsForMember(
  events: readonly CalendarEvent[],
  memberId: string,
): CalendarEvent[] {
  return events.filter((event) => event.memberIds.includes(memberId));
}

export type EventStatus = "upcoming" | "ongoing" | "past";

export function eventStatus(event: CalendarEvent, now: Date): EventStatus {
  const start =
    event.kind === "timed" ? event.start : startOfDay(event.firstDay);
  const end =
    event.kind === "timed" ? event.end : startOfDay(addDays(event.lastDay, 1));
  if (now < start) return "upcoming";
  return now < end ? "ongoing" : "past";
}
