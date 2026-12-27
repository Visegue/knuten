import { parseIcal, readCalendarName } from "@/calendar/parse-ical";
import { addDays } from "@/domain/day";
import { calendar, event } from "@/test-support/ical-fixtures";

const parse = (ical: string, first = "2026-01-05", last = "2026-01-11") =>
  parseIcal(ical, first, last)
    .map((found) =>
      found.kind === "timed"
        ? `${found.title} ${found.start.toISOString()} ${found.end.toISOString()}`
        : `${found.title} ${found.firstDay} ${found.lastDay}`,
    )
    .sort();

const weekly = (...lines: string[]) =>
  event(
    "Träning",
    "DTSTART;TZID=Europe/Stockholm:20251103T170000",
    "DTEND;TZID=Europe/Stockholm:20251103T183000",
    "RRULE:FREQ=WEEKLY;BYDAY=MO,WE",
    ...lines,
  );

it("reads UTC, named and foreign time zones", () => {
  const ical = calendar(
    event("utc", "DTSTART:20260106T080000Z", "DTEND:20260106T090000Z"),
    event(
      "stockholm",
      "DTSTART;TZID=Europe/Stockholm:20260106T080000",
      "DTEND;TZID=Europe/Stockholm:20260106T090000",
    ),
    event(
      "new york",
      "DTSTART;TZID=America/New_York:20260106T080000",
      "DURATION:PT30M",
    ),
  );
  expect(parse(ical)).toEqual([
    "new york 2026-01-06T13:00:00.000Z 2026-01-06T13:30:00.000Z",
    "stockholm 2026-01-06T07:00:00.000Z 2026-01-06T08:00:00.000Z",
    "utc 2026-01-06T08:00:00.000Z 2026-01-06T09:00:00.000Z",
  ]);
});

it("treats the end date of all-day events as exclusive", () => {
  const ical = calendar(
    event("lov", "DTSTART;VALUE=DATE:20260106", "DTEND;VALUE=DATE:20260109"),
    event("utan slut", "DTSTART;VALUE=DATE:20260107"),
    event(
      "slutade igår",
      "DTSTART;VALUE=DATE:20260103",
      "DTEND;VALUE=DATE:20260105",
    ),
  );
  expect(parse(ical)).toEqual([
    "lov 2026-01-06 2026-01-08",
    "utan slut 2026-01-07 2026-01-07",
  ]);
});

it("expands repeating events and leaves out cancelled dates", () => {
  const ical = calendar(weekly("EXDATE;TZID=Europe/Stockholm:20260105T170000"));
  expect(parse(ical)).toEqual([
    "Träning 2026-01-07T16:00:00.000Z 2026-01-07T17:30:00.000Z",
  ]);
});

it("keeps local time when daylight saving begins", () => {
  expect(parse(calendar(weekly()), "2026-03-25", "2026-03-30")).toEqual([
    "Träning 2026-03-25T16:00:00.000Z 2026-03-25T17:30:00.000Z",
    "Träning 2026-03-30T15:00:00.000Z 2026-03-30T16:30:00.000Z",
  ]);
});

it.each([
  ["begins", "20260328", "20260329", "2026-04-04", "20:00", "05:00"],
  ["ends", "20261024", "20261025", "2026-10-31", "21:00", "06:00"],
])(
  "keeps the end time when the first night is when daylight saving %s",
  (_, first, next, day, start, end) => {
    const ical = calendar(
      event(
        "Natt",
        `DTSTART;TZID=Europe/Stockholm:${first}T220000`,
        `DTEND;TZID=Europe/Stockholm:${next}T070000`,
        "RRULE:FREQ=WEEKLY",
      ),
    );
    expect(parse(ical, day, day)).toEqual([
      `Natt ${day}T${start}:00.000Z ${addDays(day, 1)}T${end}:00.000Z`,
    ]);
  },
);

