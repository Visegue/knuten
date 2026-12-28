import { screen } from "@testing-library/react-native";

import { errorLog } from "@/diagnostics/report-error";
import { writeSpotify } from "@/settings/device-storage";
import { PLAYING_INTERVAL } from "@/spotify/follow-playback";
import { fakeAppState } from "@/test-support/app-state";
import {
  button,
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
  holdBack,
  playing,
  requests,
} from "@/test-support/spotify";

jest.mock("@/settings/device-storage", () =>
  jest.requireActual("@/settings/device-storage.web"),
);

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
  await push("Bakåt");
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

it("asks again soon when the first answer after a command is lost", async () => {
  await renderApp();
  answers.player = refuse(502);
  await push("Pausa");
  await wait(300);
  expect(button("Spela")).toBeTruthy();
  answers.player = { body: playing };
  await wait(700);
  await wait(1500);
  expect(button("Pausa")).toBeTruthy();
});

it("asks again as soon as Spotify allows after a command", async () => {
  await renderApp();
  answers.player = { status: 429, body: {}, headers: { "Retry-After": "2" } };
  await push("Pausa");
  await wait(300);
  answers.player = { body: playing };
  await wait(2000);
  await wait(1500);
  expect(button("Pausa")).toBeTruthy();
});

describe("the back button", () => {
  const at = (progress_ms: number, changes: object = {}) => ({
    body: { ...playing, progress_ms, ...changes },
  });
  const sought = () =>
    requests
      .filter(({ url }) => url.includes("/seek"))
      .map(({ url }) => new URL(url).searchParams.get("position_ms"));

  it.each([
    ["3 seconds into a track", at(2000), 1000, "POST previous"],
    ["later than that", at(2000), 1001, "PUT seek"],
    ["paused later", at(3001, { is_playing: false }), 0, "PUT seek"],
    ["paused early", at(2000, { is_playing: false }), 9000, "POST previous"],
    [
      "early in the first track",
      at(0, { actions: { disallows: { skipping_prev: true } } }),
      0,
      "PUT seek",
    ],
    [
      "late when nothing can be sought",
      at(60_000, { actions: { disallows: { seeking: true } } }),
      0,
      "POST previous",
    ],
  ])("%s", async (_, answer, later, command) => {
    answers.player = answer;
    await renderApp();
    await wait(later);
    await push("Bakåt");
    expect(commands()).toEqual([command]);
    expect(sought()).toEqual(command === "PUT seek" ? ["0"] : []);
  });

  it("goes to the track before when it is pressed twice", async () => {
    await renderApp();
    await push("Bakåt");
    await push("Bakåt");
    expect(commands()).toEqual(["PUT seek", "POST previous"]);
  });

  it.each(["Bakåt", "Nästa låt"])(
    "waits for the other track when %s follows at once",
    async (label) => {
      await renderApp();
      await push("Bakåt");
      await push(label);
      // Only the first command shows yet.
      answers.player = at(300);
      await wait(300);
      answers.player = { body: nextTrack };
      await wait(700);
      expect(screen.getByText("Sol i maj")).toBeTruthy();
    },
  );

  it("is not fooled by an answer from just before it", async () => {
    answers.player = at(3300);
    await renderApp();
    await push("Bakåt");
    // Spotify is a little behind, and has not gone back yet.
    answers.player = at(2900);
    await wait(300);
    await wait(400);
    await push("Bakåt");
    expect(commands()).toEqual(["PUT seek", "POST previous"]);
  });

  it("leads back to the first track right after a skip from it", async () => {
    answers.player = at(60_000, {
      actions: { disallows: { skipping_prev: true } },
    });
    await renderApp();
    await push("Nästa låt");
    await push("Bakåt");
    expect(commands()).toEqual(["POST next", "POST previous"]);
  });

  it("counts what was played before a pause", async () => {
    answers.player = at(1000);
    await renderApp();
    await wait(5000);
    await push("Pausa");
    await push("Bakåt");
    expect(commands()).toEqual(["PUT pause", "PUT seek"]);
  });

  it("does not count the time in a pause", async () => {
    answers.player = at(1000);
    await renderApp();
    await push("Pausa");
    answers.player = at(1000, { is_playing: false });
    await wait(300);
    await wait(5000);
    await push("Bakåt");
    expect(commands()).toEqual(["PUT pause", "POST previous"]);
  });

  it("asks again until the track has started over", async () => {
    await renderApp();
    await push("Bakåt");
    // This answer is from before.
    await wait(300);
    const before = reads();
    answers.player = at(500);
    await wait(700);
    expect(reads()).toBe(before + 1);
    await wait(2500);
    expect(reads()).toBe(before + 1);
  });
});

it("sees that a track has started over", async () => {
  await renderApp();
  answers.player = { body: { ...playing, progress_ms: 0 } };
  await push("Bakåt");
  await wait(300);
  const before = reads();
  await wait(2500);
  expect(reads()).toBe(before);
});

it("waits for the next track when Spotify is behind the count", async () => {
  await renderApp();
  await wait(5000);
  answers.player = { body: { ...playing, progress_ms: 63_500 } };
  await push("Nästa låt");
  await wait(300);
  answers.player = { body: nextTrack };
  await wait(700);
  expect(screen.getByText("Sol i maj")).toBeTruthy();
});

