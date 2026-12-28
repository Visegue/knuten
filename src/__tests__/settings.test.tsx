import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Slot } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { useEffect } from "react";
import { Text } from "react-native";

import { keepSavedCalendars } from "@/calendar/saved-calendar";
import { FamilyCalendar } from "@/calendar/family-calendar";
import {
  readCalendar,
  readSettings,
  writeSettings,
} from "@/settings/device-storage";
import {
  calendarsOnlyFor,
  emptySettings,
  withMember,
  withoutMember,
  type Settings,
} from "@/settings/settings";
import { SettingsProvider, useSettings } from "@/settings/settings-provider";
import { SpotifyProvider } from "@/spotify/spotify-provider";
import { calendar, event } from "@/test-support/ical-fixtures";
import FamilyScreen from "../app/index";
import CalendarSettingsScreen from "../app/settings/calendar/[id]";
import SettingsScreen from "../app/settings/index";
import MemberSettingsScreen from "../app/settings/member/[id]";

jest.mock("@/settings/device-storage", () =>
  jest.requireActual("@/settings/device-storage.web"),
);

const LINK = "https://example.com/hemlig/basic.ics";

const family: Settings = {
  members: [
    { id: "a", name: "Ada", color: "#A2402F" },
    { id: "b", name: "Bo", color: "#2F6690" },
  ],
  calendars: [
    { id: "own", name: "Adas", link: LINK, assignedTo: ["a"] },
    { id: "shared", name: "Delad", link: LINK, assignedTo: ["a", "b"] },
    { id: "all", name: "Alla", link: LINK, assignedTo: "everyone" },
  ],
};

const saved = async () => JSON.parse((await readSettings())!) as Settings;
const flush = () => act(async () => {});

async function renderApp(initialUrl: string, settings: Settings) {
  await writeSettings(JSON.stringify(settings));
  await renderRouter(
    {
      _layout: () => (
        <SettingsProvider onLoadError={<Text>Fel</Text>}>
          <FamilyCalendar>
            <SpotifyProvider>
              <Slot />
            </SpotifyProvider>
          </FamilyCalendar>
        </SettingsProvider>
      ),
      index: FamilyScreen,
      "settings/index": SettingsScreen,
      "settings/member/[id]": MemberSettingsScreen,
      "settings/calendar/[id]": CalendarSettingsScreen,
    },
    { initialUrl },
  );
  await flush();
}

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(2026, 0, 6, 7, 0) });
  await keepSavedCalendars([]);
  jest
    .spyOn(globalThis, "fetch")
    .mockImplementation(
      async () =>
        new Response(
          calendar(
            event(
              "Simning",
              "DTSTART:20260106T080000Z",
              "DTEND:20260106T090000Z",
            ),
          ),
        ),
    );
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it("replaces the sample data with the first person's calendar", async () => {
  await renderApp("/", emptySettings);
  expect(screen.getByText("Det här är exempeldata.")).toBeTruthy();

  await fireEvent.press(screen.getByText("Lägg till er familj"));
  await fireEvent.press(screen.getByText("Lägg till person"));
  await fireEvent.changeText(screen.getByLabelText("Namn"), " Ada ");
  await fireEvent.press(screen.getByText("Spara"));
  await flush();
  await fireEvent.press(screen.getByText("Lägg till kalender"));
  await fireEvent.changeText(screen.getByLabelText("Hemlig adress"), LINK);
  await fireEvent.press(screen.getByLabelText("Ada"));
  await fireEvent.press(screen.getByText("Spara"));
  await flush();

  expect(screen).toHavePathname("/settings");
  expect(screen.getByText("Tuvas aktiviteter, vår")).toBeTruthy();
  await fireEvent.press(screen.getByText("‹ Hela familjen"));
  await flush();
  expect(screen.getByText("Simning")).toBeTruthy();
  expect(screen.queryByText("Det här är exempeldata.")).toBeNull();
});

it("explains a bad link and saves nothing", async () => {
  await renderApp("/settings/calendar/new", { ...family, calendars: [] });
  await fireEvent.press(screen.getByLabelText("Hela familjen"));
  await fireEvent.changeText(
    screen.getByLabelText("Hemlig adress"),
    "http://example.com/a.ics",
  );
  await fireEvent.press(screen.getByText("Spara"));
  await flush();

  expect(screen.getByText(/Länken är inte krypterad/)).toBeTruthy();
  expect((await saved()).calendars).toEqual([]);
});

it("explains when a calendar is damaged", async () => {
  await renderApp("/settings/calendar/new", { ...family, calendars: [] });
  jest
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response("BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\n"));
  await fireEvent.press(screen.getByLabelText("Hela familjen"));
  await fireEvent.changeText(screen.getByLabelText("Hemlig adress"), LINK);
  await fireEvent.press(screen.getByText("Spara"));
  await flush();

  expect(screen.getByText(/leder inte till en kalender/)).toBeTruthy();
  expect((await saved()).calendars).toEqual([]);
});

it("hides a saved link and keeps it when the field is left empty", async () => {
  await renderApp("/settings/calendar/own", family);
  expect(JSON.stringify(screen.toJSON())).not.toContain("hemlig/basic");

  await fireEvent.changeText(
    screen.getByLabelText("Namn på kalendern"),
    "Jobbet",
  );
  await fireEvent.press(screen.getByText("Spara"));
  await flush();

  expect((await saved()).calendars[0]).toMatchObject({
    name: "Jobbet",
    link: LINK,
  });
});

