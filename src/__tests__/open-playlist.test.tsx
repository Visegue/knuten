import { fireEvent, screen } from "@testing-library/react-native";
import { Linking } from "react-native";

import { errorLog } from "@/diagnostics/report-error";
import { readSpotify, writeSpotify } from "@/settings/device-storage";
import { PLAYING_INTERVAL } from "@/spotify/follow-playback";
import { LOCK_TIME } from "@/spotify/access-code";
import { parseTracks } from "@/spotify/playlists";
import { fakeAppState } from "@/test-support/app-state";
import {
  button,
  commands,
  nextTrack,
  push,
  refuse,
  renderApp,
  wait,
} from "@/test-support/player-app";
import {
  answers,
  bo,
  connected,
  fakeSpotify,
  flush,
  holdBack,
  kitchen,
  livingRoom,
  playing,
  playlist,
  press,
  requests,
  track,
} from "@/test-support/spotify";

jest.mock("@/settings/device-storage", () =>
  jest.requireActual("@/settings/device-storage.web"),
);

const nothing = { status: 204, body: "" };
const more = "https://api.spotify.com/mer";
const start = (changes: object = {}) =>
  writeSpotify(
    JSON.stringify({ ...connected, playerSize: "large", ...changes }),
  );
/** The row of a playlist, a track or a device, whatever is said about it. */
const row = (name: string) =>
  screen.getByRole("button", { name: new RegExp(`^${name}\\.`) });
const choose = async (name: string) => {
  await fireEvent.press(row(name));
  await flush();
};
/** What Spotify has been asked to start. */
const starts = () =>
  requests
    .filter(({ url }) => new URL(url).pathname.endsWith("/play"))
    .map(({ json }) => json);
/** The parts of playlists that have been fetched. */
const parts = () =>
  requests
    .filter(({ url }) => url.includes("/items"))
    .map(({ url }) => {
      const { pathname, searchParams } = new URL(url);
      const [, id] = /playlists\/(.+)\/items$/.exec(pathname) ?? [];
      return [id, searchParams.get("limit"), searchParams.get("offset")];
    });
