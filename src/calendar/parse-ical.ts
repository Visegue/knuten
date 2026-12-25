import ICAL from "ical.js";

import { addDays, startOfDay, type DayKey } from "@/domain/day";
import { isOnDay, type CalendarEvent } from "@/domain/event";

/** Stops a malformed rule, such as one event per second, from hanging the app. */
const MAX_OCCURRENCES = 20_000;

type EventWithoutMembers = CalendarEvent extends infer Event
  ? Event extends CalendarEvent
    ? Omit<Event, "memberIds">
    : never
  : never;

const compact = (day: DayKey) => day.replaceAll("-", "");

/**
 * Drops events that cannot touch the range before the slow, complete parsing.
 * Calendars often hold many years of history. Anything uncertain is kept.
 */
function keepRelevantEvents(
  ical: string,
  firstDay: DayKey,
  lastDay: DayKey,
): string {
  // A day of margin covers every time zone difference.
  const earliest = compact(addDays(firstDay, -1));
  const latest = compact(addDays(lastDay, 1));
  const unfolded = ical.replace(/\r?\n[ \t]/g, "");
  return unfolded.replace(
    /^BEGIN:VEVENT\r?\n[\s\S]*?^END:VEVENT(?:\r?\n|$)/gim,
    (event) => {
      if (/^(RRULE|RDATE|RECURRENCE-ID)[;:]/im.test(event)) return event;
      const start = /^DTSTART[^:\r\n]*:(\d{8})/im.exec(event)?.[1];
      const end = /^DTEND[^:\r\n]*:(\d{8})/im.exec(event)?.[1];
      if (start && start > latest) return "";
      if (end && end < earliest) return "";
      return event;
    },
  );
}

const timeKey = (time: ICAL.Time) =>
  time.isDate ? time.toString() : String(time.toJSDate().getTime());

function shortLocation(location: string | null): string | undefined {
  const place = location?.split(/[,\n]/)[0].trim();
  // Meeting links are long and cannot be opened from the panel.
  return place && !/^https?:/i.test(place) ? place : undefined;
}

function createEvent(
  event: ICAL.Event,
  start: ICAL.Time,
  end: ICAL.Time,
  occurrence: string,
): EventWithoutMembers {
  const details = {
    // The same invitation in two calendars gets the same ID.
    id: `${event.uid}:${occurrence}`,
    title: event.summary?.trim() || "Utan titel",
    location: shortLocation(event.location),
  };
  if (start.isDate) {
    const firstDay = start.toString();
    // The end date is exclusive in iCalendar.
    const lastDay = addDays(end.toString().slice(0, 10), -1);
    return {
      ...details,
      kind: "all-day",
      firstDay,
      lastDay: lastDay < firstDay ? firstDay : lastDay,
    };
  }
  return {
    ...details,
    kind: "timed",
    start: start.toJSDate(),
    end: end.toJSDate(),
  };
}

const DAY = 86_400_000;

/**
 * A later start for a daily or weekly event, shortly before the range. Stepping
 * through every occurrence since the start freezes the app for old events.
 * Returns undefined when the rule is not simple enough to skip ahead safely.
 */
function skipAhead(event: ICAL.Event, firstDay: DayKey): ICAL.Time | undefined {
  const rules = event.component.getAllProperties("rrule");
  const rule = rules[0]?.getFirstValue();
  if (rules.length !== 1 || !(rule instanceof ICAL.Recur)) return undefined;
  if (rule.freq !== "DAILY" && rule.freq !== "WEEKLY") return undefined;
  // COUNT depends on earlier occurrences. Other filters are rare.
  if (rule.count || Object.keys(rule.parts).some((part) => part !== "BYDAY")) {
    return undefined;
  }

  const start = event.startDate;
  const daysUntilRange =
    (Date.parse(firstDay) - Date.UTC(start.year, start.month - 1, start.day)) /
    DAY;
  const durationInDays = Math.ceil((event.duration.toSeconds() * 1000) / DAY);
  // Whole weeks keep both the weekday and the interval. One extra period keeps
  // the new start itself, which ical.js always includes, out of the range.
  const period = rule.interval * 7;
  const periods =
    Math.floor((daysUntilRange - durationInDays - 2) / period) - 1;
  if (periods <= 0) return undefined;

  const later = start.clone();
  later.adjust(periods * period, 0, 0, 0);
  return later;
}

const isCancelled = (component: ICAL.Component) =>
  String(component.getFirstPropertyValue("status")).toUpperCase() ===
  "CANCELLED";

/** Reads an iCalendar file, with repeating events expanded over the range. */
export function parseIcal(
  ical: string,
  firstDay: DayKey,
  lastDay: DayKey,
): EventWithoutMembers[] {
  const calendar = new ICAL.Component(
    ICAL.parse(keepRelevantEvents(ical, firstDay, lastDay)),
  );
  const components = calendar.getAllSubcomponents("vevent");
  const rangeStart = startOfDay(firstDay);
  const rangeEnd = startOfDay(addDays(lastDay, 1));
  const found: EventWithoutMembers[] = [];

  const add = (event: EventWithoutMembers) => {
    const candidate = { ...event, memberIds: [] };
    const touchesRange =
      candidate.kind === "all-day"
        ? candidate.firstDay <= lastDay && candidate.lastDay >= firstDay
        : candidate.start < rangeEnd &&
          (candidate.end > rangeStart || isOnDay(candidate, firstDay));
    if (touchesRange) found.push(event);
  };

  // Changed occurrences are added on their own, since they can be moved into
  // the range from outside it. The repeating event then skips them.
  const changed = new Set<string>();
  for (const component of components) {
    const original = component.getFirstPropertyValue("recurrence-id");
    if (original instanceof ICAL.Time) {
      const uid = String(component.getFirstPropertyValue("uid"));
      changed.add(`${uid}:${timeKey(original)}`);
    }
  }

  for (const component of components) {
    if (isCancelled(component)) continue;
    // An explicit list stops ical.js from searching every event for each one.
    const event = new ICAL.Event(component, { exceptions: [] });
    if (!event.startDate) continue;

    if (event.isRecurrenceException()) {
      add(
        createEvent(
          event,
          event.startDate,
          event.endDate,
          timeKey(event.recurrenceId),
        ),
      );
      continue;
    }
    if (!event.isRecurring()) {
      add(
        createEvent(
          event,
          event.startDate,
          event.endDate,
          timeKey(event.startDate),
        ),
      );
      continue;
    }

    const occurrences = event.iterator(skipAhead(event, firstDay));
    for (let count = 0; count < MAX_OCCURRENCES; count += 1) {
      const start = occurrences.next();
      if (!start) break;
      const isAfterRange = start.isDate
        ? start.toString() > lastDay
        : start.toJSDate() >= rangeEnd;
      if (isAfterRange) break;
      const key = timeKey(start);
      if (changed.has(`${event.uid}:${key}`)) continue;
      const end = start.clone();
      end.addDuration(event.duration);
      add(createEvent(event, start, end, key));
    }
  }
  return found;
}

/** The calendar's own name, offered as a suggestion when it is added. */
export function readCalendarName(ical: string): string | undefined {
  const unfolded = ical.slice(0, 5_000).replace(/\r?\n[ \t]/g, "");
  const name = /^X-WR-CALNAME[^:\r\n]*:(.+)$/im.exec(unfolded)?.[1];
  return name?.replace(/\\([,;\\])/g, "$1").trim() || undefined;
}
