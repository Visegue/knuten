import { fireEvent, screen } from "@testing-library/react-native";
import { Linking } from "react-native";

import { errorLog } from "@/diagnostics/report-error";
import { readSpotify, writeSpotify } from "@/settings/device-storage";
import { isLikedSongs, likedSongsOf } from "@/spotify/liked-songs";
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
  kitchen,
  liked,
  livingRoom,
  playing,
  playlist,
  press,
  requests,
} from "@/test-support/spotify";

jest.mock("@/settings/device-storage", () =>
  jest.requireActual("@/settings/device-storage.web"),
);

const LIKED = "spotify:user:ada:collection";
/** What Spotify names as the source instead. Invented. */
const SOURCE = "spotify:playlist:hemlig-kalla";
const nothing = { status: 204, body: "" };
const more = "https://api.spotify.com/mer";
const start = (changes: object = {}) =>
  writeSpotify(
    JSON.stringify({ ...connected, playerSize: "large", ...changes }),
  );
const row = (name: string) =>
  screen.getByRole("button", { name: new RegExp(`^${name}(\\.|$)`) });
const choose = async (name: string) => {
  await fireEvent.press(row(name));
  await flush();
};
const starts = () =>
  requests
    .filter(({ url }) => new URL(url).pathname.endsWith("/play"))
    .map(({ json }) => json);
const asked = (path: string) =>
  requests
    .filter(({ url }) => new URL(url).pathname.endsWith(path))
    .map(({ url }) => new URL(url).searchParams);
const playingFrom = (item: object, uri: string) => ({
  body: { ...item, context: { uri } },
});
const named = (name: string, progress_ms = 0) => ({
  ...playing,
  progress_ms,
  item: { ...playing.item, name },
});
const settle = async () => {
  for (const delay of [300, 700, 1500, 4000]) {
    // oxlint-disable-next-line no-await-in-loop
    await wait(delay);
  }
};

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

describe("the row", () => {
  const order = () =>
    screen
      .getAllByRole("button", { name: /^Spela (?!hela)/ })
      .map(({ props }) => props.accessibilityLabel);

  it("comes first, and only on the first page", async () => {
    answers.playlists = {
      body: { items: [playlist("a", "Första")], next: more, total: 20 },
    };
    await renderApp();
    expect(order()).toEqual(["Spela Gillade låtar", "Spela Första"]);
    // Twenty playlists and the liked songs.
    expect(screen.getByText("Sida 1 av 2")).toBeTruthy();
    await push("Nästa sida");
    expect(order()).toEqual(["Spela Första"]);
  });

  it("is there without any playlists, and when they cannot be fetched", async () => {
    answers.playlists = { body: { items: [], next: null, total: 0 } };
    await renderApp();
    expect(order()).toEqual(["Spela Gillade låtar"]);
    expect(screen.getByText(/Kontot har inga spellistor/)).toBeTruthy();
    answers.playlists = { status: 500, body: {} };
    await press("Uppdatera");
    expect(order()).toEqual(["Spela Gillade låtar"]);
  });

  it("starts the liked songs of the active account without looking for them", async () => {
    await start({ accounts: [...connected.accounts, bo], activeId: "bo" });
    // An older login may start them, but not list them.
    answers.tracks = { status: 403, body: {} };
    await renderApp();
    const before = asked("/playlists").length;
    await push("Spela Gillade låtar");
    expect(starts()).toEqual([{ context_uri: "spotify:user:bo:collection" }]);
    expect(commands()).toEqual(["PUT play"]);
    expect(asked("/playlists")).toHaveLength(before);
    expect(asked("/tracks")).toEqual([]);
  });

  it("opens them in Spotify", async () => {
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue();
    await renderApp();
    await push("Öppna Gillade låtar i Spotify");
    expect(openURL).toHaveBeenLastCalledWith(
      "https://open.spotify.com/collection/tracks",
    );
  });

  it("waits for a device when nothing is active", async () => {
    answers.player = nothing;
    answers.play = refuse(404, "NO_ACTIVE_DEVICE");
    answers.devices = {
      body: {
        devices: [kitchen, livingRoom].map((device) => ({
          ...device,
          is_active: false,
        })),
      },
    };
    await renderApp();
    await push("Spela Gillade låtar");
    expect(screen.getByText("Välj var Gillade låtar ska spelas.")).toBeTruthy();
    answers.play = nothing;
    await choose("Köket");
    expect(starts().at(-1)).toEqual({ context_uri: LIKED });
  });
});