it("reads events with either line ending, up to the end of the file", () => {
  const ical = calendar(
    event("a", "DTSTART:20260106T080000Z", "DESCRIPTION:END:VEVENT"),
    event("trasig", "DTSTART:20260106T080000Z", "RRULE:FREQ=NONSENSE"),
    event("b", "DTSTART:20260107T080000Z"),
  );
  const expected = [
    "a 2026-01-06T08:00:00.000Z 2026-01-06T08:00:00.000Z",
    "b 2026-01-07T08:00:00.000Z 2026-01-07T08:00:00.000Z",
  ];
  expect(parse(ical)).toEqual(expected);
  expect(parse(ical.replaceAll("\r\n", "\n").trimEnd())).toEqual(expected);
});

it.each([
  ["repeated", "20260105T170000,20260105T170000,20260107T170000"],
  ["matching nothing", "20260104T170000,20260105T170000,20260107T170000"],
])("leaves out cancelled dates when one is %s", (_, dates) => {
  const ical = calendar(weekly(`EXDATE;TZID=Europe/Stockholm:${dates}`));
  expect(parse(ical)).toEqual([]);
});

it("accepts cancelled dates written without a time, or with one", () => {
  const ical = calendar(
    weekly("EXDATE;VALUE=DATE:20260105,20260107"),
    event(
      "Heldag",
      "DTSTART;VALUE=DATE:20251229",
      "RRULE:FREQ=WEEKLY",
      "EXDATE:20260105T000000Z",
    ),
  );
  expect(parse(ical)).toEqual([]);
});

it("handles a long run of cancelled dates", () => {
  const dates = Array.from({ length: 700 }, (_, index) =>
    addDays("2024-01-01", index).replaceAll("-", ""),
  );
  const ical = calendar(
    event(
      "Daglig",
      "DTSTART;VALUE=DATE:20240101",
      "RRULE:FREQ=DAILY;COUNT=740",
      `EXDATE;VALUE=DATE:${dates.join(",")}`,
    ),
  );
  expect(parse(ical, "2025-11-30", "2025-12-01")).toEqual([
    "Daglig 2025-12-01 2025-12-01",
  ]);
});

it.each([
  "BYMONTH=2;BYMONTHDAY=30",
  "INTERVAL=7;BYDAY=TU",
  "BYHOUR=7;BYMONTH=2;BYMONTHDAY=30",
])("does not freeze on a rule that never matches: %s", (rule) => {
  const ical = calendar(
    event("omöjlig", "DTSTART:20250106T080000Z", `RRULE:FREQ=DAILY;${rule}`),
    event("hel", "DTSTART;VALUE=DATE:20260106"),
  );
  expect(parse(ical)).toEqual(["hel 2026-01-06 2026-01-06"]);
});

it("shows a leap day only in leap years", () => {
  const ical = calendar(
    event("Skottdag", "DTSTART;VALUE=DATE:20200229", "RRULE:FREQ=YEARLY"),
  );
  expect(parse(ical, "2027-02-20", "2027-03-10")).toEqual([]);
  expect(parse(ical, "2028-02-20", "2028-03-10")).toEqual([
    "Skottdag 2028-02-29 2028-02-29",
  ]);
});

it("skips a broken event but keeps the others", () => {
  const ical = calendar(
    event("trasig", "DTSTART:20260106T080000Z", "RRULE:FREQ=NONSENSE"),
    event("tom"),
    event("hel", "DTSTART:20260106T080000Z", "DTEND:20260106T090000Z"),
  );
  expect(parse(ical)).toEqual([
    "hel 2026-01-06T08:00:00.000Z 2026-01-06T09:00:00.000Z",
  ]);
});

// COUNT turns off the shortcut for old events, which gives the expected result.
it.each([
  "FREQ=DAILY",
  "FREQ=DAILY;INTERVAL=3",
  "FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR",
  "FREQ=WEEKLY",
  "FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,SU;WKST=MO",
  "FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,SU;WKST=SU",
  "FREQ=WEEKLY;INTERVAL=5;BYDAY=FR",
])("expands an old event the same way from any point: %s", (rule) => {
  const old = (suffix: string) =>
    calendar(
      event(
        "Gammal",
        "DTSTART;TZID=Europe/Stockholm:20230103T220000",
        "DTEND;TZID=Europe/Stockholm:20230104T070000",
        `RRULE:${rule}${suffix}`,
        "EXDATE;TZID=Europe/Stockholm:20230110T220000,20230117T220000,20260106T220000",
      ),
    );
  for (let week = 0; week < 12; week += 1) {
    const first = addDays("2025-12-29", week * 9);
    const last = addDays(first, 6);
    expect(parse(old(""), first, last)).toEqual(
      parse(old(";COUNT=9999"), first, last),
    );
  }
});

