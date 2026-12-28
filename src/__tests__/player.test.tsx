import { act, fireEvent, screen } from "@testing-library/react-native";
import { Stack, router } from "expo-router";
import { useState } from "react";
import { renderRouter } from "expo-router/testing-library";
import { AppState, Linking, Text } from "react-native";

import { CalendarProvider } from "@/calendar/calendar-provider";
import { sampleFamily } from "@/calendar/sample-calendar-source";
import { readSpotify, writeSpotify } from "@/settings/device-storage";
import { parsePlayback } from "@/spotify/playback";
import { SpotifyProvider, useSpotify } from "@/spotify/spotify-provider";
import { IDLE_INTERVAL, PLAYING_INTERVAL } from "@/spotify/follow-playback";
import { fakeAppState } from "@/test-support/app-state";
import {
  answers,
  APP_ID,
  connected,
  fakeSpotify,
  flush,
  holdBack,
  playing,
  press,
  requests,
  respond,
} from "@/test-support/spotify";
import FamilyScreen from "../app/index";

jest.mock("@/settings/device-storage", () =>
  jest.requireActual("@/settings/device-storage.web"),
);

const { inspect } = jest.requireActual("node:util");

const calendar = {
  loadSaved: async () => null,
  refresh: async () => ({ events: [], failures: [] }),
};

function SpotifySettings() {
  const { checkLogin, connect, disconnect, fetchPlayback } = useSpotify();
  const [outcome, setOutcome] = useState("");
  // Returns nothing, since pressing would otherwise wait for the answer.
  const tell = (action: () => Promise<unknown>) => () => {
    setOutcome("");
    void action().then(
      () => setOutcome("Lyckades"),
      (error) => setOutcome(String(error)),
    );
  };
  const { signal } = new AbortController();
  return (
    <>
      <Text onPress={() => void disconnect("ada")}>Koppla bort</Text>
      <Text onPress={tell(() => checkLogin("ada"))}>Kontrollera</Text>
      <Text onPress={tell(() => connect())}>Koppla</Text>
      <Text onPress={tell(() => fetchPlayback(signal))}>Hämta</Text>
      <Text>{outcome}</Text>
    </>
  );
}

async function renderApp() {
  await renderRouter(
    {
      _layout: () => (
        <CalendarProvider source={calendar} family={sampleFamily}>
          <SpotifyProvider>
            <Stack />
          </SpotifyProvider>
        </CalendarProvider>
      ),
      index: FamilyScreen,
      "settings/spotify/index": SpotifySettings,
    },
    { initialUrl: "/" },
  );
  await flush();
}

const asked = (name: string) =>
  requests.filter(({ url }) => new URL(url).pathname.endsWith(name)).length;
const wait = async (time: number) => {
  await act(async () => jest.advanceTimersByTime(time));
  await flush();
};
const showsTrack = () => screen.queryByText("Regn på taket") !== null;

let changeAppState: ReturnType<typeof fakeAppState>;

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(2026, 0, 8, 17, 0) });
  await writeSpotify(JSON.stringify(connected));
  fakeSpotify();
  changeAppState = fakeAppState();
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it("shows no player without an account", async () => {
  await writeSpotify(JSON.stringify({ appId: APP_ID, account: null }));
  await renderApp();
  expect(screen.queryByText("Dölj")).toBeNull();
  expect(screen.queryByText("Visa spelaren")).toBeNull();
  expect(requests).toHaveLength(0);
});

it("shows what is playing and opens the large player, not Spotify", async () => {
  const open = jest.spyOn(Linking, "openURL").mockResolvedValue();
  open.mockClear();
  await renderApp();
  expect(showsTrack()).toBe(true);
  expect(screen.getByText("Molnen, Åskan")).toBeTruthy();
  expect(screen.getByText("Ada · Spelas på Köket")).toBeTruthy();
  await fireEvent.press(
    screen.getByLabelText(
      "Regn på taket. Molnen, Åskan. Konto Ada. Spelas på Köket",
    ),
  );
  expect(open).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Mindre spelare")).toBeTruthy();
  // It leads nowhere from there.
  expect(screen.queryByRole("button", { name: /^Regn på taket/ })).toBeNull();
  expect(screen.getByLabelText(/^Regn på taket\. Molnen/)).toBeTruthy();
  // Nothing else shows the whole title.
  expect(screen.getByText("Regn på taket").props.numberOfLines).toBeUndefined();
});

