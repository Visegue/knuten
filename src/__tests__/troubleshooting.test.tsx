import { act, fireEvent, screen } from "@testing-library/react-native";
import * as Clipboard from "expo-clipboard";
import { router } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import * as Sharing from "expo-sharing";

import { errorLog, reportError } from "@/diagnostics/report-error";
import {
  readErrorLog,
  writeErrorLog,
  writeSettings,
  writeSpotify,
} from "@/settings/device-storage";
import { withMember, type Settings } from "@/settings/settings";
import { useSettings } from "@/settings/settings-provider";
import { calendar, event } from "@/test-support/ical-fixtures";
import {
  answers,
  APP_ID,
  connected,
  fakeSpotify,
  flush,
  holdBack,
  playing,
  press,
  respond,
} from "@/test-support/spotify";
import { PLAYING_INTERVAL } from "@/spotify/follow-playback";
import * as RootLayout from "../app/_layout";
import FamilyScreen from "../app/index";
import CalendarSettingsScreen from "../app/settings/calendar/[id]";
import SettingsScreen from "../app/settings/index";
import SpotifySettingsScreen from "../app/settings/spotify/index";
import TroubleshootingScreen from "../app/settings/troubleshooting";

jest.mock("@/settings/device-storage", () =>
  jest.requireActual("@/settings/device-storage.web"),
);
jest.mock("@expo-google-fonts/familjen-grotesk", () => ({
  useFonts: () => [true, null],
}));
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn() }));
jest.mock("expo-sharing", () => ({ shareAsync: jest.fn() }));
jest.mock("expo-crypto", () => ({
  CryptoDigestAlgorithm: {},
  CryptoEncoding: {},
  getRandomBytes: () => new Uint8Array(32),
  digestStringAsync: async () => "",
}));
const mockOpen = jest.fn();
jest.mock("expo-web-browser", () => ({
  openAuthSessionAsync: (...input: unknown[]) => mockOpen(...input),
}));

const storage = jest.requireMock("@/settings/device-storage");

const settings: Settings = {
  members: [{ id: "tuva", name: "Tuva", color: "#A2402F" }],
  calendars: ["Tuvas", "Simklubben"].map((name) => ({
    id: name,
    name,
    link: `https://example.com/hemlig-${name}/basic.ics`,
    assignedTo: "everyone",
  })),
};
const account = {
  ...connected,
  accounts: [
    { ...connected.accounts[0]!, name: "Tuva", refreshToken: "hemlig-rt" },
  ],
};
/** Everything invented here that must never reach the log. */
const secrets = new RegExp(
  `${APP_ID}|hemlig|Tuva|Simning|Simhallen|Simklubben|Regn|Molnen|Köket|scdn`,
  "i",
);

/** A message like the ones libraries make: secrets, and lines like a stack. */
const leaky = (Type: ErrorConstructor = Error) =>
  new Type(
    `Simning med Tuva https://example.com/hemlig ${APP_ID}\n    at Tuva (/hemlig/Simhallen:1:2)\n    at Regn (native)`,
  );

let calendars: () => Response;
const usual = () =>
  new Response(
    calendar(
      event(
        "Simning",
        "LOCATION:Simhallen",
        "DTSTART:20260108T170000Z",
        "DTEND:20260108T180000Z",
      ),
    ),
  );

/** The whole app with its own layout, so that nothing here is left out. */
async function renderApp(initialUrl = "/") {
  await renderRouter(
    {
      _layout: RootLayout,
      index: FamilyScreen,
      "settings/index": SettingsScreen,
      "settings/calendar/[id]": CalendarSettingsScreen,
      "settings/spotify/index": SpotifySettingsScreen,
      "settings/troubleshooting": TroubleshootingScreen,
    },
    { initialUrl },
  );
  await flush();
}

const goTo = async (page: "/" | "/settings/troubleshooting") => {
  await act(async () => router.push(page));
  await flush();
};