const playingFrom = (item: object, uri = "spotify:playlist:fredag") => ({
  body: { ...item, context: { uri } },
});

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(2026, 0, 8, 17, 0) });
  await start();
  errorLog.clear();
  fakeSpotify();
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("an open playlist", () => {
  it("shows its tracks in place of the playlists, and starts nothing", async () => {
    await renderApp();
    await choose("Fredagsmys");
    expect(screen.getByRole("header", { name: "Fredagsmys" })).toBeTruthy();
    expect(row("Sol i maj")).toHaveAccessibleName(
      "Sol i maj. Molnen, Åskan. 3 minuter 5 sekunder",
    );
    expect(screen.getAllByText("3:05")).toHaveLength(2);
    expect(screen.queryByText("Regnigt")).toBeNull();
    expect(parts()).toEqual([["fredag", "20", "0"]]);
    const { url } = requests.find((request) => request.url.includes("/items"))!;
    const { searchParams } = new URL(url);
    // Without them, Spotify says nothing about podcasts and what can be played.
    expect(searchParams.get("additional_types")).toBe("track,episode");
    expect(searchParams.get("market")).toBe("from_token");
    expect(commands()).toEqual([]);
  });

  it("starts from its own button without being opened", async () => {
    await renderApp();
    await push("Spela Regnigt");
    expect(starts()).toEqual([{ context_uri: "spotify:playlist:regn" }]);
    expect(parts()).toEqual([]);
  });

  it("can be played from the start and opened in Spotify", async () => {
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue();
    await renderApp();
    await choose("Regnigt");
    await press("Spela hela listan");
    expect(starts()).toEqual([{ context_uri: "spotify:playlist:regn" }]);
    for (const label of ["Öppna i Spotify", "Se allt i Spotify"]) {
      openURL.mockClear();
      // oxlint-disable-next-line no-await-in-loop
      await press(label);
      expect(openURL).toHaveBeenCalledWith(
        "https://open.spotify.com/playlist/regn",
      );
    }
  });

  it("leads back to the same page of the playlists", async () => {
    const page = (name: string, next: string | null) => ({
      body: { items: [playlist(name, name)], next, total: 21 },
    });
    answers.playlists = page("Första", more);
    await renderApp();
    answers.playlists = page("Andra", null);
    await push("Nästa sida");
    await choose("Andra");
    await press("Tillbaka");
    expect(screen.getByText("Sida 2 av 2")).toBeTruthy();
    expect(row("Andra")).toBeEnabled();
    expect(screen.queryByText("Sol i maj")).toBeNull();
  });

  it("marks the track that plays with words", async () => {
    answers.player = playingFrom(playing);
    await renderApp();
    await choose("Fredagsmys");
    expect(row("Regn på taket")).toHaveAccessibleName(/Spelas nu$/);
    expect(row("Regn på taket")).toBeSelected();
    expect(screen.getByText(/Spelas nu/)).toBeTruthy();
    expect(row("Sol i maj")).not.toBeSelected();
    answers.player = playingFrom({ ...playing, is_playing: false });
    await push("Pausa");
    await wait(300);
    expect(row("Regn på taket")).toHaveAccessibleName(/Pausad$/);
  });

  it("shows 20 tracks at a time and starts one on a later page", async () => {
    const page = (name: string, next: string | null) => ({
      body: { items: [track("a", "Paus"), track("b", name)], next, total: 41 },
    });
    answers.items = page("Första", more);
    await renderApp();
    await choose("Fredagsmys");
    expect(screen.getByText("Sida 1 av 3")).toBeTruthy();
    expect(button("Föregående sida")).toBeDisabled();
    answers.items = page("Andra", more);
    await push("Nästa sida");
    expect(screen.queryByText("Första")).toBeNull();
    expect(parts()).toEqual([
      ["fredag", "20", "0"],
      ["fredag", "20", "20"],
    ]);
    await choose("Andra");
    expect(starts()).toEqual([
      { context_uri: "spotify:playlist:fredag", offset: { position: 21 } },
    ]);
    // Shuffling is left as it is.
    expect(commands()).toEqual(["PUT play"]);
  });

  it("counts what Spotify leaves out when it starts a track", async () => {
    answers.items = {
      body: {
        items: [{ item: null }, track("sol", "Sol i maj")],
        next: null,
        total: 2,
      },
    };
    await renderApp();
    await choose("Fredagsmys");
    await choose("Sol i maj");
    expect(starts()).toEqual([
      { context_uri: "spotify:playlist:fredag", offset: { position: 1 } },
    ]);
  });

  it.each([
    ["is not playable", { is_playable: false }],
    ["is restricted", { restrictions: { reason: "market" } }],
  ])("does not start a track that %s", async (_, changes) => {
    answers.items = {
      body: { items: [track("sol", "Sol i maj", changes)], total: 1 },
    };
    await renderApp();
    await choose("Fredagsmys");
    expect(row("Sol i maj")).toHaveAccessibleName(/Går inte att spela$/);
    expect(row("Sol i maj")).toBeDisabled();
    expect(screen.getByText(/Går inte att spela/)).toBeTruthy();
    expect(screen.getByText("Sol i maj")).toHaveStyle({ opacity: 0.6 });
  });

  it("explains that it is empty", async () => {
    answers.items = { body: { items: [], next: null, total: 0 } };
    await renderApp();
    await choose("Fredagsmys");
    expect(screen.getByText(/^Spellistan är tom/)).toBeTruthy();
    expect(screen.queryByLabelText("Nästa sida")).toBeNull();
  });

  it("is not called empty when Spotify leaves the tracks out", async () => {
    answers.items = { body: { items: [{ item: null }], total: 1 } };
    await renderApp();
    await choose("Fredagsmys");
    expect(screen.queryByText(/är tom/)).toBeNull();
    expect(screen.getByText(/beskriver inte låtarna/)).toBeTruthy();
  });

  it("tells gaps on the last page from the end of the list", async () => {
    answers.items = {
      body: { items: [track("sol", "Sol i maj")], next: more, total: 21 },
    };
    await renderApp();
    await choose("Fredagsmys");
    answers.items = { body: { items: [{ item: null }], total: 21 } };
    await push("Nästa sida");
    expect(screen.getByText(/beskriver inte låtarna/)).toBeTruthy();
    answers.items = { body: { items: [], total: 20 } };
    await press("Uppdatera");
    expect(screen.getByText("Det finns inga fler låtar.")).toBeTruthy();
  });

  it("cannot be started before Knuten knows what plays", async () => {
    await renderApp();
    await choose("Fredagsmys");
    answers.player = { status: 502, body: {} };
    // One failure is not shown.
    await wait(PLAYING_INTERVAL);
    await wait(PLAYING_INTERVAL);
    expect(screen.getByText("Spotify har problem just nu.")).toBeTruthy();
    expect(row("Sol i maj")).toBeDisabled();
    expect(button("Spela hela listan")).toBeDisabled();
    await press("Tillbaka");
    expect(button("Spela Regnigt")).toBeDisabled();
  });

  it("tells local files apart, although they share a link", async () => {
    const file = (name: string) =>
      track("", name, { artists: [], external_urls: {} });
    answers.items = {
      body: { items: [file("Egen ett"), file("Egen två")], total: 2 },
    };
    answers.player = playingFrom({ ...playing, item: file("Egen två").item });
    await renderApp();
    await choose("Fredagsmys");
    expect(row("Egen ett")).not.toBeSelected();
    expect(row("Egen två")).toBeSelected();
  });

  it("marks a track that Spotify plays another copy of", async () => {
    const external_urls = { spotify: "https://open.spotify.com/track/kopia" };
    answers.player = playingFrom({
      ...playing,
      item: { ...playing.item, external_urls },
    });
    await renderApp();
    await choose("Fredagsmys");
    expect(row("Regn på taket")).toBeSelected();
  });

  it.each([403, 404])(
    "can still be played when it cannot be read: %i",
    async (status) => {
      answers.items = { status, body: { error: { status } } };
      await renderApp();
      await choose("Fredagsmys");
      expect(
        screen.getByText(
          "Spotify låter inte Knuten visa låtarna i den här listan.",
        ),
      ).toBeTruthy();
      expect(button("Öppna i Spotify")).toBeEnabled();
      await press("Spela hela listan");
      expect(starts()).toEqual([{ context_uri: "spotify:playlist:fredag" }]);
    },
  );

  it("tells when it cannot be fetched, and can be fetched again", async () => {
    await renderApp();
    answers.items = { status: 502, body: {} };
    await choose("Fredagsmys");
    expect(screen.getByText("Spotify har problem just nu.")).toBeTruthy();
    answers.items = { body: { items: [track("sol", "Sol i maj")], total: 1 } };
    await press("Uppdatera");
    expect(row("Sol i maj")).toBeEnabled();
  });

  it("is saved nowhere, and nothing about it is logged", async () => {
    answers.items = { status: 502, body: { items: [track("x", "Hemlig")] } };
    answers.play = refuse(403);
    await renderApp();
    await choose("Fredagsmys");
    answers.items = { body: { items: [track("x", "Hemlig")], total: 1 } };
    await press("Uppdatera");
    await choose("Hemlig");
    expect(await readSpotify()).not.toMatch(/Hemlig|Fredagsmys|spotify:/);
    const entries = errorLog.getEntries();
    expect(entries.map(({ step }) => step)).toEqual(
      expect.arrayContaining(["fetch-tracks", "control-playback"]),
    );
    expect(JSON.stringify(entries)).not.toMatch(/Hemlig|Fredagsmys|fredag/);
  });

  it("disappears when another account is shown", async () => {
    await start({ accounts: [connected.accounts[0], bo] });
    await renderApp();
    await choose("Fredagsmys");
    await push("Visa Bo");
    expect(screen.queryByText("Sol i maj")).toBeNull();
    expect(screen.queryByText("Tillbaka")).toBeNull();
    await push("Visa Ada");
    expect(screen.queryByText("Tillbaka")).toBeNull();
    expect(row("Fredagsmys")).toBeEnabled();
  });

  it("never shows tracks that arrive after the account was changed", async () => {
    await start({ accounts: [connected.accounts[0], bo] });
    await renderApp();
    const release = holdBack("/items");
    await choose("Fredagsmys");
    await push("Visa Bo");
    await release();
    expect(screen.queryByText("Sol i maj")).toBeNull();
  });

  it("disappears when the player is locked", async () => {
    await start({ protection: { code: "4711" } });
    await renderApp();
    await push("Visa spelaren. Koden behövs.");
    await fireEvent.changeText(screen.getByLabelText("Kod"), "4711");
    await press("Lås upp");
    await choose("Fredagsmys");
    expect(row("Sol i maj")).toBeTruthy();
    await wait(LOCK_TIME);
    expect(screen.queryByText("Sol i maj")).toBeNull();
    expect(screen.queryByText("Fredagsmys")).toBeNull();
  });

  it("forgets its tracks in the background and fetches them again", async () => {
    const changeAppState = fakeAppState();
    await renderApp();
    await choose("Fredagsmys");
    await changeAppState("background");
    expect(screen.queryByText("Sol i maj")).toBeNull();
    await changeAppState("active");
    expect(row("Sol i maj")).toBeEnabled();
  });
});

