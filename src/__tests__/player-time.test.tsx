import { fireEvent, screen } from "@testing-library/react-native";

import { describeLength, formatLength } from "@/domain/format";
import { writeSpotify } from "@/settings/device-storage";
import {
  commands,
  nextTrack,
  paused,
  push,
  reads,
  refuse,
  renderApp,
  wait,
} from "@/test-support/player-app";
import {
  answers,
  connected,
  fakeSpotify,
  flush,
  holdBack,
  playing,
  requests,
} from "@/test-support/spotify";

jest.mock("@/settings/device-storage", () =>
  jest.requireActual("@/settings/device-storage.web"),
);

const time = () => screen.getByLabelText("Tid i låten");
const spoken = () => time().props.accessibilityValue.text;
const slider = () =>
  screen.getByTestId("Tid i låten", { includeHiddenElements: true });
const shows = (text: string) =>
  screen.queryByText(text, { includeHiddenElements: true }) !== null;
const slide = async (event: string, value: number) => {
  await fireEvent(slider(), event, { nativeEvent: { value } });
  await flush();
};
const letGo = async (value: number) => {
  await slide("rNCSliderSlidingStart", 60);
  await slide("rNCSliderValueChange", value);
  await slide("rNCSliderSlidingComplete", value);
};
const speak = async (actionName: string) => {
  await fireEvent(time(), "accessibilityAction", {
    nativeEvent: { actionName },
  });
  await flush();
};
const sought = () =>
  requests
    .filter(({ url }) => url.includes("/seek"))
    .map(({ url }) => new URL(url).searchParams.get("position_ms"));

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(2026, 0, 8, 17, 0) });
  await writeSpotify(JSON.stringify({ ...connected, playerSize: "large" }));
  fakeSpotify();
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it("goes on between the answers without asking for more", async () => {
  await renderApp();
  expect(shows("1:00")).toBe(true);
  expect(shows("3:20")).toBe(true);
  for (const played of ["1:01", "1:02", "1:03"]) {
    // oxlint-disable-next-line no-await-in-loop
    await wait(1000);
    expect(shows(played)).toBe(true);
  }
  expect(spoken()).toBe("1 minut 3 sekunder av 3 minuter 20 sekunder");
  expect(reads()).toBe(1);
});

it("stands still in a pause and starts over with a new track", async () => {
  answers.player = { body: paused };
  await renderApp();
  await wait(5000);
  expect(shows("1:00")).toBe(true);
  answers.player = { body: nextTrack };
  await push("Nästa låt");
  expect(shows("0:00")).toBe(true);
  await wait(300);
  await wait(2000);
  expect(shows("0:02")).toBe(true);
});

it("stops at the end of the track", async () => {
  answers.player = { body: { ...playing, progress_ms: 199_500 } };
  await renderApp();
  await wait(1500);
  expect(
    screen.getAllByText("3:20", { includeHiddenElements: true }),
  ).toHaveLength(2);
});

it("follows the finger, and goes there when it is lifted", async () => {
  await renderApp();
  await slide("rNCSliderSlidingStart", 60);
  await slide("rNCSliderValueChange", 90);
  await wait(1000);
  expect(shows("1:30")).toBe(true);
  expect(commands()).toEqual([]);
  await slide("rNCSliderValueChange", 120);
  await slide("rNCSliderSlidingComplete", 120);
  expect(sought()).toEqual(["120000"]);
  expect(shows("2:00")).toBe(true);

  // Spotify still tells about the old place.
  await wait(300);
  expect(shows("2:00")).toBe(true);
  answers.player = { body: { ...playing, progress_ms: 121_000 } };
  await wait(700);
  expect(shows("2:01")).toBe(true);
});

it("waits for the new place in the track after a skip", async () => {
  await renderApp();
  await push("Nästa låt");
  await letGo(90);
  // Only the skip shows yet.
  answers.player = { body: { ...nextTrack, progress_ms: 300 } };
  await wait(300);
  expect(shows("1:30")).toBe(true);
  answers.player = { body: { ...nextTrack, progress_ms: 90_500 } };
  await wait(700);
  expect(screen.getByText("Sol i maj")).toBeTruthy();
  expect(shows("1:30")).toBe(true);
});

it("stays when Spotify plays another copy of the track", async () => {
  await renderApp();
  await push("Fredagsmys. Ada");
  await push("Sol i maj. Molnen, Åskan. 3 minuter 5 sekunder");
  await letGo(100);
  const external_urls = { spotify: "https://open.spotify.com/track/kopia" };
  answers.player = {
    body: {
      ...nextTrack,
      progress_ms: 200,
      item: { ...nextTrack.item, external_urls },
      context: { uri: "spotify:playlist:fredag" },
    },
  };
  await wait(300);
  expect(spoken()).toMatch(/^1 minut 40 sekunder/);
});

