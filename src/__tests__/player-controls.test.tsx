import { act, fireEvent, screen } from "@testing-library/react-native";
import { Slot } from "expo-router";
import { renderRouter } from "expo-router/testing-library";

import { CalendarProvider } from "@/calendar/calendar-provider";
import { sampleFamily } from "@/calendar/sample-calendar-source";
import { errorLog } from "@/diagnostics/report-error";
import { writeSpotify } from "@/settings/device-storage";
import { PLAYING_INTERVAL } from "@/spotify/follow-playback";
import { SpotifyProvider } from "@/spotify/spotify-provider";
import {
  answers,
  connected,
  fakeSpotify,
  flush,
  holdBack,
  playing,
  requests,
} from "@/test-support/spotify";
import FamilyScreen from "../app/index";

jest.mock("@/settings/device-storage", () =>
  jest.requireActual("@/settings/device-storage.web"),
);

const calendar = {
  loadSaved: async () => null,
  refresh: async () => ({ events: [], failures: [] }),
};

async function renderApp() {
  await renderRouter(
    {
      _layout: () => (
        <CalendarProvider source={calendar} family={sampleFamily}>
          <SpotifyProvider>
            <Slot />
          </SpotifyProvider>
        </CalendarProvider>
      ),
      index: FamilyScreen,
    },
    { initialUrl: "/" },
  );
  await flush();
}

const wait = async (time: number) => {
  await act(async () => jest.advanceTimersByTime(time));
  await flush();
};
const button = (label: string) => screen.getByLabelText(label);
const push = async (label: string) => {
  await fireEvent.press(button(label));
  await flush();
};
/** The commands that have reached Spotify. */
const commands = () =>
  requests.flatMap(({ method, url }) =>
    method === "GET" || url.endsWith("/token")
      ? []
      : `${method} ${new URL(url).pathname.split("/").at(-1)}`,
  );
const reads = () =>
  requests.filter(({ url }) => new URL(url).pathname.endsWith("/player"))
    .length;

const paused = { ...playing, is_playing: false };
const nextTrack = {
  ...playing,
  progress_ms: 0,
  item: {
    ...playing.item,
    name: "Sol i maj",
    external_urls: { spotify: "https://open.spotify.com/track/sol" },
  },
};
const refuse = (status: number, reason?: string) => ({
  status,
  body: { error: { status, message: "Player command failed", reason } },
});

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(2026, 0, 8, 17, 0) });
  await writeSpotify(JSON.stringify(connected));
  errorLog.clear();
  fakeSpotify();
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it("pauses and plays, and shows it before Spotify has caught up", async () => {
  await renderApp();
  await push("Pausa");
  expect(screen.getByText("Ada · Pausad på Köket")).toBeTruthy();
  expect(commands()).toEqual(["PUT pause"]);

  // Spotify still says that the music plays.
  await wait(300);
  expect(reads()).toBe(2);
  expect(button("Spela")).toBeTruthy();
  answers.player = { body: paused };
  await wait(700);
  expect(reads()).toBe(3);
  expect(button("Spela")).toBeTruthy();

  await push("Spela");
  expect(button("Pausa")).toBeTruthy();
  expect(commands()).toEqual(["PUT pause", "PUT play"]);
});

it("shows the next track soon after a press", async () => {
  await renderApp();
  answers.player = { body: nextTrack };
  await push("Nästa låt");
  await wait(300);
  expect(screen.getByText("Sol i maj")).toBeTruthy();
  answers.player = { body: playing };
  await push("Föregående låt");
  await wait(300);
  expect(screen.getByText("Regn på taket")).toBeTruthy();
  expect(commands()).toEqual(["POST next", "POST previous"]);
});

it("shows what really plays when a command leads to nothing", async () => {
  await renderApp();
  await push("Pausa");
  await wait(300);
  await wait(700);
  expect(button("Spela")).toBeTruthy();
  await wait(1500);
  expect(button("Pausa")).toBeTruthy();
  // The usual pace goes on afterwards.
  const before = reads();
  await wait(PLAYING_INTERVAL);
  expect(reads()).toBe(before + 1);
});

it("does not let an older answer undo a press", async () => {
  await renderApp();
  const release = holdBack("/player");
  await wait(PLAYING_INTERVAL);
  fakeAgain();
  await push("Pausa");
  await release();
  expect(button("Spela")).toBeTruthy();
});

/** Answers at once again, after `holdBack`. */
function fakeAgain() {
  const { player } = answers;
  const earlier = [...requests];
  fakeSpotify();
  requests.push(...earlier);
  answers.player = player;
}

