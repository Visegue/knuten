import {
  CalendarLinkError,
  fetchCalendar,
  normalizeCalendarLink,
} from "@/calendar/calendar-link";
import { IcalCalendarSource } from "@/calendar/ical-calendar-source";
import * as storage from "@/settings/device-storage";
import type { Settings } from "@/settings/settings";
import { calendar, event } from "@/test-support/ical-fixtures";

jest.mock("@/settings/device-storage", () => ({
  ...jest.requireActual("@/settings/device-storage.web"),
}));

const settings: Settings = {
  members: [
    { id: "a", name: "Ada", color: "#000" },
    { id: "b", name: "Bo", color: "#000" },
  ],
  calendars: [
    {
      id: "ada",
      name: "Adas",
      link: "https://example.com/ada-hemlig",
      assignedTo: ["a"],
    },
    {
      id: "bo",
      name: "Bos",
      link: "https://example.com/bo-hemlig",
      assignedTo: ["b"],
    },
  ],
};
const time = ["DTSTART:20260106T080000Z", "DTEND:20260106T090000Z"];
const responses: Record<string, () => Response> = {};
const range = ["2026-01-05", "2026-01-11"] as const;

beforeEach(async () => {
  await storage.keepOnlyCalendars([]);
  responses.ada = () =>
    new Response(calendar(event("gemensam", ...time), event("egen", ...time)));
  responses.bo = () => new Response(calendar(event("gemensam", ...time)));
  jest.spyOn(globalThis, "fetch").mockImplementation(async (link) => {
    const name = /example\.com\/(\w+)-/.exec(String(link))?.[1] ?? "";
    return responses[name]();
  });
});
afterEach(() => jest.restoreAllMocks());

const summarize = (events: { title: string; memberIds: readonly string[] }[]) =>
  events.map(({ title, memberIds }) => `${title}: ${memberIds.join("+")}`);

it("joins an event that is in several people's calendars", async () => {
  const { events, failures } = await new IcalCalendarSource(settings).refresh(
    ...range,
  );
  expect(summarize(events)).toEqual(["gemensam: a+b", "egen: a"]);
  expect(failures).toEqual([]);
});

it("keeps showing saved events when one calendar fails", async () => {
  const source = new IcalCalendarSource(settings);
  expect(await source.loadSaved(...range)).toBeNull();
  await source.refresh(...range);
  responses.bo = () => new Response("", { status: 500 });

  const { events, failures } = await source.refresh(...range);

  expect(summarize(events)).toEqual(["gemensam: a+b", "egen: a"]);
  expect(failures).toEqual([
    { calendarName: "Bos", showingFrom: expect.any(Date) },
  ]);
  expect(summarize((await source.loadSaved(...range))!.events)).toEqual([
    "gemensam: a+b",
    "egen: a",
  ]);
});

it("saves only what is shown, for the coming four weeks", async () => {
  responses.ada = () =>
    new Response(
      calendar(
        event(
          "nära",
          ...time,
          "DESCRIPTION:privat anteckning",
          "ATTENDEE;CN=Cia:mailto:cia@example.com",
          "LOCATION:Badhuset\\, Exempelgatan 1",
        ),
        event("gammal", "DTSTART:20250106T080000Z", "DTEND:20250106T090000Z"),
        event("om tre veckor", "DTSTART;VALUE=DATE:20260126"),
        event("om två månader", "DTSTART;VALUE=DATE:20260306"),
      ),
    );
  const source = new IcalCalendarSource(settings);
  await source.refresh(...range);

  const file = (await storage.readCalendar("ada"))!;
  expect(file).not.toMatch(/anteckning|cia@|Exempelgatan|gammal|två månader/);
  const later = await source.loadSaved("2026-01-26", "2026-02-01");
  expect(summarize(later!.events)).toEqual(["om tre veckor: a"]);
  const first = await source.loadSaved(...range);
  expect(first!.events[0]).toMatchObject({
    title: "nära",
    location: "Badhuset",
    start: new Date("2026-01-06T08:00:00Z"),
  });
});

it("shows fetched events even if they cannot be saved", async () => {
  jest.spyOn(storage, "writeCalendar").mockRejectedValue(new Error("full"));
  const { events, failures } = await new IcalCalendarSource(settings).refresh(
    ...range,
  );
  expect(summarize(events)).toEqual(["gemensam: a+b", "egen: a"]);
  expect(failures).toEqual([]);
});

it("reports a calendar that has never been fetched", async () => {
  responses.ada = () => {
    throw new TypeError("offline");
  };
  const { events, failures } = await new IcalCalendarSource(settings).refresh(
    ...range,
  );
  expect(summarize(events)).toEqual(["gemensam: b"]);
  expect(failures).toEqual([{ calendarName: "Adas", showingFrom: null }]);
});

it("does not replace a good copy with a damaged calendar", async () => {
  const source = new IcalCalendarSource(settings);
  await source.refresh(...range);
  responses.ada = () => new Response("BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\n");
  await source.refresh(...range);
  const saved = await source.loadSaved(...range);
  expect(summarize(saved!.events)).toContain("egen: a");
});

describe("links", () => {
  it("only accepts encrypted links", () => {
    expect(normalizeCalendarLink(" webcal://example.com/a.ics ")).toBe(
      "https://example.com/a.ics",
    );
    for (const [input, problem] of [
      ["http://example.com/a.ics", "not-secure"],
      ["example.com/a.ics", "not-a-link"],
      ["https://user:pass@example.com/a.ics", "not-a-link"],
      ["file:///etc/passwd", "not-a-link"],
      ["", "not-a-link"],
    ]) {
      expect(() => normalizeCalendarLink(input)).toThrow(
        expect.objectContaining({ problem }),
      );
    }
  });

  it.each([
    [() => new Response("", { status: 404 }), "denied"],
    [() => new Response("", { status: 503 }), "unreachable"],
    [() => new Response("<html></html>"), "not-a-calendar"],
    [
      () => {
        throw new TypeError("https://example.com/ada-hemlig failed");
      },
      "unreachable",
    ],
  ])("never puts the link in an error", async (respond, problem) => {
    responses.ada = respond as () => Response;
    const error = await fetchCalendar(settings.calendars[0].link).catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(CalendarLinkError);
    expect(error).toMatchObject({ problem });
    expect(`${error} ${JSON.stringify(error)}`).not.toContain("hemlig");
  });
});