it("waits for the next track although Spotify said that nothing plays", async () => {
  answers.player = { body: paused };
  await renderApp();
  await push("Spela");
  answers.player = { status: 204, body: "" };
  await wait(300);
  answers.player = { body: playing };
  await push("Nästa låt");
  await wait(300);
  answers.player = { body: nextTrack };
  await wait(700);
  expect(screen.getByText("Sol i maj")).toBeTruthy();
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
    await push("Bakåt");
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

  it("tells that no device is active although nothing is left to show", async () => {
    answers.player = { body: paused };
    answers.play = refuse(404, "NO_ACTIVE_DEVICE");
    await renderApp();
    answers.player = { status: 204, body: "" };
    await push("Spela");
    expect(screen.getByText("Inget spelas på kontot Ada.")).toBeTruthy();
    expect(screen.getByText(/Ingen uppspelningsenhet är aktiv/)).toBeTruthy();
  });

  it("is not explained when a skip has already started the music", async () => {
    answers.player = { body: paused };
    answers.play = refuse(403, "UNKNOWN");
    await renderApp();
    answers.player = { body: nextTrack };
    await push("Nästa låt");
    await push("Spela");
    expect(commands()).toEqual(["POST next", "PUT play"]);
    expect(screen.getByText("Sol i maj")).toBeTruthy();
    expect(screen.queryByText(/utförde inte/)).toBeNull();
  });

  it("waits for an answer that shows the skip before it", async () => {
    answers.player = { body: paused };
    answers.play = refuse(403, "UNKNOWN");
    await renderApp();
    await push("Nästa låt");
    await push("Spela");
    answers.player = { body: nextTrack };
    await wait(1500);
    expect(screen.getByText("Sol i maj")).toBeTruthy();
    expect(screen.queryByText(/utförde inte/)).toBeNull();
  });

  it("is explained when a later answer shows that it did nothing", async () => {
    answers.play = refuse(403, "UNKNOWN");
    await renderApp();
    await push("Pausa");
    await push("Spela");
    answers.player = { body: paused };
    await wait(1500);
    expect(button("Spela")).toBeTruthy();
    expect(screen.getByText(/utförde inte/)).toBeTruthy();
  });

  it("is explained when a skip behind it was dropped", async () => {
    answers.pause = refuse(403, "UNKNOWN");
    await renderApp();
    const release = holdBack("/pause");
    await push("Pausa");
    await push("Nästa låt");
    await push("Spela");
    await release();
    expect(commands()).toEqual(["PUT pause"]);
    expect(screen.getByText(/utförde inte/)).toBeTruthy();
  });

  it("is explained when it was a skip, whatever was pressed after it", async () => {
    answers.next = refuse(403, "UNKNOWN");
    await renderApp();
    const release = holdBack("/next");
    await push("Nästa låt");
    await push("Pausa");
    await push("Spela");
    await release();
    expect(screen.getByText(/utförde inte/)).toBeTruthy();
  });

  it("does not hide what the command before it did", async () => {
    answers.pause = refuse(502);
    await renderApp();
    await push("Nästa låt");
    await push("Pausa");
    // Spotify's first answer is from before the skip.
    expect(screen.getByText("Regn på taket")).toBeTruthy();
    answers.player = { body: nextTrack };
    await wait(1500);
    expect(screen.getByText("Sol i maj")).toBeTruthy();
  });

  it("says nothing about an earlier one after a new press", async () => {
    answers.pause = refuse(403, "UNKNOWN");
    await renderApp();
    const release = holdBack("/player");
    await push("Pausa");
    await push("Nästa låt");
    await release();
    expect(commands()).toEqual(["PUT pause", "POST next"]);
    expect(screen.queryByText(/utförde inte/)).toBeNull();
  });

  it("asks for patience when Spotify wants a short pause", async () => {
    answers.pause = { status: 429, body: {}, headers: { "Retry-After": "5" } };
    await renderApp();
    await push("Pausa");
    expect(screen.getByText(/Vänta en stund/)).toBeTruthy();
  });

  it("is logged with nothing but its status", async () => {
    answers.pause = refuse(403, "UNKNOWN");
    await renderApp();
    await push("Pausa");
    expect(JSON.stringify(errorLog.getEntries())).not.toMatch(
      /Player command failed|UNKNOWN|Köket|Regn/,
    );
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

it("lets nothing from before a visit to the background stop a new press", async () => {
  const changeAppState = fakeAppState();
  await renderApp();
  answers.pause = refuse(403, "UNKNOWN");
  const release = holdBack("/pause");
  await push("Pausa");
  await changeAppState("background");
  await changeAppState("active");
  await push("Nästa låt");
  await release();
  expect(commands()).toEqual(["PUT pause", "POST next"]);
  expect(screen.queryByText(/utförde inte/)).toBeNull();
});

it("turns off what Spotify does not allow right now", async () => {
  const actions = {
    disallows: { pausing: true, skipping_prev: true, seeking: true },
  };
  answers.player = { body: { ...playing, actions } };
  await renderApp();
  expect(button("Pausa")).toBeDisabled();
  expect(button("Bakåt")).toBeDisabled();
  expect(button("Nästa låt")).toBeEnabled();
  await push("Pausa");
  expect(commands()).toEqual([]);
});

it("explains a playback device that nobody can control", async () => {
  const device = { ...playing.device, is_restricted: true };
  answers.player = { body: { ...playing, device } };
  await renderApp();
  expect(screen.getByText(/Köket går inte att styra/)).toBeTruthy();
  for (const label of ["Pausa", "Nästa låt", "Bakåt"]) {
    expect(button(label)).toBeDisabled();
  }
});