/** The last thing given to the clipboard and to the share sheet. */
const copied = () => jest.mocked(Clipboard.setStringAsync).mock.lastCall?.[0];
const shared = () =>
  decodeURIComponent(jest.mocked(Sharing.shareAsync).mock.lastCall?.[0] ?? "");

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(2026, 0, 8, 17, 0) });
  jest.clearAllMocks();
  mockOpen.mockReset();
  await writeSettings(JSON.stringify(settings));
  await writeSpotify(JSON.stringify(account));
  errorLog.clear();
  fakeSpotify();
  calendars = usual;
  jest
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (input, init) =>
      new URL(String(input)).hostname === "example.com"
        ? calendars()
        : respond(input, init),
    );
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

const entries = () => errorLog.getEntries();
/**
 * Jest rewrites async functions, which then lose their names. The app's own
 * build keeps them, so only the names of other functions are checked here.
 */
const functions = () =>
  entries().flatMap(({ error }) => [
    ...(error.stack ?? []),
    ...(error.cause?.stack ?? []),
  ]);

type Node = { type: string; children: unknown[] | null };
function findAll(node: unknown, type: string): Node[] {
  if (Array.isArray(node)) return node.flatMap((child) => findAll(child, type));
  if (typeof node !== "object" || node === null) return [];
  const { children, ...rest } = node as Node;
  const inside = findAll(children, type);
  return rest.type === type ? [node as Node, ...inside] : inside;
}

/** Opens every way out of the log and checks what each of them holds. */
async function expectNothingPrivate() {
  await goTo("/settings/troubleshooting");
  const rows = screen.getAllByLabelText(/\d+ gånge?r?$/);
  for (const row of rows) {
    // oxlint-disable-next-line no-await-in-loop
    await fireEvent.press(row);
  }
  for (const button of screen.getAllByText("Kopiera")) {
    // oxlint-disable-next-line no-await-in-loop
    await fireEvent.press(button);
  }
  await press("Dela loggen");
  await act(async () => jest.advanceTimersByTime(60_000));
  const copies = jest.mocked(Clipboard.setStringAsync).mock.calls.flat();
  expect(copies).toHaveLength(rows.length);
  // The page underneath, with the calendar and the music, is still there.
  const pages = findAll(screen.toJSON(), "RNSScreen");
  const page = JSON.stringify(pages.at(-1));
  for (const text of [readErrorLog()!, page, shared(), ...copies]) {
    expect(text).toMatch(/Error/);
    expect(text).not.toMatch(secrets);
  }
}

