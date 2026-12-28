import {
  CalendarLinkError,
  fetchCalendar,
  normalizeCalendarLink,
} from "@/calendar/calendar-link";
import { IcalCalendarSource } from "@/calendar/ical-calendar-source";
import { keepSavedCalendars } from "@/calendar/saved-calendar";
import * as storage from "@/settings/device-storage";
import type { Settings } from "@/settings/settings";
import { calendar, event } from "@/test-support/ical-fixtures";

jest.mock("@/settings/device-storage", () => ({
  // Without this, spies would change a copy that nothing else uses.
  __esModule: true,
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
  await keepSavedCalendars([]);
  await keepSavedCalendars(["ada", "bo"]);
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
          "uid@example.com",
          "SUMMARY:nära",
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
  expect(file).not.toContain("uid@example.com");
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

it("does not bring back a calendar removed during a fetch", async () => {
  let respond!: (response: Response) => void;
  jest.spyOn(globalThis, "fetch").mockImplementation(
    () =>
      new Promise((resolve) => {
        respond = resolve;
      }),
  );
  const source = new IcalCalendarSource({
    ...settings,
    calendars: [settings.calendars[0]],
  });
  const refresh = source.refresh(...range);
  await keepSavedCalendars(["bo"]);
  respond(new Response(calendar(event("borttagen", ...time))));
  await refresh;
  expect(await storage.readCalendar("ada")).toBeNull();
});

it("tells when the oldest of the saved events were fetched", async () => {
  const source = new IcalCalendarSource(settings);
  await source.refresh(...range);
  const old = { fetchedAt: "2026-01-01T10:00:00.000Z", events: [] };
  await storage.writeCalendar("bo", JSON.stringify(old));
  const saved = await source.loadSaved(...range);
  expect(saved!.savedAt).toEqual(new Date(old.fetchedAt));
  expect((await source.refresh(...range)).savedAt).toBeUndefined();
});

it("shows fetched events even if they cannot be saved", async () => {
  jest.spyOn(storage, "writeCalendar").mockRejectedValue(new Error("full"));
  const { events, failures } = await new IcalCalendarSource(settings).refresh(
    ...range,
  );
  expect(storage.writeCalendar).toHaveBeenCalled();
  expect(summarize(events)).toEqual(["gemensam: a+b", "egen: a"]);
  expect(failures).toEqual([]);
});

it("saves nothing from a fetch that has been replaced", async () => {
  const replaced = new AbortController();
  // The response arrives just before the fetch is replaced.
  responses.ada = () => {
    const response = new Response(calendar(event("gammal", ...time)));
    const text = response.body!;
    const reader = text.getReader();
    jest.spyOn(text, "getReader").mockReturnValue({
      read: async () => {
        const part = await reader.read();
        if (part.done) replaced.abort();
        return part;
      },
    } as unknown as ReturnType<typeof text.getReader>);
    return response;
  };
  await new IcalCalendarSource(settings).refresh(...range, replaced.signal);
  expect(await storage.readCalendar("ada")).toBeNull();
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

  /** Like the real fetch, never answers but stops when aborted. */
  const hang = () =>
    jest.mocked(fetch).mockImplementation(
      (_, init) =>
        new Promise((_resolve, reject) => {
          init!.signal!.addEventListener("abort", () =>
            reject(new Error("aborted")),
          );
        }),
    );

  it("gives up when the server does not answer", async () => {
    jest.useFakeTimers();
    try {
      hang();
      await Promise.all([
        expect(fetchCalendar(settings.calendars[0].link)).rejects.toMatchObject(
          { problem: "unreachable" },
        ),
        jest.advanceTimersByTimeAsync(20_000),
      ]);
    } finally {
      jest.useRealTimers();
    }
  });

  it("stops when it is aborted", async () => {
    hang();
    const controller = new AbortController();
    const result = fetchCalendar(settings.calendars[0].link, controller.signal);
    controller.abort();
    await expect(result).rejects.toMatchObject({ problem: "unreachable" });
  });

  it("refuses redirects and sends no cookies", async () => {
    await fetchCalendar(settings.calendars[0].link);
    expect(fetch).toHaveBeenCalledWith(
      settings.calendars[0].link,
      expect.objectContaining({ redirect: "error", credentials: "omit" }),
    );
  });

  it("stops downloading when a calendar is too large", async () => {
    let sent = 0;
    responses.ada = () =>
      new Response(
        new ReadableStream({
          pull(controller) {
            sent += 1;
            if (sent > 100) controller.close();
            else controller.enqueue(new Uint8Array(1_000_000));
          },
        }),
      );
    await expect(
      fetchCalendar(settings.calendars[0].link),
    ).rejects.toMatchObject({ problem: "too-large" });
    expect(sent).toBeLessThan(20);
  });

  it("reads letters that are split between two parts", async () => {
    const bytes = new TextEncoder().encode("BEGIN:VCALENDAR å");
    responses.ada = () =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(bytes.slice(0, -1));
            controller.enqueue(bytes.slice(-1));
            controller.close();
          },
        }),
      );
    expect(await fetchCalendar(settings.calendars[0].link)).toBe(
      "BEGIN:VCALENDAR å",
    );
  });

  it.each([
    [() => new Response("", { status: 404 }), "denied"],
    [() => new Response("", { status: 503 }), "server-error"],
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