it.each([
  [
    "the playlist",
    {
      uri: "spotify:playlist:fredag",
      external_urls: { spotify: "https://open.spotify.com/playlist/fredag" },
    },
    "https://open.spotify.com/playlist/fredag",
  ],
  ["only Spotify without one", null, "https://open.spotify.com/"],
])("opens %s from the large player", async (_, context, link) => {
  const open = jest.spyOn(Linking, "openURL").mockResolvedValue();
  answers.player = { body: { ...playing, context } };
  await writeSpotify(JSON.stringify({ ...connected, playerSize: "large" }));
  await renderApp();
  await fireEvent.press(screen.getByLabelText("Öppna Spotify"));
  expect(open).toHaveBeenLastCalledWith(link);
});

it("does not let iOS keep the answer or the artwork", async () => {
  const fetch = jest.mocked(globalThis.fetch);
  await renderApp();
  const [url, init] = fetch.mock.calls.find(([url]) =>
    String(url).includes("me/player"),
  )!;
  expect(String(url)).toContain("additional_types=track,episode");
  expect(init?.headers).toMatchObject({ "Cache-Control": "no-store" });
  const tree = JSON.stringify(screen.toJSON());
  expect(tree).toContain("https://i.scdn.co/image/300");
  expect(tree).toContain('"cachePolicy":"none"');
  expect(tree).toContain('"contentFit":"contain"');
});

it("keeps the chosen size after a restart and asks nothing when hidden", async () => {
  await renderApp();
  await press("Dölj");
  expect(showsTrack()).toBe(false);
  const before = requests.length;
  await wait(10 * IDLE_INTERVAL);
  await changeAppState("background");
  await changeAppState("active");
  expect(requests).toHaveLength(before);

  await screen.unmount();
  await renderApp();
  expect(screen.getByText("Visa spelaren")).toBeTruthy();
  expect(requests).toHaveLength(before);
  await press("Visa spelaren");
  expect(showsTrack()).toBe(true);
});

it("uses the chosen size even if it cannot be saved", async () => {
  await renderApp();
  jest
    .spyOn(jest.requireMock("@/settings/device-storage"), "writeSpotify")
    .mockRejectedValue(new Error("keychain"));
  await press("Dölj");
  expect(screen.getByText("Visa spelaren")).toBeTruthy();

  // Saving something else does not bring back the old size.
  jest.restoreAllMocks();
  fakeSpotify();
  answers.token = { body: { access_token: "at", refresh_token: "nyare" } };
  await act(async () => router.push("/settings/spotify"));
  await press("Kontrollera");
  await act(async () => router.dismissTo("/"));
  expect(screen.getByText("Visa spelaren")).toBeTruthy();
});

it("keeps a new refresh token that could not be saved", async () => {
  const write = jest
    .spyOn(jest.requireMock("@/settings/device-storage"), "writeSpotify")
    .mockRejectedValue(new Error("keychain"));
  await renderApp();
  expect(showsTrack()).toBe(true);
  const renewWith = async (refreshToken: string) => {
    answers.token = {
      body: { access_token: "hemlig-at", refresh_token: refreshToken },
    };
    jest.setSystemTime(Date.now() + 60 * 60_000);
    await wait(PLAYING_INTERVAL);
  };
  await renewWith("nyare");
  write.mockRestore();
  await renewWith("nyast");
  expect(
    requests.flatMap(({ body }) => body.get("refresh_token") ?? []),
  ).toEqual(["gammal", "ny", "nyare"]);
  const saved = JSON.parse((await readSpotify())!);
  expect(saved.accounts[0].refreshToken).toBe("nyast");
});

