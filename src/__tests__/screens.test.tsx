import { act, fireEvent, screen } from "@testing-library/react-native";
import { Slot } from "expo-router";
import { renderRouter } from "expo-router/testing-library";

import { CalendarProvider } from "@/calendar/calendar-provider";
import type {
  CalendarSnapshot,
  CalendarSource,
} from "@/calendar/calendar-source";
import { sampleFamily } from "@/calendar/sample-calendar-source";
import type { CalendarEvent } from "@/domain/event";
import FamilyScreen from "../app/index";
import MemberScreen from "../app/member/[id]";

const events: CalendarEvent[] = [
  {
    kind: "timed",
    id: "1",
    title: "Simskola",
    memberIds: ["maja", "sixten"],
    start: new Date(2026, 0, 8, 16, 30),
    end: new Date(2026, 0, 8, 17, 15),
  },
  {
    kind: "timed",
    id: "2",
    title: "Körövning",
    memberIds: ["olle"],
    start: new Date(2026, 0, 8, 18, 30),
    end: new Date(2026, 0, 8, 20, 30),
  },
];

const working: CalendarSource = {
  loadSaved: async () => null,
  refresh: async () => ({ events, failures: [] }),
};

async function renderApp(source: CalendarSource) {
  await renderRouter(
    {
      _layout: () => (
        <CalendarProvider source={source} family={sampleFamily}>
          <Slot />
        </CalendarProvider>
      ),
      index: FamilyScreen,
      "member/[id]": MemberScreen,
    },
    { initialUrl: "/" },
  );
  await act(async () => {});
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 0, 8, 17, 0) });
});
afterEach(() => {
  jest.useRealTimers();
});

it("shows everyone's events and marks the ongoing one", async () => {
  await renderApp(working);

  expect(screen.getByText("17:00")).toBeTruthy();
  expect(
    screen.getByLabelText("Simskola, 16:30–17:15 · Pågår, Maja och Sixten"),
  ).toBeTruthy();
  expect(screen.getByText("Körövning")).toBeTruthy();
});

it("opens one person's view with only their events", async () => {
  await renderApp(working);

  await fireEvent.press(screen.getByLabelText("Visa Sixten"));

  expect(screen).toHavePathname("/member/sixten");
  expect(screen.getByText("Simskola")).toBeTruthy();
  expect(screen.queryByText("Körövning")).toBeNull();
});

it("shows saved events and offers a retry when an update fails", async () => {
  const refresh = jest
    .fn<Promise<CalendarSnapshot>, []>()
    .mockResolvedValueOnce({
      events,
      failures: [
        { calendarName: "Jobb", showingFrom: new Date(2026, 0, 7, 21, 5) },
      ],
    })
    .mockResolvedValue({ events, failures: [] });
  await renderApp({ loadSaved: async () => null, refresh });

  expect(screen.getByText("Simskola")).toBeTruthy();
  expect(
    screen.getByText(
      "Jobb kunde inte uppdateras. Visar händelser hämtade 7 januari 21:05.",
    ),
  ).toBeTruthy();
  await fireEvent.press(screen.getByText("Försök igen"));
  await act(async () => {});

  expect(screen.queryByText("Försök igen")).toBeNull();
});

it("tells how old saved events are while they are being updated", async () => {
  await renderApp({
    loadSaved: async () => ({
      events,
      failures: [],
      savedAt: new Date(2026, 0, 7, 21, 5),
    }),
    refresh: () => new Promise(() => {}),
  });
  expect(screen.getByText("Simskola")).toBeTruthy();
  expect(
    screen.getByText("Uppdaterar… Visar händelser hämtade 7 januari 21:05."),
  ).toBeTruthy();
});
