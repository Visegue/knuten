import { addDays, startOfDay, toDayKey, type DayKey } from "./day";
import type { CalendarEvent } from "./event";

const LOCALE = "sv-SE";

const timeFormat = new Intl.DateTimeFormat(LOCALE, {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const weekdayFormat = new Intl.DateTimeFormat(LOCALE, { weekday: "long" });
const dateFormat = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "long",
});

export const formatTime = (date: Date) => timeFormat.format(date);
export const formatDate = (day: DayKey) => dateFormat.format(startOfDay(day));

export function formatWeekday(day: DayKey): string {
  const weekday = weekdayFormat.format(startOfDay(day));
  return weekday.charAt(0).toLocaleUpperCase(LOCALE) + weekday.slice(1);
}

export function formatRelativeDay(day: DayKey, today: DayKey): string {
  if (day === today) return "Idag";
  if (day === addDays(today, 1)) return "Imorgon";
  return formatWeekday(day);
}

/** The event's time as it should read on one particular day. */
export function formatEventTime(event: CalendarEvent, day: DayKey): string {
  if (event.kind === "all-day") return "Heldag";
  const startsEarlier = event.start < startOfDay(day);
  const endsLater = event.end > startOfDay(addDays(day, 1));
  if (startsEarlier && endsLater) return "Hela dagen";
  if (startsEarlier) return `Till ${formatTime(event.end)}`;
  if (endsLater) return `Från ${formatTime(event.start)}`;
  if (event.start.getTime() === event.end.getTime()) {
    return formatTime(event.start);
  }
  return `${formatTime(event.start)}–${formatTime(event.end)}`;
}

/** A past moment, with the date left out when it is today. */
export function formatMoment(date: Date, now: Date): string {
  const day = toDayKey(date);
  const time = formatTime(date);
  return day === toDayKey(now) ? `kl. ${time}` : `${formatDate(day)} ${time}`;
}

const parts = (seconds: number) => ({
  hours: Math.floor(seconds / 3600),
  minutes: Math.floor((seconds % 3600) / 60),
  rest: seconds % 60,
});

/** Whole seconds as on a player, such as "3:05" or "1:02:03". */
export function formatLength(seconds: number): string {
  const { hours, minutes, rest } = parts(seconds);
  const end = String(rest).padStart(2, "0");
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${end}`
    : `${minutes}:${end}`;
}

/** Whole seconds in words, for those who listen. */
export function describeLength(seconds: number): string {
  const { hours, minutes, rest } = parts(seconds);
  const words = [
    hours > 0 && `${hours} ${hours === 1 ? "timme" : "timmar"}`,
    minutes > 0 && `${minutes} ${minutes === 1 ? "minut" : "minuter"}`,
    rest > 0 && `${rest} ${rest === 1 ? "sekund" : "sekunder"}`,
  ].filter(Boolean);
  return words.join(" ") || "0 sekunder";
}