it.each([
  ["the first", 0],
  ["one after a failed save", 1],
])(
  "keeps a new refresh token when the size is saved meanwhile: %s",
  async (_, failedSaves) => {
    const storage = jest.requireMock("@/settings/device-storage");
    const write = storage.writeSpotify;
    const spy = jest.spyOn(storage, "writeSpotify");
    if (failedSaves) {
      spy.mockRejectedValueOnce(new Error("keychain"));
      await renderApp();
      answers.token = {
        body: { access_token: "hemlig-at", refresh_token: "nyare" },
      };
      jest.setSystemTime(Date.now() + 60 * 60_000);
    }
    let finishWriting = () => {};
    spy.mockImplementationOnce(async (value) => {
      await new Promise<void>((resolve) => {
        finishWriting = resolve;
      });
      await write(value);
    });
    const release = holdBack("/token");
    await (failedSaves ? wait(PLAYING_INTERVAL) : renderApp());
    await press("Dölj");
    await release();
    await act(async () => finishWriting());
    await flush();
    expect(JSON.parse((await readSpotify())!)).toMatchObject({
      playerSize: "hidden",
      accounts: [{ refreshToken: failedSaves ? "nyare" : "ny" }],
    });
  },
);

it("follows the music with one access token", async () => {
  await renderApp();
  answers.player = { body: { ...playing, is_playing: false } };
  await wait(PLAYING_INTERVAL);
  expect(screen.getByText("Ada · Pausad på Köket")).toBeTruthy();
  answers.player = { status: 204, body: "" };
  await wait(PLAYING_INTERVAL);
  expect(showsTrack()).toBe(true);
  await wait(IDLE_INTERVAL - PLAYING_INTERVAL);
  expect(showsTrack()).toBe(false);
  expect(screen.getByText("Inget spelas på kontot Ada.")).toBeTruthy();
  expect(asked("/player")).toBe(3);
  expect(asked("/token")).toBe(1);
});

it("asks soon after the track ends", async () => {
  answers.player = { body: { ...playing, progress_ms: 197_000 } };
  await renderApp();
  await wait(4999);
  expect(asked("/player")).toBe(1);
  await wait(1);
  expect(asked("/player")).toBe(2);
});

it("replaces an access token before it ends", async () => {
  answers.player = { status: 204, body: "" };
  await renderApp();
  await wait(IDLE_INTERVAL);
  expect(asked("/token")).toBe(1);
  jest.setSystemTime(Date.now() + 60 * 60_000);
  await wait(IDLE_INTERVAL);
  expect(asked("/token")).toBe(2);
});

it("tries a new access token once when Spotify refuses the old one", async () => {
  await renderApp();
  answers.player = { status: 401, body: {} };
  await wait(PLAYING_INTERVAL);
  expect([asked("/token"), asked("/player")]).toEqual([2, 3]);
  expect(screen.getByText("Inloggningen för Ada har gått ut.")).toBeTruthy();
  await wait(10 * IDLE_INTERVAL);
  expect(asked("/player")).toBe(3);
});

it("asks nothing and forgets the music in the background", async () => {
  await renderApp();
  await changeAppState("background");
  expect(showsTrack()).toBe(false);
  await wait(10 * IDLE_INTERVAL);
  expect(asked("/player")).toBe(1);
  await changeAppState("active");
  expect(asked("/player")).toBe(2);
  expect(showsTrack()).toBe(true);
  // The Control Centre makes the app inactive for a moment, not hidden.
  await changeAppState("inactive");
  await changeAppState("active");
  expect(asked("/player")).toBe(2);
});

it("asks nothing while another page is open", async () => {
  await renderApp();
  await act(async () => router.push("/settings/spotify"));
  await wait(10 * IDLE_INTERVAL);
  expect(asked("/player")).toBe(1);
  await act(async () => router.dismissTo("/"));
  await flush();
  expect(asked("/player")).toBe(2);
  expect(showsTrack()).toBe(true);
});