describe("saves an unexpected error without private details", () => {
  it("in the player", async () => {
    const images = jest.spyOn(Array.prototype, "sort");
    images.mockImplementation(function sort(this: unknown[]) {
      if (JSON.stringify(this).includes("scdn")) throw leaky(TypeError);
      return this;
    });
    await renderApp();
    images.mockRestore();
    expect(entries()).toMatchObject([
      {
        area: "player",
        step: "fetch-playback",
        page: "/",
        error: { type: "TypeError" },
      },
    ]);
    expect(functions().map(({ name }) => name)).toEqual(
      // Jest gives the function from another file the name of its caller.
      expect.arrayContaining(["sort", "parsePlayback"]),
    );
    await expectNothingPrivate();
  });

  it.each([
    [404, { status: 404 }],
    [502, { status: 502 }],
  ])("in an answer from Spotify: %i", async (status, facts) => {
    answers.player = { status, body: { ...playing, error: leaky().message } };
    await renderApp();
    expect(entries()).toMatchObject([{ area: "player", error: facts }]);
    expect(entries()[0]?.error).not.toHaveProperty("size");
    expect(entries()[0]?.error).not.toHaveProperty("duration");
    await expectNothingPrivate();
  });

  it("in a calendar", async () => {
    calendars = () =>
      new Response(leaky().message, {
        status: 503,
        statusText: "Tuva",
      });
    await renderApp();
    expect(entries()).toMatchObject(
      [2, 1].map((position) => ({
        area: "calendar",
        step: "fetch-calendar",
        calendar: { position, total: 2 },
        error: { type: "CalendarLinkError", status: 503, duration: 0 },
      })),
    );
    expect(functions()).not.toHaveLength(0);
    await expectNothingPrivate();
  });

  it("in a file that is not a calendar", async () => {
    calendars = () => new Response("Simning med Tuva");
    await renderApp();
    expect(entries()[0]?.error).toMatchObject({
      problem: "not-a-calendar",
      size: 16,
    });
    await expectNothingPrivate();
  });

  it("in an event that cannot be read", async () => {
    calendars = () =>
      new Response(
        calendar(
          event("Simning", "DTSTART:20260108T170000Z", "Tuva i Simhallen"),
          event("Annat", "DTSTART:20260108T170000Z"),
        ),
      );
    await renderApp();
    expect(entries()).toMatchObject(
      [2, 1].map((position) => ({
        area: "calendar",
        step: "read-event",
        calendar: { position, total: 2 },
      })),
    );
    await expectNothingPrivate();
  });

  it("in the Spotify login", async () => {
    await writeSpotify(JSON.stringify({ appId: APP_ID, account: null }));
    mockOpen.mockRejectedValue(leaky(TypeError));
    await renderApp("/settings/spotify");
    await press("Jag godkänner villkoren och integritetspolicyn");
    await press("Logga in hos Spotify");
    expect(entries()).toMatchObject([
      {
        area: "spotify-login",
        step: "connect",
        page: "/settings/spotify",
        error: { problem: "failed", cause: { type: "TypeError" } },
      },
    ]);
    expect(functions()).not.toHaveLength(0);
    await expectNothingPrivate();
  });

  it("when the storage fails", async () => {
    const error = Object.assign(leaky(), { code: "ERR_KEY_CHAIN" });
    jest.spyOn(storage, "writeSpotify").mockRejectedValue(error);
    await renderApp();
    expect(entries()).toMatchObject([
      {
        area: "storage",
        step: "write-spotify",
        error: { codes: ["ERR_KEY_CHAIN"] },
      },
    ]);
    await expectNothingPrivate();
  });

  it("in the settings", async () => {
    let change = async () => {};
    const original = SettingsScreen;
    function Settings() {
      const { save } = useSettings();
      change = () =>
        save((current) => {
          withMember(current, settings.members[0]!);
          throw leaky(TypeError);
        });
      return original();
    }
    await renderRouter(
      {
        _layout: RootLayout,
        "settings/index": Settings,
        "settings/troubleshooting": TroubleshootingScreen,
      },
      { initialUrl: "/settings" },
    );
    await flush();
    await expect(change()).rejects.toThrow("Simning");
    expect(entries()).toMatchObject([
      { area: "settings", step: "save-settings", page: "/settings" },
    ]);
    await expectNothingPrivate();
  });
});

it("saves an error in an answer that arrives after the page was left", async () => {
  await renderApp();
  const release = holdBack("/player");
  await act(async () => jest.advanceTimersByTime(PLAYING_INTERVAL));
  await flush();
  await goTo("/settings/troubleshooting");
  const parse = jest.spyOn(Array.prototype, "sort");
  parse.mockImplementation(function sort(this: unknown[]) {
    if (JSON.stringify(this).includes("scdn")) throw leaky(TypeError);
    return this;
  });
  await release();
  parse.mockRestore();
  expect(entries()).toMatchObject([{ step: "fetch-playback" }]);
});

it("saves nothing when the network is gone or the login has ended", async () => {
  jest.mocked(globalThis.fetch).mockRejectedValue(leaky(TypeError));
  await renderApp();
  await act(async () => jest.advanceTimersByTime(60_000));
  await flush();
  expect(entries()).toEqual([]);
});

describe("a page that crashes", () => {
  const broken = {
    ...account,
    accounts: [{ ...account.accounts[0]!, loggedInAt: "Tuva" }],
  };

  it("offers another try and the log, and the others still work", async () => {
    jest.spyOn(console, "error").mockImplementation();
    await writeSpotify(JSON.stringify(broken));
    await renderApp("/settings/spotify");
    expect(screen.getByText(/sidan kan inte visas/)).toBeTruthy();
    expect(entries()).toMatchObject([
      {
        area: "view",
        step: "render",
        page: "/settings/spotify",
        error: { type: "RangeError", message: "Invalid time value" },
      },
    ]);
    await press("Visa felloggen");
    expect(screen.getByText("RangeError: Invalid time value")).toBeTruthy();
    await press("Dölj felloggen");
    await press("Försök igen");
    expect(screen.getByText(/sidan kan inte visas/)).toBeTruthy();
    await goTo("/");
    expect(screen.queryByText(/sidan kan inte visas/)).toBeNull();
    await expectNothingPrivate();
  });
});