describe("quick presses", () => {
  it("only send the last of play and pause", async () => {
    await renderApp();
    const release = holdBack("/pause");
    await push("Pausa");
    await push("Spela");
    await push("Pausa");
    await push("Spela");
    expect(commands()).toEqual(["PUT pause"]);
    expect(button("Pausa")).toBeTruthy();
    await release();
    expect(commands()).toEqual(["PUT pause", "PUT play"]);
    await wait(300);
    expect(button("Pausa")).toBeTruthy();
  });

  it("send nothing more when they end where they began", async () => {
    await renderApp();
    const release = holdBack("/pause");
    await push("Pausa");
    await push("Spela");
    await push("Pausa");
    await release();
    expect(commands()).toEqual(["PUT pause"]);
    expect(button("Spela")).toBeTruthy();
  });

  it("skip one track each, in order", async () => {
    await renderApp();
    const release = holdBack("/next");
    await push("Nästa låt");
    await push("Nästa låt");
    await push("Föregående låt");
    expect(commands()).toEqual(["POST next"]);
    await release();
    await release();
    expect(commands()).toEqual(["POST next", "POST next", "POST previous"]);
  });

  it("show the last track, not one on the way", async () => {
    await renderApp();
    await push("Nästa låt");
    await push("Nästa låt");
    answers.player = { body: nextTrack };
    await wait(300);
    answers.player = {
      body: { ...nextTrack, item: { ...nextTrack.item, name: "Snö i april" } },
    };
    await wait(700);
    expect(screen.getByText("Snö i april")).toBeTruthy();
  });
});

describe("a refused command", () => {
  it.each([
    [403, "PREMIUM_REQUIRED", /behöver Spotify Premium/],
    [404, "NO_ACTIVE_DEVICE", /Ingen uppspelningsenhet är aktiv/],
    [404, undefined, /Ingen uppspelningsenhet är aktiv/],
    [403, "DEVICE_NOT_CONTROLLABLE", /Köket går inte att styra/],
    [403, "UNKNOWN", /utförde inte kommandot/],
    [403, "constructor", /utförde inte kommandot/],
    [502, undefined, /Spotify har problem/],
  ])("%i %s is explained for a while", async (status, reason, text) => {
    answers.pause = refuse(status, reason);
    await renderApp();
    await push("Pausa");
    expect(screen.getByText(text)).toBeTruthy();
    expect(button("Pausa")).toBeTruthy();
    expect(reads()).toBe(2);
    await wait(PLAYING_INTERVAL);
    expect(screen.queryByText(text)).toBeNull();
  });

  it("is not explained when the music already does what was asked", async () => {
    answers.player = { body: paused };
    answers.play = refuse(403, "UNKNOWN");
    await renderApp();
    answers.player = { body: playing };
    await push("Spela");
    expect(screen.queryByText(/utförde inte/)).toBeNull();
    expect(button("Pausa")).toBeTruthy();
  });

  it("stops the ones that wait behind it", async () => {
    answers.next = refuse(403, "UNKNOWN");
    await renderApp();
    const release = holdBack("/next");
    await push("Nästa låt");
    await push("Nästa låt");
    await release();
    expect(commands()).toEqual(["POST next"]);
    // A new press works at once.
    answers.next = { status: 204, body: "" };
    await push("Nästa låt");
    await release();
    expect(commands()).toEqual(["POST next", "POST next"]);
    expect(screen.queryByText(/utförde inte/)).toBeNull();
  });

  it("is logged with nothing but its status", async () => {
    answers.pause = refuse(403, "UNKNOWN");
    await renderApp();
    await push("Pausa");
    expect(errorLog.getEntries()).toMatchObject([
      {
        step: "control-playback",
        error: { problem: "refused", status: 403 },
      },
    ]);
  });
});

it("tells when the network is gone and shows what last played", async () => {
  await renderApp();
  jest.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
  await push("Pausa");
  expect(screen.getByText(/gick inte att nå/)).toBeTruthy();
  expect(button("Pausa")).toBeTruthy();
});

it("waits with commands too when Spotify asks it to", async () => {
  await renderApp();
  answers.pause = { status: 429, body: {}, headers: { "Retry-After": "300" } };
  await push("Pausa");
  expect(screen.getByText(/Försöker igen kl\. 17:05/)).toBeTruthy();
  expect(screen.queryByLabelText("Pausa")).toBeNull();
  expect(reads()).toBe(1);
});

it("sends a command again with a new access token", async () => {
  await renderApp();
  answers.next = { status: 401, body: {} };
  await push("Nästa låt");
  expect(commands()).toEqual(["POST next", "POST next"]);
  expect(screen.getByText(/utförde inte kommandot/)).toBeTruthy();
});

it("forgets presses when the player is hidden", async () => {
  await renderApp();
  const release = holdBack("/next");
  await push("Nästa låt");
  await push("Nästa låt");
  await push("Dölj spelaren");
  await release();
  await wait(5000);
  expect(commands()).toEqual(["POST next"]);
});

it("turns off what Spotify does not allow right now", async () => {
  const actions = { disallows: { pausing: true, skipping_prev: true } };
  answers.player = { body: { ...playing, actions } };
  await renderApp();
  expect(button("Pausa")).toBeDisabled();
  expect(button("Föregående låt")).toBeDisabled();
  expect(button("Nästa låt")).toBeEnabled();
  await push("Pausa");
  expect(commands()).toEqual([]);
});

it("explains a playback device that nobody can control", async () => {
  const device = { ...playing.device, is_restricted: true };
  answers.player = { body: { ...playing, device } };
  await renderApp();
  expect(screen.getByText(/Köket går inte att styra/)).toBeTruthy();
  for (const label of ["Pausa", "Nästa låt", "Föregående låt"]) {
    expect(button(label)).toBeDisabled();
  }
});