it("drops an answer that arrives in the background", async () => {
  const release = holdBack("/player");
  await renderApp();
  await changeAppState("background");
  await release();
  expect(showsTrack()).toBe(false);
  await wait(10 * IDLE_INTERVAL);
  expect(asked("/player")).toBe(1);
});

it("asks nothing when it starts in the background", async () => {
  const { currentState } = AppState;
  AppState.currentState = "background";
  await renderApp();
  AppState.currentState = currentState;
  expect(requests).toHaveLength(0);
  await changeAppState("active");
  expect(showsTrack()).toBe(true);
});

it("waits as long as Spotify says, even if the player is shown again", async () => {
  answers.player = {
    status: 429,
    body: {},
    headers: { "Retry-After": "300" },
  };
  await renderApp();
  expect(screen.getByText(/Försöker igen kl\. 17:05/)).toBeTruthy();
  answers.player = { body: playing };
  await press("Dölj");
  await press("Visa spelaren");
  await changeAppState("background");
  await changeAppState("active");
  await wait(299_000);
  expect(asked("/player")).toBe(1);
  expect(screen.queryByText("Försök igen")).toBeNull();
  await wait(1000);
  expect(asked("/player")).toBe(2);
  expect(showsTrack()).toBe(true);
});

it("asks nothing else either while it has to wait", async () => {
  answers.token = { status: 429, body: {}, headers: { "Retry-After": "300" } };
  await renderApp();
  await press("Dölj");
  await press("Visa spelaren");
  await act(async () => router.push("/settings/spotify"));
  await press("Kontrollera");
  expect(screen.getByText(/busy/)).toBeTruthy();
  await press("Koppla");
  expect(screen.getByText(/busy/)).toBeTruthy();
  expect(requests).toHaveLength(1);
});

it("waits longer each time when Spotify gives no useful time", async () => {
  answers.player = { status: 429, body: {}, headers: { "Retry-After": "0" } };
  await renderApp();
  await wait(PLAYING_INTERVAL - 1);
  expect(asked("/player")).toBe(1);
  await wait(1);
  await wait(PLAYING_INTERVAL);
  expect(asked("/player")).toBe(2);
  await wait(PLAYING_INTERVAL);
  expect(asked("/player")).toBe(3);
});

it("waits an hour when the quota is used up and no time is given", async () => {
  answers.player = {
    status: 429,
    body: { error: { reason: "QUOTA_EXCEEDED" } },
  };
  await renderApp();
  expect(screen.getByText(/Försöker igen kl\. 18:00/)).toBeTruthy();
});

it("tells when the login has ended and leads to a new one", async () => {
  answers.token = { status: 400, body: { error: "invalid_grant" } };
  await renderApp();
  expect(screen.getByText("Inloggningen för Ada har gått ut.")).toBeTruthy();
  await wait(10 * IDLE_INTERVAL);
  expect(requests).toHaveLength(1);
  await press("Logga in igen");
  expect(screen).toHavePathname("/settings/spotify");
});

it("shows a lost network after a second try and recovers", async () => {
  await renderApp();
  const fetch = jest
    .spyOn(globalThis, "fetch")
    .mockRejectedValue(new Error("offline"));
  await wait(PLAYING_INTERVAL);
  expect(showsTrack()).toBe(true);
  await wait(PLAYING_INTERVAL);
  expect(showsTrack()).toBe(false);
  expect(screen.getByText(/gick inte att nå/)).toBeTruthy();
  // The time between tries grows.
  const before = fetch.mock.calls.length;
  await wait(PLAYING_INTERVAL);
  expect(fetch.mock.calls).toHaveLength(before);

  fetch.mockImplementation(respond);
  await press("Försök igen");
  expect(showsTrack()).toBe(true);
});