it("shows and copies the log when the settings cannot be read", async () => {
  jest.spyOn(storage, "readSettings").mockRejectedValue(leaky());
  await renderApp();
  expect(screen.getByText(/gick inte att läsa/)).toBeTruthy();
  await press("Visa felloggen");
  await fireEvent.press(screen.getByLabelText(/Lagringen/));
  await press("Kopiera");
  expect(copied()).toContain("Lagringen: läsa inställningarna");
  expect(screen.getByText("Kopierat")).toBeTruthy();
  expect(copied()).not.toMatch(secrets);
});

describe("the page Felsökning", () => {
  const fail = () => reportError(leaky(), { area: "app", step: "uncaught" });

  it("is reached from the settings and is empty at first", async () => {
    await renderApp("/settings");
    await press("Felsökning");
    expect(screen).toHavePathname("/settings/troubleshooting");
    expect(screen.getByText("Inga fel är sparade.")).toBeTruthy();
  });

  it("shares the log as a text file and removes the file", async () => {
    const remove = jest.spyOn(storage, "deleteSharedLog");
    fail();
    await renderApp("/settings/troubleshooting");
    await press("Dela loggen");
    expect(shared()).toContain("Fellogg från Knuten");
    expect(jest.mocked(Sharing.shareAsync).mock.lastCall?.[1]).toMatchObject({
      mimeType: "text/plain",
    });
    expect(remove).toHaveBeenCalledTimes(1);

    jest.mocked(Sharing.shareAsync).mockRejectedValueOnce(leaky());
    await press("Dela loggen");
    expect(screen.getByText("Det gick inte att dela loggen.")).toBeTruthy();
    expect(remove).toHaveBeenCalledTimes(2);
  });

  it("shares once at a time, so that no share loses its file", async () => {
    let finish = () => {};
    jest.mocked(Sharing.shareAsync).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    fail();
    await renderApp("/settings/troubleshooting");
    await press("Dela loggen");
    await press("Dela loggen");
    expect(Sharing.shareAsync).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    await press("Dela loggen");
    expect(Sharing.shareAsync).toHaveBeenCalledTimes(2);
  });

  it("clears the log after a confirmation", async () => {
    fail();
    await renderApp("/settings/troubleshooting");
    await press("Rensa loggen");
    await press("Avbryt");
    expect(entries()).toHaveLength(1);
    await press("Rensa loggen");
    const write = jest
      .spyOn(storage, "writeErrorLog")
      .mockImplementationOnce(() => {
        throw leaky();
      });
    await press("Ja, ta bort");
    expect(screen.getByText(/kunde inte rensas/)).toBeTruthy();
    write.mockRestore();
    await press("Ja, ta bort");
    expect(screen.getByText("Inga fel är sparade.")).toBeTruthy();
    expect(readErrorLog()).toBe("[]");
  });

  it("shows more of a long log on request", async () => {
    for (let index = 0; index < 60; index += 1) {
      reportError(leaky(), {
        area: "calendar",
        step: "fetch-calendar",
        calendar: { position: index, total: 60 },
      });
    }
    await renderApp("/settings/troubleshooting");
    expect(screen.getAllByText("Error")).toHaveLength(50);
    await press("Visa fler");
    expect(screen.getAllByText("Error")).toHaveLength(60);
    expect(screen.queryByText("Visa fler")).toBeNull();
  });
});

it("does not crash on a log that another version has written", async () => {
  writeErrorLog('[{"area":"okänt"}]');
  await renderApp("/settings/troubleshooting");
  expect(screen.getByText("Inga fel är sparade.")).toBeTruthy();
});