describe("the source that Spotify names", () => {
  it("is learned, so that the row is marked and no error is shown", async () => {
    answers.player = playingFrom(playing, "spotify:playlist:fredag");
    await renderApp();
    await push("Spela Gillade låtar");
    expect(row("Gillade låtar")).toBeSelected();
    // Spotify still tells about the old track.
    await wait(300);
    expect(row("Gillade låtar")).toBeSelected();
    answers.player = playingFrom(nextTrack, SOURCE);
    await settle();
    await wait(10_000);
    expect(row("Gillade låtar")).toHaveAccessibleName(
      "Gillade låtar. Spelas nu",
    );
    expect(row("Fredagsmys")).not.toBeSelected();
    expect(screen.queryByText(/gick inte att starta/)).toBeNull();
    expect(errorLog.getEntries()).toEqual([]);
  });

  it("gives no error when the liked songs already played", async () => {
    answers.player = playingFrom(playing, SOURCE);
    await renderApp();
    expect(row("Gillade låtar")).not.toBeSelected();
    await push("Spela Gillade låtar");
    answers.player = playingFrom({ ...playing, progress_ms: 200 }, SOURCE);
    await settle();
    expect(row("Gillade låtar")).toBeSelected();
    // Once more, before the track has got further.
    await push("Spela Gillade låtar");
    await settle();
    expect(screen.queryByText(/gick inte att starta/)).toBeNull();
    expect(row("Gillade låtar")).toBeSelected();
  });

  it.each([
    ["the row twice", ["Spela Gillade låtar", "Spela Gillade låtar"]],
    [
      "a track and then the whole list",
      ["Gillade låtar", /^Regn på taket\./, "Spela hela listan"],
    ],
  ])("gives no error after quick presses on %s", async (_, labels) => {
    const early = { ...playing, is_playing: false, progress_ms: 0 };
    answers.player = playingFrom(early, SOURCE);
    answers.tracks = {
      body: { items: [liked("regn", "Regn på taket")], total: 1 },
    };
    await renderApp();
    for (const name of labels) {
      // oxlint-disable-next-line no-await-in-loop
      await fireEvent.press(screen.getByRole("button", { name }));
      // oxlint-disable-next-line no-await-in-loop
      await flush();
    }
    answers.player = playingFrom({ ...playing, progress_ms: 200 }, SOURCE);
    await settle();
    expect(screen.queryByText(/gick inte att starta/)).toBeNull();
    if (labels.length === 3) await press("Tillbaka");
    expect(row("Gillade låtar")).toBeSelected();
  });

  it("is not learned when the track before just ended", async () => {
    // Started outside Knuten, with a second left.
    const ending = { ...playing, progress_ms: 199_000 };
    answers.player = playingFrom(ending, "spotify:playlist:fredag");
    await renderApp();
    await push("Spela Gillade låtar");
    await wait(300);
    answers.player = playingFrom(nextTrack, "spotify:playlist:fredag");
    await wait(700);
    // The speaker is slow.
    answers.player = playingFrom(named("Vind i håret"), SOURCE);
    await wait(1500);
    expect(row("Gillade låtar")).toBeSelected();
    expect(row("Fredagsmys")).not.toBeSelected();
    expect(screen.getByText("Vind i håret")).toBeTruthy();
  });

  it("is not replaced by an outdated answer once it is known", async () => {
    answers.player = playingFrom(playing, "spotify:playlist:regn");
    await renderApp();
    await push("Spela Gillade låtar");
    answers.player = playingFrom(nextTrack, SOURCE);
    await settle();
    await push("Spela Gillade låtar");
    // Somebody chose this on a phone just before.
    const other = named("Snö i april", 30_000);
    answers.player = playingFrom(other, "spotify:playlist:fredag");
    await wait(300);
    answers.player = playingFrom(named("Vind i håret"), SOURCE);
    await wait(700);
    expect(row("Gillade låtar")).toBeSelected();
    answers.player = playingFrom(other, "spotify:playlist:fredag");
    await wait(10_000);
    expect(row("Fredagsmys")).toBeSelected();
    expect(row("Gillade låtar")).not.toBeSelected();
  });

  it("is not what somebody just chose on a phone", async () => {
    answers.player = playingFrom(playing, "spotify:playlist:regn");
    await renderApp();
    await push("Spela Gillade låtar");
    // Still the one from the phone, which has played for a while.
    const other = named("Snö i april", 30_000);
    answers.player = playingFrom(other, "spotify:playlist:fredag");
    await wait(300);
    answers.player = playingFrom(named("Vind i håret"), SOURCE);
    await wait(700);
    await wait(10_000);
    expect(row("Gillade låtar")).toBeSelected();
    expect(row("Fredagsmys")).not.toBeSelected();
  });

  it("is learned when the music had stopped", async () => {
    answers.player = playingFrom({ ...playing, progress_ms: 199_000 }, SOURCE);
    await renderApp();
    answers.player = nothing;
    await wait(10_000);
    await wait(60_000);
    await push("Spela Gillade låtar");
    answers.player = playingFrom(nextTrack, SOURCE);
    await settle();
    expect(row("Gillade låtar")).toBeSelected();
  });

  it("is learned although somebody goes to another place in the track", async () => {
    answers.player = playingFrom(playing, "spotify:playlist:regn");
    await renderApp();
    await push("Spela Gillade låtar");
    await fireEvent(
      screen.getByLabelText("Tid i låten"),
      "accessibilityAction",
      { nativeEvent: { actionName: "increment" } },
    );
    await flush();
    answers.player = playingFrom({ ...nextTrack, progress_ms: 10_000 }, SOURCE);
    await settle();
    expect(row("Gillade låtar")).toBeSelected();
  });

  it("gives no error after a playlist in between that starts the same track", async () => {
    answers.player = playingFrom({ ...playing, progress_ms: 0 }, SOURCE);
    await renderApp();
    await push("Spela Gillade låtar");
    await push("Spela Fredagsmys");
    await push("Spela Gillade låtar");
    answers.player = playingFrom({ ...playing, progress_ms: 200 }, SOURCE);
    await settle();
    expect(screen.queryByText(/gick inte att starta/)).toBeNull();
  });

  it("gives no error when they were paused at the very start", async () => {
    const paused = { ...playing, is_playing: false, progress_ms: 0 };
    answers.player = playingFrom(paused, SOURCE);
    await renderApp();
    await push("Spela Gillade låtar");
    answers.player = playingFrom({ ...playing, progress_ms: 200 }, SOURCE);
    await settle();
    expect(screen.queryByText(/gick inte att starta/)).toBeNull();
    expect(row("Gillade låtar")).toBeSelected();
  });

  it("is learned although somebody goes on to the next track", async () => {
    answers.player = playingFrom(playing, "spotify:playlist:fredag");
    await renderApp();
    await push("Spela Gillade låtar");
    await push("Nästa låt");
    answers.player = playingFrom(nextTrack, SOURCE);
    await settle();
    expect(row("Gillade låtar")).toBeSelected();
  });

  it("is not a playlist that starts late", async () => {
    answers.player = playingFrom(playing, "spotify:playlist:regn");
    await renderApp();
    await push("Spela Fredagsmys");
    await settle();
    expect(screen.getByText(/^Fredagsmys gick inte att starta/)).toBeTruthy();
    await push("Spela Gillade låtar");
    answers.player = playingFrom(nextTrack, "spotify:playlist:fredag");
    await wait(300);
    answers.player = playingFrom(named("Vind i håret"), SOURCE);
    await wait(700);
    expect(row("Gillade låtar")).toBeSelected();
    expect(row("Fredagsmys")).not.toBeSelected();
  });

  it("is learned although a playlist was chosen after, which is explained", async () => {
    answers.player = playingFrom(playing, "spotify:playlist:regn");
    await renderApp();
    await push("Spela Gillade låtar");
    await push("Spela Fredagsmys");
    answers.player = playingFrom(nextTrack, SOURCE);
    await settle();
    expect(screen.getByText(/^Fredagsmys gick inte att starta/)).toBeTruthy();
    expect(row("Gillade låtar")).toBeSelected();
  });

  it("is not mistaken for a playlist that was started just before", async () => {
    answers.player = playingFrom(playing, "spotify:playlist:regn");
    await renderApp();
    await push("Spela Fredagsmys");
    await push("Nästa låt");
    await push("Spela Gillade låtar");
    answers.player = playingFrom(
      named("Snö i april"),
      "spotify:playlist:fredag",
    );
    await wait(300);
    expect(row("Fredagsmys")).not.toBeSelected();
    answers.player = playingFrom(named("Vind i håret"), SOURCE);
    await wait(700);
    await wait(1500);
    expect(row("Gillade låtar")).toBeSelected();
    // The playlist is still known as itself.
    await push("Spela Fredagsmys");
    answers.player = playingFrom(
      named("Snö i april"),
      "spotify:playlist:fredag",
    );
    await settle();
    expect(row("Fredagsmys")).toBeSelected();
    expect(screen.queryByText(/gick inte att starta/)).toBeNull();
  });

  it.each([
    ["at once", []],
    ["after a skip", ["Nästa låt"]],
  ])("is not a playlist that goes on instead, %s", async (_, between) => {
    answers.player = playingFrom(playing, "spotify:playlist:regn");
    await renderApp();
    for (const label of ["Spela Fredagsmys", ...between]) {
      // oxlint-disable-next-line no-await-in-loop
      await push(label);
    }
    await push("Spela Gillade låtar");
    answers.player = playingFrom(nextTrack, "spotify:playlist:fredag");
    await settle();
    expect(row("Fredagsmys")).toBeSelected();
    expect(row("Gillade låtar")).not.toBeSelected();
    expect(screen.getByText(/^Gillade låtar gick inte/)).toBeTruthy();
  });

  it("is not learned from music that is paused", async () => {
    answers.player = playingFrom(playing, "spotify:playlist:regn");
    await renderApp();
    await push("Spela Gillade låtar");
    const paused = { ...playing, is_playing: false };
    answers.player = playingFrom(paused, "spotify:playlist:fredag");
    await settle();
    expect(row("Fredagsmys")).toBeSelected();
    expect(row("Gillade låtar")).not.toBeSelected();
  });

  it("is not learned when the same track goes on from a playlist", async () => {
    answers.player = playingFrom(playing, "spotify:playlist:fredag");
    answers.tracks = {
      body: { items: [liked("regn", "Regn på taket")], total: 1 },
    };
    await renderApp();
    await choose("Gillade låtar");
    await choose("Regn på taket");
    await settle();
    expect(screen.getByText(/^Regn på taket gick inte/)).toBeTruthy();
    await press("Tillbaka");
    expect(row("Fredagsmys")).toBeSelected();
    expect(row("Gillade låtar")).not.toBeSelected();
  });

  it("can turn out to be a playlist in the list", async () => {
    answers.player = playingFrom(playing, "spotify:playlist:regn");
    await renderApp();
    await push("Spela Gillade låtar");
    answers.player = playingFrom(nextTrack, "spotify:playlist:fredag");
    await settle();
    await push("Spela Fredagsmys");
    answers.player = playingFrom(
      named("Snö i april"),
      "spotify:playlist:fredag",
    );
    await settle();
    expect(row("Fredagsmys")).toBeSelected();
    expect(row("Gillade låtar")).not.toBeSelected();
    expect(screen.queryByText(/gick inte att starta/)).toBeNull();
  });

  it("does not hide that nothing came of it", async () => {
    answers.player = playingFrom(playing, "spotify:playlist:fredag");
    await renderApp();
    await push("Spela Gillade låtar");
    await settle();
    expect(
      screen.getByText(
        "Gillade låtar gick inte att starta. Prova en spellista eller en annan enhet.",
      ),
    ).toBeTruthy();
    expect(row("Fredagsmys")).toBeSelected();
  });
});