it("deletes a calendar's link and saved events after confirmation", async () => {
  await renderApp("/settings/calendar/own", family);
  expect(await readCalendar("own")).not.toBeNull();

  await fireEvent.press(screen.getByText("Ta bort kalender"));
  expect((await saved()).calendars).toHaveLength(3);
  await fireEvent.press(screen.getByText("Ja, ta bort"));
  await flush();

  expect((await saved()).calendars.map(({ id }) => id)).toEqual([
    "shared",
    "all",
  ]);
  expect(await readCalendar("own")).toBeNull();
});

/** Makes the next fetch wait until the returned function is called. */
function holdNextFetch() {
  let release = () => {};
  jest.mocked(globalThis.fetch).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = () => resolve(new Response(calendar()));
      }),
  );
  return () => release();
}

it("does not bring back a calendar removed while its new link is checked", async () => {
  await renderApp("/settings/calendar/own", family);
  const release = holdNextFetch();
  await fireEvent.changeText(
    screen.getByLabelText("Byt hemlig adress"),
    "https://example.com/ny/basic.ics",
  );
  await fireEvent.press(screen.getByText("Spara"));
  await fireEvent.press(screen.getByText("Ta bort kalender"));
  await fireEvent.press(screen.getByText("Ja, ta bort"));
  await flush();
  await act(async () => release());

  expect((await saved()).calendars.map(({ id }) => id)).toEqual([
    "shared",
    "all",
  ]);
  expect(await readSettings()).not.toContain("example.com/ny");
});

it("cancels a new calendar when the page is left during the check", async () => {
  await renderApp("/settings/calendar/new", { ...family, calendars: [] });
  const release = holdNextFetch();
  await fireEvent.press(screen.getByLabelText("Hela familjen"));
  await fireEvent.changeText(screen.getByLabelText("Hemlig adress"), LINK);
  await fireEvent.press(screen.getByText("Spara"));
  await fireEvent.press(screen.getByText("‹ Inställningar"));
  await fireEvent.press(screen.getByText("Lägg till person"));
  await fireEvent.changeText(screen.getByLabelText("Namn"), "Cia");
  await fireEvent.press(screen.getByText("Spara"));
  await flush();
  await act(async () => release());

  const { members, calendars } = await saved();
  expect(members.map(({ name }) => name)).toEqual(["Ada", "Bo", "Cia"]);
  expect(calendars).toEqual([]);
});

it("applies simultaneous changes one after another", async () => {
  await writeSettings(JSON.stringify(emptySettings));
  let save!: ReturnType<typeof useSettings>["save"];
  function Grab() {
    const settings = useSettings();
    useEffect(() => {
      save = settings.save;
    }, [settings]);
    return null;
  }
  await render(
    <SettingsProvider onLoadError={null}>
      <Grab />
    </SettingsProvider>,
  );
  await flush();
  await act(async () => {
    await Promise.all(
      family.members.map((member) =>
        save((current) => withMember(current, member)),
      ),
    );
  });
  expect((await saved()).members).toEqual(family.members);
});

it("deletes the old events when the link is changed", async () => {
  await renderApp("/settings/calendar/own", family);
  expect(await readCalendar("own")).not.toBeNull();
  await fireEvent.changeText(screen.getByLabelText("Byt hemlig adress"), LINK);
  await fireEvent.press(screen.getByText("Spara"));
  await flush();

  const [changed] = (await saved()).calendars;
  expect(changed).toMatchObject({ name: "Adas", assignedTo: ["a"] });
  expect(changed.id).not.toBe("own");
  expect(await readCalendar("own")).toBeNull();
  expect(await readCalendar(changed.id)).not.toBeNull();
});

it("changes a person", async () => {
  await renderApp("/settings/member/a", family);
  await fireEvent.changeText(screen.getByLabelText("Namn"), "Adina");
  await fireEvent.press(screen.getByLabelText("Lila"));
  await fireEvent.press(screen.getByText("Spara"));
  await flush();
  expect((await saved()).members).toEqual([
    { id: "a", name: "Adina", color: "#6F4A8E" },
    family.members[1],
  ]);
});

it("still lists the family's calendar when nobody is left", async () => {
  await renderApp("/settings", { ...family, members: [] });
  expect(screen.getByLabelText("Ändra Alla, Hela familjen")).toBeTruthy();
});

it("removes a person's own calendars but keeps shared ones", () => {
  expect(calendarsOnlyFor(family, "a").map(({ id }) => id)).toEqual(["own"]);
  const remaining = withoutMember(family, "a");
  expect(remaining.members.map(({ id }) => id)).toEqual(["b"]);
  expect(
    remaining.calendars.map(({ id, assignedTo }) => [id, assignedTo]),
  ).toEqual([
    ["shared", ["b"]],
    ["all", "everyone"],
  ]);
});

it("does not start with empty settings when they cannot be read", async () => {
  jest.spyOn(JSON, "parse").mockImplementationOnce(() => {
    throw new SyntaxError();
  });
  await renderApp("/", family);
  expect(screen.getByText("Fel")).toBeTruthy();
});