it("does not revive an old event that has ended", () => {
  const ended = event(
    "Slut",
    "DTSTART:20200106T080000Z",
    "DTEND:20200106T090000Z",
    "RRULE:FREQ=WEEKLY;UNTIL=20210106T080000Z",
  );
  expect(parse(calendar(ended))).toEqual([]);
});

it("applies moved and cancelled occurrences", () => {
  const ical = calendar(
    weekly(),
    event(
      "Träning",
      "RECURRENCE-ID;TZID=Europe/Stockholm:20260105T170000",
      "DTSTART;TZID=Europe/Stockholm:20260106T190000",
      "DTEND;TZID=Europe/Stockholm:20260106T200000",
    ),
    event(
      "Träning",
      "RECURRENCE-ID:20260107T160000Z",
      "DTSTART:20260107T160000Z",
      "DTEND:20260107T173000Z",
      "STATUS:CANCELLED",
    ),
  );
  expect(parse(ical)).toEqual([
    "Träning 2026-01-06T18:00:00.000Z 2026-01-06T19:00:00.000Z",
  ]);
});

it("finds an occurrence moved into the range from outside it", () => {
  const moved = event(
    "Träning",
    "RECURRENCE-ID;TZID=Europe/Stockholm:20260112T170000",
    "DTSTART;TZID=Europe/Stockholm:20260110T100000",
    "DTEND;TZID=Europe/Stockholm:20260110T110000",
  );
  expect(parse(calendar(weekly(), moved), "2026-01-08", "2026-01-11")).toEqual([
    "Träning 2026-01-10T09:00:00.000Z 2026-01-10T10:00:00.000Z",
  ]);
});

it("repeats all-day events and events past midnight", () => {
  const ical = calendar(
    event(
      "Födelsedag",
      "DTSTART;VALUE=DATE:20150108",
      "DTEND;VALUE=DATE:20150109",
      "RRULE:FREQ=YEARLY",
    ),
    event(
      "Natt",
      "DTSTART;TZID=Europe/Stockholm:20251207T210000",
      "DTEND;TZID=Europe/Stockholm:20251208T060000",
      "RRULE:FREQ=WEEKLY;UNTIL=20260104T230000Z",
    ),
  );
  expect(parse(ical)).toEqual([
    "Födelsedag 2026-01-08 2026-01-08",
    "Natt 2026-01-04T20:00:00.000Z 2026-01-05T05:00:00.000Z",
  ]);
});

it("skips cancelled events and events outside the range", () => {
  const ical = calendar(
    event(
      "inställd",
      "DTSTART:20260106T080000Z",
      "DTEND:20260106T090000Z",
      "STATUS:CANCELLED",
    ),
    event("gammal", "DTSTART:20200106T080000Z", "DTEND:20200106T090000Z"),
    event("senare", "DTSTART:20270106T080000Z", "DTEND:20270106T090000Z"),
  );
  expect(parse(ical)).toEqual([]);
});

it("unfolds long lines and shortens locations", () => {
  const [folded, meeting] = parseIcal(
    calendar(
      event(
        "a",
        "DTSTART:20260106T080000Z",
        "DTEND:20260106T090000Z",
        "LOCATION:Björk\r\n vallen\\, Exempelgatan 1\\, Sverige",
      ),
      event(
        "b",
        "DTSTART:20260107T080000Z",
        "DTEND:20260107T090000Z",
        "LOCATION:https://meet.example.com/abc",
      ),
    ),
    "2026-01-05",
    "2026-01-11",
  );
  expect(folded.location).toBe("Björkvallen");
  expect(meeting.location).toBeUndefined();
});

it("rejects a damaged calendar", () => {
  expect(() => parse("BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\n")).toThrow(
    "invalid ical",
  );
});

it("reads the calendar's name", () => {
  expect(readCalendarName(calendar())).toBe("Tuvas aktiviteter, vår");
  expect(readCalendarName("BEGIN:VCALENDAR")).toBeUndefined();
});
