import { CalendarLinkError } from "@/calendar/calendar-link";
import { describeError } from "@/diagnostics/describe-error";
import {
  createErrorLog,
  MAX_SIZE,
  REPEAT_INTERVAL,
  type LogStorage,
} from "@/diagnostics/error-log";
import { formatEntry } from "@/diagnostics/format-entry";
import { pages, type Place } from "@/diagnostics/log-entry";
import { SpotifyError } from "@/spotify/spotify-login";

const place: Place = { area: "calendar", step: "fetch-calendar" };
const installation = {
  version: "0.1.0",
  system: "iOS 26.2",
  isDevelopment: false,
};

let saved: string | null;
let writes: number;
const storage: LogStorage = {
  read: () => saved,
  write: (value) => {
    saved = value;
    writes += 1;
  },
};
const start = (options: Partial<LogStorage> = {}) =>
  createErrorLog({
    storage: { ...storage, ...options },
    installation,
    startedAt: Date.now(),
  });

/** The same kind of error every time, but never the same object. */
const failure = (status = 500) => new CalendarLinkError("denied", { status });

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 0, 8, 17, 0) });
  saved = null;
  writes = 0;
});
afterEach(() => jest.useRealTimers());

it("still has the errors after a restart, the newest first", () => {
  const log = start();
  log.report(failure(401), place);
  jest.advanceTimersByTime(5000);
  log.report(failure(403), place);
  jest.advanceTimersByTime(5000);
  const restarted = start();
  expect(restarted.getEntries().map(({ error }) => error.status)).toEqual([
    403, 401,
  ]);
  expect(restarted.getEntries()).toEqual(log.getEntries());
});

it("counts a repeated error once per day and writes at most every minute", () => {
  const log = start();
  const first = Date.now();
  for (let count = 0; count < 12; count += 1) {
    log.report(failure(), place);
    jest.advanceTimersByTime(10_000);
  }
  const [entry, ...others] = log.getEntries();
  expect(others).toHaveLength(0);
  expect(entry).toMatchObject({ count: 12, first, last: first + 110_000 });
  expect(entry?.uptime).toBe(110_000);
  expect(writes).toBeLessThanOrEqual(1 + 120_000 / REPEAT_INTERVAL);
  jest.advanceTimersByTime(REPEAT_INTERVAL);
  expect(JSON.parse(saved!)).toEqual([entry]);

  jest.setSystemTime(new Date(2026, 0, 9, 0, 1));
  log.report(failure(), place);
  expect(log.getEntries().map(({ count }) => count)).toEqual([1, 12]);
});

it("continues the count after a restart", () => {
  const logs = [start, start, start].map((restart) => {
    const log = restart();
    log.report(failure(), place);
    return log;
  });
  expect(logs.at(-1)?.getEntries()).toMatchObject([{ count: 3 }]);
});

it("tells errors in different places apart", () => {
  const log = start();
  log.report(failure(), { ...place, calendar: { position: 1, total: 3 } });
  log.report(failure(), { ...place, calendar: { position: 2, total: 3 } });
  log.report(failure(), { ...place, page: "/settings" });
  expect(log.getEntries()).toHaveLength(3);
});

it("reports the same error only once", () => {
  const log = start();
  const error = failure();
  log.report(error, { area: "storage", step: "read-settings" });
  log.report(error, { area: "settings", step: "save-settings" });
  expect(log.getEntries()).toMatchObject([{ area: "storage", count: 1 }]);
});

it.each([
  new SpotifyError("unreachable"),
  new SpotifyError("busy"),
  new SpotifyError("expired"),
  new SpotifyError("cancelled"),
  new SpotifyError("interrupted"),
  new SpotifyError("not-an-app-id"),
  new CalendarLinkError("unreachable"),
  new CalendarLinkError("not-a-link"),
  new CalendarLinkError("not-secure"),
])("leaves out an expected error: %s", (error) => {
  const log = start();
  log.report(error, place);
  expect(log.getEntries()).toHaveLength(0);
});

it("saves a mistake in the app that looks like a lost network", () => {
  const log = start();
  const origin = describeError(new TypeError("undefined is not a function"));
  log.report(new SpotifyError("unreachable", { origin }), place);
  expect(log.getEntries()).toHaveLength(1);
});

it("never grows past the limit and drops the oldest first", () => {
  const log = start();
  const name = "f".repeat(100);
  const report = (status: number) => {
    const error = new Error("Tuva");
    error.stack = `Error: Tuva\n${`    at ${name} (a:1:2)\n`.repeat(150)}`;
    const facts = { status, origin: describeError(error) };
    log.report(new CalendarLinkError("denied", facts), place);
    jest.advanceTimersByTime(1000);
  };
  for (let status = 1; status <= 80; status += 1) report(status);
  expect(new TextEncoder().encode(saved!).length).toBeLessThanOrEqual(MAX_SIZE);
  const statuses = log.getEntries().map(({ error }) => error.status);
  expect(statuses.length).toBeGreaterThan(20);
  expect(statuses.length).toBeLessThan(80);
  expect(statuses[0]).toBe(80);
  expect(statuses.at(-1)).toBe(81 - statuses.length);
  expect(start().getEntries()).toEqual(log.getEntries());
});