describe("a track", () => {
  const settle = async () => {
    for (const delay of [300, 700, 1500, 4000]) {
      // oxlint-disable-next-line no-await-in-loop
      await wait(delay);
    }
  };
  const third = {
    ...playing,
    progress_ms: 0,
    item: { ...playing.item, name: "Snö i april" },
  };
  const three = {
    body: {
      items: [
        track("regn", "Regn på taket"),
        track("sol", "Sol i maj"),
        track("sno", "Snö i april"),
      ],
      total: 3,
    },
  };

  it("shows the last one when two are chosen quickly", async () => {
    answers.player = playingFrom(playing);
    answers.items = three;
    await renderApp();
    await choose("Fredagsmys");
    await choose("Sol i maj");
    await choose("Snö i april");
    // The first of them shows on the way.
    answers.player = playingFrom(nextTrack);
    await wait(300);
    expect(row("Snö i april")).toBeSelected();
    answers.player = playingFrom(third);
    await wait(700);
    expect(row("Snö i april")).toBeSelected();
    expect(row("Sol i maj")).not.toBeSelected();
  });

  it.each([
    ["the same one", ["Sol i maj", "Sol i maj"]],
    ["another one", ["Snö i april", "Sol i maj"]],
  ])("is explained after a press on %s too", async (_, pressed) => {
    answers.player = playingFrom(playing);
    answers.items = three;
    await renderApp();
    await choose("Fredagsmys");
    for (const name of pressed) {
      // oxlint-disable-next-line no-await-in-loop
      await choose(name);
    }
    await wait(300);
    await wait(700);
    await wait(1500);
    // Slow speakers get some more time.
    expect(row("Sol i maj")).toBeSelected();
    await wait(4000);
    expect(screen.getByText(/^Sol i maj gick inte att starta/)).toBeTruthy();
    expect(row("Regn på taket")).toBeSelected();
  });

  it("is explained when the first of three goes on", async () => {
    answers.player = playingFrom(playing);
    answers.items = three;
    await renderApp();
    await choose("Fredagsmys");
    const release = holdBack("/playlists");
    await choose("Sol i maj");
    await choose("Regn på taket");
    await choose("Snö i april");
    await release();
    await release();
    answers.player = playingFrom(nextTrack);
    await settle();
    expect(screen.getByText(/^Snö i april gick inte att starta/)).toBeTruthy();
  });

  it("is explained when the one chosen before it goes on", async () => {
    answers.player = playingFrom(playing);
    answers.items = three;
    await renderApp();
    await choose("Fredagsmys");
    await choose("Sol i maj");
    await choose("Snö i april");
    answers.player = playingFrom(nextTrack);
    await settle();
    expect(screen.getByText(/^Snö i april gick inte att starta/)).toBeTruthy();
    expect(row("Sol i maj")).toBeSelected();
  });

  it("gives way to the whole list when that is chosen right after", async () => {
    answers.player = playingFrom(playing);
    answers.items = three;
    await renderApp();
    await choose("Fredagsmys");
    await choose("Sol i maj");
    await press("Spela hela listan");
    answers.player = playingFrom(nextTrack);
    await wait(300);
    answers.player = playingFrom(third);
    await wait(700);
    expect(row("Snö i april")).toBeSelected();
  });

  it("does not borrow the artwork of the one before it", async () => {
    const artworks = () =>
      JSON.stringify(screen.toJSON()).includes("i.scdn.co/image/300");
    answers.player = playingFrom(playing);
    await renderApp();
    await choose("Fredagsmys");
    expect(artworks()).toBe(true);
    await choose("Sol i maj");
    expect(artworks()).toBe(false);
  });

  it("has something before it unless it is the first", async () => {
    const actions = { disallows: { seeking: true, skipping_prev: true } };
    answers.player = playingFrom({ ...playing, actions });
    await renderApp();
    await choose("Fredagsmys");
    await choose("Sol i maj");
    expect(button("Bakåt")).toBeEnabled();
    await choose("Regn på taket");
    expect(button("Bakåt")).toBeDisabled();
  });

  it("is shown at once, before Spotify has caught up", async () => {
    answers.player = playingFrom(playing);
    await renderApp();
    await choose("Fredagsmys");
    await choose("Sol i maj");
    expect(row("Sol i maj")).toBeSelected();
    expect(row("Regn på taket")).not.toBeSelected();
    // Spotify still tells about the old track.
    await wait(300);
    expect(row("Sol i maj")).toBeSelected();
    answers.player = playingFrom(nextTrack);
    await wait(700);
    expect(row("Sol i maj")).toBeSelected();
    await wait(5000);
    expect(screen.queryByText(/gick inte att starta/)).toBeNull();
  });

  it("is explained when Spotify accepts it but the old one goes on", async () => {
    answers.player = playingFrom(playing);
    await renderApp();
    await choose("Fredagsmys");
    await choose("Sol i maj");
    await settle();
    expect(
      screen.getByText(
        "Sol i maj gick inte att starta. Prova en annan låt eller enhet.",
      ),
    ).toBeTruthy();
    expect(row("Regn på taket")).toBeSelected();
  });

  it("can be started over right after its start", async () => {
    answers.player = playingFrom({ ...playing, progress_ms: 200 });
    await renderApp();
    await choose("Fredagsmys");
    await choose("Regn på taket");
    for (const [delay, progress_ms] of [
      [300, 300],
      [700, 1000],
      [1500, 2500],
      [4000, 6500],
    ] as const) {
      answers.player = playingFrom({ ...playing, progress_ms });
      // oxlint-disable-next-line no-await-in-loop
      await wait(delay);
    }
    expect(screen.queryByText(/gick inte att starta/)).toBeNull();
  });

  it("waits for a device, and the list is still open afterwards", async () => {
    answers.player = nothing;
    answers.play = refuse(404, "NO_ACTIVE_DEVICE");
    answers.devices = {
      body: {
        devices: [
          { ...kitchen, is_active: false },
          { ...livingRoom, is_active: false },
        ],
      },
    };
    const page = { items: [track("sol", "Sol i maj")], total: 41 };
    answers.items = { body: { ...page, next: more } };
    await renderApp();
    await choose("Fredagsmys");
    await push("Nästa sida");
    await choose("Sol i maj");
    expect(screen.getByText("Välj var Sol i maj ska spelas.")).toBeTruthy();
    answers.play = nothing;
    await choose("Köket");
    const request = requests.filter(({ url }) => url.includes("/play?")).at(-1);
    expect(request?.json).toEqual({
      context_uri: "spotify:playlist:fredag",
      offset: { position: 20 },
    });
    expect(new URL(request!.url).searchParams.get("device_id")).toBe("koket");
    expect(screen.getByText("Sida 2 av 3")).toBeTruthy();
  });

  it("does not stop the music when its playlist has been removed", async () => {
    await renderApp();
    await choose("Fredagsmys");
    answers.playlists = {
      body: { items: [playlist("regn", "Regnigt")], next: null, total: 1 },
    };
    await choose("Sol i maj");
    expect(commands()).toEqual([]);
    expect(
      screen.getByText("Fredagsmys finns inte kvar bland kontots spellistor."),
    ).toBeTruthy();
    // The list that is gone has been closed.
    expect(screen.queryByText("Tillbaka")).toBeNull();
    expect(row("Regnigt")).toBeEnabled();
    // Another one can be opened while that is explained.
    await choose("Regnigt");
    expect(screen.getByText("Tillbaka")).toBeTruthy();
  });
});

it("reads tracks without trusting what Spotify sends", () => {
  const { tracks, hasMore, total, isEmpty } = parseTracks(
    {
      items: [
        null,
        { item: { name: " " } },
        { is_local: true, item: { name: "Egen fil", artists: null } },
        {
          item: {
            name: "Avsnitt 1",
            show: { name: "Väderpodden" },
            duration_ms: "lång",
            external_urls: { spotify: "https://example.com/" },
          },
        },
        // The older name for the same thing.
        { track: track("sol", "Sol i maj").item },
      ],
      total: "många",
    },
    2,
  );
  const home = "https://open.spotify.com/";
  expect(tracks).toEqual([
    {
      position: 42,
      title: "Egen fil",
      subtitle: null,
      link: home,
      duration: null,
      isPlayable: true,
    },
    {
      position: 43,
      title: "Avsnitt 1",
      subtitle: "Väderpodden",
      link: home,
      duration: null,
      isPlayable: true,
    },
    {
      position: 44,
      title: "Sol i maj",
      subtitle: "Molnen, Åskan",
      link: "https://open.spotify.com/track/sol",
      duration: 185_000,
      isPlayable: true,
    },
  ]);
  expect([hasMore, total, isEmpty]).toEqual([false, null, false]);
});
