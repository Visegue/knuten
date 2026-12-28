import { toDayKey } from "@/domain/day";
import { formatTime } from "@/domain/format";
import type { ErrorDescription } from "./describe-error";
import { areas, steps, type LogEntry } from "./log-entry";

const LOG_TITLE = "Fellogg från Knuten";

/** The shortest name for what went wrong. */
export const nameOf = ({ type, problem, message }: ErrorDescription): string =>
  [type, problem ?? message].filter(Boolean).join(": ");

export const placeOf = ({ area, step }: LogEntry): string =>
  `${areas[area]}: ${steps[step]}`;

export const countOf = ({ count }: LogEntry): string =>
  count === 1 ? "1 gång" : `${count} gånger`;

function formatLength(milliseconds: number): string {
  if (milliseconds < 1000) return `${Math.round(milliseconds)} ms`;
  const seconds = Math.round(milliseconds / 1000);
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ${seconds % 60} s`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

const formatExact = (time: number): string => {
  const date = new Date(time);
  const seconds = String(date.getSeconds()).padStart(2, "0");
  return `${toDayKey(date)} ${formatTime(date)}:${seconds}`;
};

function describe(error: ErrorDescription): string[] {
  const { codes, message, problem, status, duration, size } = error;
  return [
    nameOf(error),
    problem !== undefined && message !== undefined && message,
    codes && `Kod: ${codes.join(", ")}`,
    status !== undefined && `HTTP-status: ${status}`,
    duration !== undefined && `Svarstid: ${formatLength(duration)}`,
    size !== undefined && `Storlek: ${size} byte`,
    ...(error.stack ?? []).map(({ name, position }) =>
      ["  i", name, position].filter(Boolean).join(" "),
    ),
  ].filter((line) => typeof line === "string");
}

/** Everything the log knows about an error, one line for each thing. */
export function formatEntry(entry: LogEntry): string {
  const { calendar, count, error, first, isDevelopment, last } = entry;
  const lines = [
    ...describe(error),
    `Plats: ${placeOf(entry)}`,
    calendar && `Kalender ${calendar.position} av ${calendar.total}`,
    entry.page && `Sida: ${entry.page}`,
    count === 1
      ? `Tid: ${formatExact(last)}`
      : `${countOf(entry)}: ${formatExact(first)} till ${formatExact(last)}`,
    `Appen hade varit igång i ${formatLength(entry.uptime)}`,
    `Knuten ${entry.version}, ${entry.system}${isDevelopment ? ", utvecklingsläge" : ""}`,
  ];
  for (let { cause } = error; cause; cause = cause.cause) {
    lines.push(`Orsak: ${describe(cause).join("\n")}`);
  }
  return lines.filter((line) => typeof line === "string").join("\n");
}

export const formatLog = (entries: readonly LogEntry[]): string =>
  [LOG_TITLE, ...entries.map(formatEntry)].join("\n\n");