it("writes a burst of different errors together", () => {
  const log = start();
  for (let status = 0; status < 200; status += 1) {
    log.report(failure(status), place);
  }
  jest.advanceTimersByTime(1000);
  expect(writes).toBe(2);
  expect(JSON.parse(saved!)).toHaveLength(200);
});

it("writes a fatal error before the app closes", () => {
  const log = start();
  log.report(failure(401), place);
  log.report(failure(403), place, true);
  expect(JSON.parse(saved!)).toHaveLength(2);
});

it.each(["inte json", "{}", "null", '[null, 7, {"area":"calendar"}]'])(
  "starts over with a damaged file: %s",
  (damaged) => {
    saved = damaged;
    const log = start();
    expect(log.getEntries()).toEqual([]);
    log.report(failure(), place);
    expect(start().getEntries()).toHaveLength(1);
  },
);

it("writes an error at once when it turns out to be fatal", () => {
  const log = start();
  log.report(failure(401), place);
  const error = failure(403);
  log.report(error, place);
  log.report(error, place, true);
  expect(JSON.parse(saved!)).toMatchObject([{ count: 1 }, { count: 1 }]);
});

it("keeps the entries that are not damaged", () => {
  const log = start();
  log.report(failure(), place);
  const [entry] = JSON.parse(saved!);
  saved = JSON.stringify([
    { ...entry, error: { ...entry.error, stack: "Tuva" } },
    { ...entry, last: "igår" },
    { ...entry, step: "okänt" },
    { ...entry, area: "toString" },
    entry,
  ]);
  expect(start().getEntries()).toEqual([entry]);
});

it("works for as long as the app is open when nothing can be saved", () => {
  const fail = () => {
    throw new Error("disk full");
  };
  const log = start({ read: fail, write: fail });
  expect(() => log.report(failure(), place)).not.toThrow();
  expect(log.getEntries()).toHaveLength(1);
  expect(() => log.clear()).toThrow("disk full");
  expect(log.getEntries()).toHaveLength(1);
});

it("never disturbs the app, whatever has been thrown", () => {
  const log = start();
  const hostile = new Error("Tuva");
  Object.defineProperty(hostile, "message", {
    get: () => {
      throw new Error("Tuva");
    },
  });
  expect(() => log.report(hostile, place)).not.toThrow();
  expect(() => log.report(undefined, place)).not.toThrow();
});

it("can be cleared for good", () => {
  const log = start();
  const listener = jest.fn();
  log.subscribe(listener);
  log.report(failure(), place);
  log.report(failure(), place);
  log.clear();
  jest.advanceTimersByTime(2 * REPEAT_INTERVAL);
  expect(log.getEntries()).toEqual([]);
  expect(start().getEntries()).toEqual([]);
  expect(listener).toHaveBeenCalledTimes(3);
});

it("writes everything it knows in the report", () => {
  const log = start();
  jest.advanceTimersByTime(65_000);
  const origin = describeError(new TypeError("undefined is not a function"));
  const facts = { status: 403, duration: 1200, size: 512, origin };
  log.report(new CalendarLinkError("denied", facts), {
    ...place,
    calendar: { position: 2, total: 3 },
    page: "/settings/calendar/[id]",
  });
  const text = formatEntry(log.getEntries()[0]!);
  for (const line of [
    "CalendarLinkError: denied",
    "HTTP-status: 403",
    "Svarstid: 1 s",
    "Storlek: 512 byte",
    "Plats: Kalendern: hämta en kalender",
    "Kalender 2 av 3",
    "Sida: /settings/calendar/[id]",
    "Tid: 2026-01-08 17:01:05",
    "Appen hade varit igång i 1 min 5 s",
    "Knuten 0.1.0, iOS 26.2",
    "Orsak: TypeError: undefined is not a function",
  ]) {
    expect(text.split("\n")).toContain(line);
  }
});

it("knows every page of the app", () => {
  const { readdirSync } = jest.requireActual("node:fs");
  const files: string[] = readdirSync("src/app", {
    recursive: true,
  });
  const routes = files
    .filter((file) => file.endsWith(".tsx") && !file.includes("_layout"))
    .map((file) => `/${file.replace(/(?:\/?index)?\.tsx$/, "")}`);
  expect([...pages].sort()).toEqual(routes.sort());
});