it("goes back when Spotify refuses", async () => {
  answers.seek = refuse(403);
  await renderApp();
  await letGo(120);
  expect(screen.getByText(/utförde inte kommandot/)).toBeTruthy();
  expect(shows("1:00")).toBe(true);
});

it("goes in steps for VoiceOver, but not outside the track", async () => {
  answers.player = { body: { ...paused, progress_ms: 10_000 } };
  await renderApp();
  await speak("decrement");
  await speak("increment");
  expect(sought()).toEqual(["0", "15000"]);
  await letGo(190);
  await speak("increment");
  expect(sought().at(-1)).toBe("199000");
});

it("never goes to the very end", async () => {
  const item = { ...playing.item, duration_ms: 200_040 };
  answers.player = { body: { ...playing, item } };
  await renderApp();
  await letGo(200);
  expect(sought()).toEqual(["199040"]);
});

it("does nothing when it is let go where it was", async () => {
  await renderApp();
  await letGo(60);
  expect(commands()).toEqual([]);
});

it("holds the page still during a drag", async () => {
  await renderApp();
  const isStill = () =>
    screen.container
      .queryAll(({ type }) => type === "RCTScrollView")
      .some(({ props }) => props.scrollEnabled === false);
  await slide("rNCSliderSlidingStart", 60);
  expect(isStill()).toBe(true);
  await slide("rNCSliderSlidingComplete", 60);
  expect(isStill()).toBe(false);
});

it("is not dragged on into another local file", async () => {
  const file = (name: string) => ({
    body: {
      ...paused,
      item: { ...playing.item, name, external_urls: {}, uri: "" },
    },
  });
  answers.player = file("Första filen");
  await renderApp();
  await slide("rNCSliderSlidingStart", 60);
  await slide("rNCSliderValueChange", 120);
  answers.player = file("Andra filen");
  await wait(30_000);
  expect(screen.getByText("Andra filen")).toBeTruthy();
  expect(shows("2:00")).toBe(false);
});

it("cannot be dragged any more without Premium", async () => {
  answers.seek = refuse(403, "PREMIUM_REQUIRED");
  await renderApp();
  await letGo(120);
  await wait(12_000);
  expect(
    screen.queryByTestId("Tid i låten", { includeHiddenElements: true }),
  ).toBeNull();
  expect(shows("1:12") || shows("1:00")).toBe(true);
});

it("goes on counting when the slider disappears during a drag", async () => {
  answers.seek = refuse(403, "PREMIUM_REQUIRED");
  await renderApp();
  const release = holdBack("/seek");
  await letGo(120);
  await slide("rNCSliderSlidingStart", 120);
  await slide("rNCSliderValueChange", 150);
  await release();
  expect(shows("2:30")).toBe(false);
});

it("cannot be dragged when Spotify does not allow it", async () => {
  const actions = { disallows: { seeking: true } };
  answers.player = { body: { ...playing, actions } };
  await renderApp();
  expect(shows("1:00")).toBe(true);
  expect(
    screen.queryByTestId("Tid i låten", { includeHiddenElements: true }),
  ).toBeNull();
  expect(
    screen.getByLabelText("Tid i låten: 1 minut av 3 minuter 20 sekunder"),
  ).toBeTruthy();
});

it.each([
  ["the length", { item: { ...playing.item, duration_ms: undefined } }],
  ["the time", { progress_ms: null }],
  ["the track", { item: null, currently_playing_type: "ad" }],
])("is not shown without %s", async (_, changes) => {
  answers.player = { body: { ...playing, ...changes } };
  await renderApp();
  expect(screen.queryByLabelText(/^Tid i låten/)).toBeNull();
  await push("Mindre spelare");
  expect(
    screen.queryByTestId("time-line", { includeHiddenElements: true }),
  ).toBeNull();
});

it("is only a line in the mini player", async () => {
  await writeSpotify(JSON.stringify(connected));
  await renderApp();
  expect(
    screen.getByTestId("time-line", { includeHiddenElements: true }),
  ).toBeTruthy();
  expect(screen.queryByLabelText(/^Tid i låten/)).toBeNull();
});

it("is written as on a player and said in words", () => {
  expect([0, 65, 3723].map(formatLength)).toEqual(["0:00", "1:05", "1:02:03"]);
  expect([0, 61, 7200, 3723].map(describeLength)).toEqual([
    "0 sekunder",
    "1 minut 1 sekund",
    "2 timmar",
    "1 timme 2 minuter 3 sekunder",
  ]);
});
