import ICAL from "ical.js";

import { addDays, daysBetween, startOfDay, type DayKey } from "@/domain/day";
import { touchesRange, type UnassignedEvent } from "@/domain/event";

/** Stops a malformed rule, such as one event per second, from hanging the app. */
const MAX_OCCURRENCES = 20_000;

// Some rules never match a date, such as 30 February, and ical.js then searches
// forever. It can start searching as soon as an iterator is created, so the
// limit has to be on the class. Reaching it skips the event.
const search = ICAL.RecurIterator.prototype;
const matchesRule = search.check_contracting_rules;
const misses = new WeakMap<ICAL.RecurIterator, number>();
search.check_contracting_rules = function limited(this: ICAL.RecurIterator) {
  const isMatch = matchesRule.call(this);
  const count = isMatch ? 0 : (misses.get(this) ?? 0) + 1;
  if (count > MAX_OCCURRENCES) throw new Error("Rule matches no date");
  misses.set(this, count);
  return isMatch;
};

// Matches line by line. Hermes reads [\s\S]*? to the end of the file for every
// event, which freezes the app for large calendars. Node does not, so the tests
// cannot show it.
const EVENT =
  /^BEGIN:VEVENT\r?\n(?:(?!END:VEVENT)[^\n]*\n)*END:VEVENT(?:\r?\n|$)/gim;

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
  return unfolded.replace(EVENT, (event) => {
    if (/^(RRULE|RDATE|RECURRENCE-ID)[;:]/im.test(event)) return event;
    const start = /^DTSTART[^:\r\n]*:(\d{8})/im.exec(event)?.[1];
    const end = /^DTEND[^:\r\n]*:(\d{8})/im.exec(event)?.[1];
    if (start && start > latest) return "";
    if (end && end < earliest) return "";
    return event;
  });
}

/** The day as written in the calendar, in the event's own time zone. */
const dayOf = (time: ICAL.Time): DayKey => time.toString().slice(0, 10);

const timeKey = (time: ICAL.Time) =>
  time.isDate ? time.toString() : String(time.toJSDate().getTime());

