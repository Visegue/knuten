import { SampleCalendarSource } from "@/calendar/sample-calendar-source";
import { addDays, dayRange, toDayKey } from "@/domain/day";
import {
  eventsForMember,
  eventsOnDay,
  eventStatus,
  type CalendarEvent,
} from "@/domain/event";
import { describeMembers } from "@/domain/family";
import { formatEventTime } from "@/domain/format";

const timed = (
  id: string,
  start: Date,
  end: Date,
  memberIds = ["a"],
): CalendarEvent => ({ kind: "timed", id, title: id, start, end, memberIds });

const night = timed(
  "night",
  new Date(2026, 0, 9, 21),
  new Date(2026, 0, 10, 6),
);
const trip: CalendarEvent = {
  kind: "all-day",
  id: "trip",
  title: "trip",
  firstDay: "2026-01-09",
  lastDay: "2026-01-11",
  memberIds: ["b"],
};
const ids = (events: CalendarEvent[]) => events.map((event) => event.id);

describe("days", () => {
  it("crosses month, year and daylight-saving boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(dayRange("2026-03-28", 3)).toEqual([
      "2026-03-28",
      "2026-03-29",
      "2026-03-30",
    ]);
    expect(addDays("2026-10-25", 1)).toBe("2026-10-26");
  });
});

describe("eventsOnDay", () => {
  it("lists all-day events first and then sorts by start time", () => {
    const late = timed(
      "late",
      new Date(2026, 0, 9, 18),
      new Date(2026, 0, 9, 19),
    );
    const early = timed(
      "early",
      new Date(2026, 0, 9, 8),
      new Date(2026, 0, 9, 9),
    );
    expect(ids(eventsOnDay([late, early, trip], "2026-01-09"))).toEqual([
      "trip",
      "early",
      "late",
    ]);
  });

  it("shows an event past midnight on both days", () => {
    expect(ids(eventsOnDay([night], "2026-01-09"))).toEqual(["night"]);
    expect(ids(eventsOnDay([night], "2026-01-10"))).toEqual(["night"]);
    expect(eventsOnDay([night], "2026-01-11")).toEqual([]);
  });

  it("does not carry an event ending at midnight into the next day", () => {
    const evening = timed(
      "evening",
      new Date(2026, 0, 9, 20),
      new Date(2026, 0, 10),
    );
    expect(eventsOnDay([evening], "2026-01-10")).toEqual([]);
  });

  it("keeps a zero-length event at midnight on its own day", () => {
    const reminder = timed(
      "reminder",
      new Date(2026, 0, 10),
      new Date(2026, 0, 10),
    );
    expect(eventsOnDay([reminder], "2026-01-09")).toEqual([]);
    expect(ids(eventsOnDay([reminder], "2026-01-10"))).toEqual(["reminder"]);
  });

  it("includes both ends of a multi-day event", () => {
    const days = dayRange("2026-01-08", 5).filter(
      (day) => eventsOnDay([trip], day).length > 0,
    );
    expect(days).toEqual(["2026-01-09", "2026-01-10", "2026-01-11"]);
  });
});

it("filters events by member, including shared events", () => {
  const shared = timed("shared", new Date(), new Date(), ["a", "b"]);
  expect(ids(eventsForMember([night, trip, shared], "b"))).toEqual([
    "trip",
    "shared",
  ]);
});

it("reports event status around its start and end", () => {
  expect(eventStatus(night, new Date(2026, 0, 9, 20, 59))).toBe("upcoming");
  expect(eventStatus(night, new Date(2026, 0, 9, 21))).toBe("ongoing");
  expect(eventStatus(night, new Date(2026, 0, 10, 6))).toBe("past");
});

it("formats event times for the day being shown", () => {
  expect(formatEventTime(night, "2026-01-09")).toBe("Från 21:00");
  expect(formatEventTime(night, "2026-01-10")).toBe("Till 06:00");
  expect(formatEventTime(trip, "2026-01-10")).toBe("Heldag");
});

it("describes who takes part", () => {
  const family = ["Ada", "Bo", "Cia"].map((name) => ({
    id: name,
    name,
    color: "#000",
  }));
  expect(describeMembers(["Ada"], family)).toBe("Ada");
  expect(describeMembers(["Bo", "Ada"], family)).toBe("Ada och Bo");
  expect(describeMembers(["Ada", "Bo", "Cia"], family)).toBe("Alla");
});

it("sample source includes last night's shift but no earlier events", async () => {
  const saturday = "2026-01-10";
  const events = await new SampleCalendarSource().loadEvents(
    saturday,
    saturday,
  );
  expect(events.map((event) => event.title)).toEqual([
    "Nattskift",
    "Kalas hos Alva",
    "Filmkväll",
  ]);
  expect(toDayKey(new Date(2026, 0, 10))).toBe(saturday);
});