it.each([
  [403, "Spotify nekade kontot"],
  [500, "Spotify har problem"],
  [404, "Det gick inte att hämta"],
])("explains status %i", async (status, text) => {
  answers.player = { status, body: "" };
  await renderApp();
  expect(screen.getByText(new RegExp(text))).toBeTruthy();
  answers.player = { body: playing };
  await press("Försök igen");
  expect(showsTrack()).toBe(true);
});

it("drops an answer about an account that has been disconnected", async () => {
  const logs = (["log", "warn", "error"] as const).map((method) =>
    jest.spyOn(console, method),
  );
  await renderApp();
  await act(async () => router.push("/settings/spotify"));
  const release = holdBack("/player");
  await press("Hämta");
  await press("Koppla bort");
  await release();
  expect(screen.getByText(/interrupted/)).toBeTruthy();
  await act(async () => router.dismissTo("/"));
  expect(screen.queryByText("Dölj")).toBeNull();
  expect(JSON.parse((await readSpotify())!)).toEqual({
    appId: APP_ID,
    accounts: [],
    activeId: null,
  });
  expect(
    inspect(
      logs.map((log) => log.mock.calls),
      { depth: 9 },
    ),
  ).not.toMatch(new RegExp(`${APP_ID}|hemlig|Regn`));
});

describe("reads Spotify's answer", () => {
  it("about a podcast", () => {
    expect(
      parsePlayback(
        {
          ...playing,
          currently_playing_type: "episode",
          item: {
            type: "episode",
            name: "Avsnitt 1: Snö",
            duration_ms: 200_000,
            images: [{ url: "https://i.scdn.co/image/snow", width: 64 }],
            show: { name: "Väderpodden" },
            external_urls: { spotify: "https://open.spotify.com/episode/1" },
          },
        },
        5,
      ),
    ).toEqual({
      kind: "described",
      title: "Avsnitt 1: Snö",
      subtitle: "Väderpodden",
      artwork: "https://i.scdn.co/image/snow",
      link: "https://open.spotify.com/episode/1",
      contextLink: "https://open.spotify.com/",
      isPlaying: true,
      device: {
        id: "koket",
        name: "Köket",
        kind: "speaker",
        isActive: true,
        isControllable: true,
        volume: 40,
      },
      canToggle: true,
      canSkipNext: true,
      canSkipPrevious: true,
      context: null,
      canSeek: true,
      position: 60_000,
      readAt: 5,
      duration: 200_000,
    });
  });

  it("about a local file, which has neither artwork nor an address", () => {
    expect(
      parsePlayback({
        ...playing,
        item: {
          name: "Inspelning",
          artists: [{ name: "" }],
          album: { images: [] },
          external_urls: {},
        },
      }),
    ).toMatchObject({
      title: "Inspelning",
      subtitle: null,
      artwork: null,
      link: "https://open.spotify.com/",
      duration: null,
    });
  });

  it.each(["ad", "unknown"])("about something undescribed: %s", (type) => {
    const answer = { ...playing, item: null, currently_playing_type: type };
    expect(parsePlayback(answer)?.kind).toBe(type);
    expect(parsePlayback({ ...answer, is_playing: false })).toBeNull();
  });

  it("without trusting its addresses", () => {
    const answer = parsePlayback({
      ...playing,
      item: {
        name: "Regn",
        images: [{ url: "file:///etc", width: 300 }],
        external_urls: { spotify: "https://open.spotify.com.example/" },
      },
      context: {
        external_urls: { spotify: "https://open.spotify.com.example/" },
      },
    });
    expect(answer).toMatchObject({
      artwork: null,
      link: "https://open.spotify.com/",
      contextLink: "https://open.spotify.com/",
    });
  });
});

it("says that an ad is playing", async () => {
  answers.player = {
    body: { ...playing, item: null, currently_playing_type: "ad" },
  };
  await renderApp();
  expect(screen.getByText("Reklam")).toBeTruthy();
});