/** cyrb53: a short, stable hash. Not meant to withstand an attacker. */
function hash(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a =
    Math.imul(a ^ (a >>> 16), 2246822507) ^
    Math.imul(b ^ (b >>> 13), 3266489909);
  b =
    Math.imul(b ^ (b >>> 16), 2246822507) ^
    Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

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
): UnassignedEvent {
  const details = {
    // The same invitation in two calendars gets the same ID.
    // The original is hashed, since some calendars put addresses in it.
    id: `${hash(event.uid)}:${occurrence}`,
    title: event.summary?.trim() || "Utan titel",
    location: shortLocation(event.location),
  };
  if (start.isDate) {
    const firstDay = start.toString();
    // The end date is exclusive in iCalendar.
    const lastDay = addDays(dayOf(end), -1);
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

/**
 * How long the event lasts by the clock on the wall. The real time differs when
 * the first occurrence passes a daylight-saving change, unlike later ones.
 */
function clockDuration(event: ICAL.Event): ICAL.Duration {
  const { startDate, endDate } = event;
  return startDate.zone?.tzid === endDate.zone?.tzid
    ? endDate.subtractDate(startDate)
    : event.duration;
}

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
  const daysUntilRange = daysBetween(dayOf(start), firstDay);
  const durationInDays = Math.ceil(event.duration.toSeconds() / 86_400);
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

/**
 * Takes the cancelled dates out of the event and returns a check for them.
 * ical.js loses its place when a date is repeated or matches no occurrence,
 * and then shows the cancelled occurrences that follow.
 */
function takeCancelledDates(
  component: ICAL.Component,
): (start: ICAL.Time) => boolean {
  const times = new Set<string>();
  const days = new Set<DayKey>();
  for (const property of component.getAllProperties("exdate")) {
    for (const value of property.getValues()) {
      if (!(value instanceof ICAL.Time)) continue;
      times.add(timeKey(value));
      // Some calendars cancel a whole date, or write a time for all-day events.
      if (value.isDate || isAllDay(component)) days.add(dayOf(value));
    }
  }
  component.removeAllProperties("exdate");
  return (start) => times.has(timeKey(start)) || days.has(dayOf(start));
}

function isAllDay(component: ICAL.Component): boolean {
  const start = component.getFirstPropertyValue("dtstart");
  return start instanceof ICAL.Time && start.isDate;
}

/** Parses the calendar, leaving out single events that cannot be read. */
function parseCalendar(
  ical: string,
  onSkip: (error: unknown) => void,
): ICAL.Component {
  try {
    return new ICAL.Component(ICAL.parse(ical));
  } catch (error) {
    let readable = 0;
    const skipped: unknown[] = [];
    const repaired = ical.replace(EVENT, (event) => {
      try {
        ICAL.parse(`BEGIN:VCALENDAR\r\n${event.trimEnd()}\r\nEND:VCALENDAR`);
        readable += 1;
        return event;
      } catch (caught) {
        skipped.push(caught);
        return "";
      }
    });
    // With nothing left, the calendar itself is the problem.
    if (readable === 0) throw error;
    skipped.forEach(onSkip);
    return new ICAL.Component(ICAL.parse(repaired));
  }
}

/** ical.js moves 29 February to 1 March, but other years should be skipped. */
function repeatsOnSameDayOfMonth(component: ICAL.Component): boolean {
  const rules = component.getAllProperties("rrule");
  const rule = rules[0]?.getFirstValue();
  return (
    rules.length === 1 &&
    !component.hasProperty("rdate") &&
    rule instanceof ICAL.Recur &&
    rule.freq === "YEARLY" &&
    Object.keys(rule.parts).every((part) => part === "BYMONTH")
  );
}

/** Every occurrence of one VEVENT that touches the range. */
function readEvent(
  component: ICAL.Component,
  changed: ReadonlySet<string>,
  firstDay: DayKey,
  lastDay: DayKey,
): UnassignedEvent[] {
  const isCancelledDate = takeCancelledDates(component);
  // An explicit list stops ical.js from searching every event for each one.
  const event = new ICAL.Event(component, { exceptions: [] });
  if (!event.startDate) return [];

  if (event.isRecurrenceException() || !event.isRecurring()) {
    const original = event.recurrenceId ?? event.startDate;
    return [
      createEvent(event, event.startDate, event.endDate, timeKey(original)),
    ];
  }

  const rangeEnd = startOfDay(addDays(lastDay, 1));
  const found: UnassignedEvent[] = [];
  const isSameDayOfMonth = repeatsOnSameDayOfMonth(component);
  const duration = clockDuration(event);
  const occurrences = event.iterator(skipAhead(event, firstDay));
  for (let count = 0; count < MAX_OCCURRENCES; count += 1) {
    const start = occurrences.next();
    if (!start) break;
    const isAfterRange = start.isDate
      ? start.toString() > lastDay
      : start.toJSDate() >= rangeEnd;
    if (isAfterRange) break;
    if (isSameDayOfMonth && start.day !== event.startDate.day) continue;
    const key = timeKey(start);
    if (isCancelledDate(start) || changed.has(`${event.uid}:${key}`)) continue;
    const end = start.clone();
    end.addDuration(duration);
    found.push(createEvent(event, start, end, key));
  }
  return found;
}

/**
 * Reads an iCalendar file, with repeating events expanded over the range.
 * `onSkip` receives the error for each event that cannot be read, which can
 * quote private details.
 */
export function parseIcal(
  ical: string,
  firstDay: DayKey,
  lastDay: DayKey,
  onSkip: (error: unknown) => void = () => {},
): UnassignedEvent[] {
  const components = parseCalendar(
    keepRelevantEvents(ical, firstDay, lastDay),
    onSkip,
  ).getAllSubcomponents("vevent");

  // Changed occurrences are read on their own, since they can be moved into
  // the range from outside it. The repeating event then skips them.
  const changed = new Set<string>();
  for (const component of components) {
    const original = component.getFirstPropertyValue("recurrence-id");
    if (original instanceof ICAL.Time) {
      const uid = String(component.getFirstPropertyValue("uid"));
      changed.add(`${uid}:${timeKey(original)}`);
    }
  }

  return components
    .filter((component) => !isCancelled(component))
    .flatMap((component) => {
      try {
        return readEvent(component, changed, firstDay, lastDay);
      } catch (caught) {
        onSkip(caught);
        // One event that cannot be read should not hide all the others.
        return [];
      }
    })
    .filter((event) => touchesRange(event, firstDay, lastDay));
}

/** The calendar's own name, offered as a suggestion when it is added. */
export function readCalendarName(ical: string): string | undefined {
  const unfolded = ical.slice(0, 5_000).replace(/\r?\n[ \t]/g, "");
  const name = /^X-WR-CALNAME[^:\r\n]*:(.+)$/im.exec(unfolded)?.[1];
  return name?.replace(/\\([,;\\])/g, "$1").trim() || undefined;
}