it("has an address that is safe for any account ID", () => {
  const { uri } = likedSongsOf("å:b c");
  expect(uri).toBe("spotify:user:%C3%A5%3Ab%20c:collection");
  expect(isLikedSongs(uri)).toBe(true);
  expect(isLikedSongs("spotify:playlist:collection")).toBe(false);
});

it("explains when Spotify refuses the address, and goes on", async () => {
  answers.player = playingFrom(playing, "spotify:playlist:fredag");
  answers.play = refuse(403, "UNKNOWN");
  await renderApp();
  await push("Spela Gillade låtar");
  expect(screen.getByText(/^Gillade låtar gick inte att starta/)).toBeTruthy();
  expect(row("Fredagsmys")).toBeSelected();
  answers.play = nothing;
  await push("Spela Regnigt");
  expect(starts().at(-1)).toEqual({ context_uri: "spotify:playlist:regn" });
  // The address holds the account's ID.
  expect(errorLog.getEntries()).not.toEqual([]);
  expect(JSON.stringify(errorLog.getEntries())).not.toMatch(
    /spotify:user|collection|"ada"|Gillade/,
  );
});

describe("the open list", () => {
  it("shows the tracks a page at a time and starts one", async () => {
    answers.player = playingFrom(playing, "spotify:playlist:fredag");
    answers.tracks = {
      body: { items: [liked("vind", "Vind i håret")], next: more, total: 21 },
    };
    await renderApp();
    await choose("Gillade låtar");
    expect(screen.getByRole("header", { name: "Gillade låtar" })).toBeTruthy();
    answers.tracks = {
      body: {
        items: [
          liked("sol", "Sol i maj"),
          liked("dimma", "Dimman lättar", { is_playable: false }),
        ],
        next: null,
        total: 22,
      },
    };
    await push("Nästa sida");
    expect(asked("/tracks").map(String)).toEqual([
      "limit=20&offset=0&market=from_token",
      "limit=20&offset=20&market=from_token",
    ]);
    expect(row("Dimman lättar")).toBeDisabled();
    await choose("Sol i maj");
    expect(starts()).toEqual([
      { context_uri: LIKED, offset: { position: 20 } },
    ]);
    // Nothing else is sent, so the shuffling stays as it is.
    expect(commands()).toEqual(["PUT play"]);
    answers.player = playingFrom(nextTrack, SOURCE);
    await settle();
    expect(row("Sol i maj")).toBeSelected();
    expect(screen.queryByText(/gick inte att starta/)).toBeNull();
    await press("Tillbaka");
    expect(row("Gillade låtar")).toBeSelected();
  });

  it("learns the source from a track when the liked songs already played", async () => {
    answers.player = playingFrom(playing, SOURCE);
    await renderApp();
    await choose("Gillade låtar");
    await choose("Sol i maj");
    answers.player = playingFrom(nextTrack, SOURCE);
    await settle();
    expect(screen.queryByText(/gick inte att starta/)).toBeNull();
    await press("Tillbaka");
    expect(row("Gillade låtar")).toBeSelected();
  });

  it("explains when there are none", async () => {
    answers.tracks = { body: { items: [], next: null, total: 0 } };
    await renderApp();
    await choose("Gillade låtar");
    expect(screen.getByText(/Kontot har inga gillade låtar/)).toBeTruthy();
  });

  it("offers a new login when the old one does not allow it", async () => {
    answers.tracks = { status: 403, body: {} };
    await renderApp();
    await choose("Gillade låtar");
    expect(screen.getByText(/Knuten behöver din tillåtelse/)).toBeTruthy();
    expect(button("Spela hela listan")).toBeEnabled();
    await press("Logga in igen");
    // The page of the account, where the login is.
    expect(screen.getByText(/Kontot är kopplat/)).toBeTruthy();
  });

  it("saves and logs nothing about the tracks", async () => {
    await renderApp();
    await choose("Gillade låtar");
    answers.tracks = { status: 500, body: {} };
    await press("Uppdatera");
    expect(errorLog.getEntries()).toHaveLength(1);
    const kept = `${await readSpotify()}${JSON.stringify(errorLog.getEntries())}`;
    expect(kept).not.toMatch(/Vind i håret|collection|spotify:user/);
  });
});
