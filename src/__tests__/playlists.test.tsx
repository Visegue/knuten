import { fireEvent, screen } from "@testing-library/react-native";
import { Linking } from "react-native";

import { LARGE_TIME } from "@/components/player";
import { errorLog } from "@/diagnostics/report-error";
import { readSpotify, writeSpotify } from "@/settings/device-storage";
import { IDLE_INTERVAL } from "@/spotify/follow-playback";
import { parsePlaylists } from "@/spotify/playlists";
import { fakeAppState } from "@/test-support/app-state";
import {
  button,
  commands,
  nextTrack,
  paused,
  push,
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
  kitchen,
  livingRoom,
  playing,
  playlist,
  press,
  requests,
} from "@/test-support/spotify";

jest.mock("@/settings/device-storage", () =>
  jest.requireActual("@/settings/device-storage.web"),
);

const nothing = { status: 204, body: "" };
const preferredDevice = {
  id: "vardagsrummet",
  name: "Vardagsrummet",
  kind: "tv",
};
const start = (changes: object = {}) =>
  writeSpotify(
    JSON.stringify({ ...connected, playerSize: "large", ...changes }),
  );
/** The row of a playlist or a device, whatever is said about it. */
const row = (name: string) =>
  screen.getByRole("button", { name: new RegExp(`^${name}\\.`) });
/** Starts a playlist, or chooses a device. */
const choose = async (name: string) => {
  await fireEvent.press(screen.queryByLabelText(`Spela ${name}`) ?? row(name));
  await flush();
};
/** What has been started, and where. */
const starts = () =>
  requests
    .filter(({ url }) => new URL(url).pathname.endsWith("/play"))
    .map(({ url, json }) => [
      (json as { context_uri: string } | undefined)?.context_uri,
      new URL(url).searchParams.get("device_id"),
    ]);
const pages = () =>
  requests
    .filter(({ url }) => url.includes("/playlists"))
    .map(({ url }) => new URL(url).search);
const inactive = [
  { ...kitchen, is_active: false },
  { ...livingRoom, is_active: false },
];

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

describe("the list", () => {
  it("shows the playlists and opens one in Spotify", async () => {
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue();
    await renderApp();
    expect(row("Fredagsmys")).toHaveAccessibleName("Fredagsmys. Ada");
    expect(row("Regnigt")).toBeEnabled();
    // The liked songs are the twentieth.
    expect(pages()).toEqual(["?limit=19&offset=0"]);
    await push("Öppna Regnigt i Spotify");
    expect(openURL).toHaveBeenLastCalledWith(
      "https://open.spotify.com/playlist/regn",
    );
    await press("Se allt i Spotify");
    expect(openURL).toHaveBeenLastCalledWith("https://open.spotify.com/");
    expect(commands()).toEqual([]);
  });

  it("shows one page at a time and keeps none of the others", async () => {
    const page = (name: string, next: string | null) => ({
      body: { items: [playlist(name, name)], next, total: 41 },
    });
    answers.playlists = page("Första", "https://api.spotify.com/mer");
    await renderApp();
    expect(screen.getByText("Sida 1 av 3")).toBeTruthy();
    expect(button("Föregående sida")).toBeDisabled();
    answers.playlists = page("Andra", "https://api.spotify.com/mer");
    await push("Nästa sida");
    expect(screen.queryByText("Första")).toBeNull();
    expect(screen.getByText("Andra")).toBeTruthy();
    answers.playlists = page("Sista", null);
    await push("Nästa sida");
    expect(button("Nästa sida")).toBeDisabled();
    await push("Föregående sida");
    expect(pages()).toEqual([
      "?limit=19&offset=0",
      "?limit=20&offset=19",
      "?limit=20&offset=39",
      "?limit=20&offset=19",
    ]);
  });

  it("explains an empty list", async () => {
    answers.playlists = { body: { items: [], next: null, total: 0 } };
    await renderApp();
    expect(screen.getByText(/Kontot har inga spellistor/)).toBeTruthy();
    expect(screen.queryByLabelText("Nästa sida")).toBeNull();
  });

  it("tells when it cannot be fetched", async () => {
    await renderApp();
    const spy = jest.spyOn(globalThis, "fetch");
    const answer = spy.getMockImplementation()!;
    spy.mockRejectedValue(new Error("offline"));
    await press("Uppdatera");
    expect(screen.getByText(/Spotify gick inte att nå/)).toBeTruthy();
    expect(screen.queryByText("Fredagsmys")).toBeNull();
    spy.mockImplementation(answer);
    await press("Uppdatera");
    expect(screen.getByText("Fredagsmys")).toBeTruthy();
  });

  it("is saved nowhere", async () => {
    await renderApp();
    await choose("Fredagsmys");
    expect(await readSpotify()).not.toMatch(/Fredagsmys|spotify:playlist/);
    expect(JSON.stringify(errorLog.getEntries())).not.toMatch(/Fredagsmys/);
  });

  it("is read without trusting what Spotify sends", () => {
    const { playlists, hasMore, total } = parsePlaylists({
      items: [
        null,
        { uri: "https://example.com/", name: "Fel adress" },
        {
          uri: "spotify:playlist:1",
          images: null,
          external_urls: { spotify: "https://example.com/" },
        },
      ],
      total: "många",
    });
    expect(playlists).toEqual([
      {
        uri: "spotify:playlist:1",
        name: "Spellista utan namn",
        owner: null,
        artwork: null,
        link: "https://open.spotify.com/",
      },
    ]);
    expect([hasMore, total]).toEqual([false, null]);
  });
});

describe("a playlist", () => {
  it("starts where the account plays", async () => {
    await start({ preferredDevice });
    answers.player = { body: paused };
    await renderApp();
    await choose("Fredagsmys");
    expect(starts()).toEqual([["spotify:playlist:fredag", null]]);
    expect(row("Fredagsmys")).toHaveAccessibleName(
      "Fredagsmys. Ada. Spelas nu",
    );
    // Spotify still tells about the old track.
    await wait(300);
    expect(row("Fredagsmys")).toBeSelected();
    answers.player = {
      body: {
        ...playing,
        progress_ms: 0,
        item: { ...playing.item, name: "Sol i maj" },
        context: { uri: "spotify:playlist:fredag" },
      },
    };
    await wait(700);
    expect(screen.getByText("Sol i maj")).toBeTruthy();
    expect(row("Fredagsmys")).toBeSelected();
  });

  it("is waited for when it is chosen twice after going back", async () => {
    const context = { uri: "spotify:playlist:fredag" };
    answers.player = { body: { ...playing, context } };
    await renderApp();
    await push("Bakåt");
    await choose("Fredagsmys");
    await choose("Fredagsmys");
    // Only the first command shows yet.
    answers.player = { body: { ...playing, context, progress_ms: 300 } };
    await wait(300);
    answers.player = { body: { ...nextTrack, context } };
    await wait(700);
    expect(screen.getByText("Sol i maj")).toBeTruthy();
  });

  it("starts over when somebody goes back at once", async () => {
    await renderApp();
    await choose("Fredagsmys");
    await push("Bakåt");
    expect(commands()).toEqual(["PUT play", "PUT seek"]);
  });

  it("starts on the preferred device when nothing plays", async () => {
    await start({ preferredDevice });
    answers.player = nothing;
    answers.play = refuse(404, "NO_ACTIVE_DEVICE");
    answers.devices = { body: { devices: inactive } };
    const spy = jest.mocked(globalThis.fetch);
    const answer = spy.getMockImplementation()!;
    spy.mockImplementation((input, init) => {
      if (String(input).includes("device_id=")) answers.play = nothing;
      return answer(input, init);
    });
    await renderApp();
    await choose("Fredagsmys");
    expect(starts()).toEqual([
      ["spotify:playlist:fredag", null],
      ["spotify:playlist:fredag", "vardagsrummet"],
    ]);
  });

  it.each([
    ["without a preferred device", null],
    ["when the preferred one is gone", { ...preferredDevice, name: "Borta" }],
  ])("asks for a device %s, and then starts", async (_, preferred) => {
    await start({ preferredDevice: preferred && { ...preferred, id: "x" } });
    answers.player = nothing;
    answers.play = refuse(404, "NO_ACTIVE_DEVICE");
    answers.devices = { body: { devices: inactive } };
    await renderApp();
    await choose("Regnigt");
    expect(screen.getByText("Välj var Regnigt ska spelas.")).toBeTruthy();
    // Also after the notice has gone.
    await wait(15_000);
    answers.play = nothing;
    await choose("Köket");
    expect(starts().at(-1)).toEqual(["spotify:playlist:regn", "koket"]);
    // Back to the playlists.
    expect(row("Regnigt")).toBeTruthy();
  });

  it("asks for another device when the chosen one has gone", async () => {
    answers.player = nothing;
    answers.play = refuse(404);
    answers.devices = { body: { devices: inactive } };
    await renderApp();
    await choose("Regnigt");
    answers.devices = { body: { devices: [inactive[1]] } };
    await choose("Köket");
    expect(screen.getByText(/^Köket är inte tillgänglig/)).toBeTruthy();
    expect(screen.getByText("Välj var Regnigt ska spelas.")).toBeTruthy();
    expect(screen.queryByText("Köket")).toBeNull();
    // It can be asleep, although Spotify lists it.
    await choose("Vardagsrummet");
    expect(screen.getByText(/^Vardagsrummet är inte tillgänglig/)).toBeTruthy();
    expect(screen.getByText("Välj var Regnigt ska spelas.")).toBeTruthy();
  });

  it.each([false, true])(
    "helps with a tablet that is listed but asleep, preferred: %s",
    async (isPreferred) => {
      const tablet = { id: "tablet", name: "Surfplattan", type: "Tablet" };
      if (isPreferred) {
        const { id, name } = tablet;
        await start({ preferredDevice: { id, name, kind: "tablet" } });
      }
      answers.player = nothing;
      answers.play = refuse(404);
      answers.devices = { body: { devices: [tablet] } };
      await renderApp();
      await choose("Regnigt");
      if (!isPreferred) await choose("Surfplattan");
      expect(screen.getByText(/Öppna Spotify på den/)).toBeTruthy();
      expect(button("Öppna Spotify här")).toBeEnabled();
      expect(screen.getByText("Välj var Regnigt ska spelas.")).toBeTruthy();
    },
  );

  it("asks for a device when the preferred one goes", async () => {
    await start({ preferredDevice });
    answers.player = nothing;
    answers.play = refuse(404);
    answers.devices = { body: { devices: inactive } };
    const spy = jest.mocked(globalThis.fetch);
    const answer = spy.getMockImplementation()!;
    spy.mockImplementation((input, init) => {
      if (String(input).includes("device_id=")) {
        answers.devices = { body: { devices: [inactive[0]] } };
      }
      return answer(input, init);
    });
    await renderApp();
    await choose("Regnigt");
    expect(screen.getByText("Välj var Regnigt ska spelas.")).toBeTruthy();
    expect(row("Köket")).toBeEnabled();
  });

  it("still waits after a visit to Spotify, which can wake a device", async () => {
    const changeAppState = fakeAppState();
    answers.player = nothing;
    answers.play = refuse(404);
    answers.devices = { body: { devices: [] } };
    await renderApp();
    await choose("Regnigt");
    await changeAppState("background");
    answers.devices = { body: { devices: inactive } };
    answers.play = nothing;
    await changeAppState("active");
    expect(screen.getByText("Välj var Regnigt ska spelas.")).toBeTruthy();
    await choose("Köket");
    expect(starts().at(-1)).toEqual(["spotify:playlist:regn", "koket"]);
  });

  it("stops waiting for a device when nobody is there", async () => {
    answers.player = nothing;
    answers.play = refuse(404);
    answers.devices = { body: { devices: inactive } };
    await renderApp();
    await choose("Regnigt");
    await wait(LARGE_TIME);
    await push("Större spelare");
    expect(row("Regnigt")).toBeTruthy();
    expect(screen.queryByText("Välj var Regnigt ska spelas.")).toBeNull();
  });

  it("stops waiting for a device when other music starts", async () => {
    answers.player = nothing;
    answers.play = refuse(404);
    answers.devices = { body: { devices: inactive } };
    await renderApp();
    await choose("Regnigt");
    answers.player = { body: playing };
    await wait(IDLE_INTERVAL);
    expect(screen.queryByText("Välj var Regnigt ska spelas.")).toBeNull();
  });

  describe("that has been removed elsewhere", () => {
    const left = {
      body: { items: [playlist("regn", "Regnigt")], next: null, total: 1 },
    };

    it("is not started, and the list is fetched again", async () => {
      await renderApp();
      answers.playlists = left;
      await choose("Fredagsmys");
      expect(commands()).toEqual([]);
      expect(
        screen.getByText(
          "Fredagsmys finns inte kvar bland kontots spellistor.",
        ),
      ).toBeTruthy();
      expect(screen.queryByText("Fredagsmys")).toBeNull();
      expect(row("Regnigt")).toBeEnabled();
      // The music goes on.
      expect(screen.getByText("Ada · Spelas på Köket")).toBeTruthy();
      expect(button("Pausa")).toBeEnabled();
    });

    it.each([
      ["Pausa", "PUT pause"],
      ["Nästa låt", "POST next"],
    ])("does not stop a press on %s meanwhile", async (label, command) => {
      await renderApp();
      answers.playlists = left;
      const release = holdBack("/playlists");
      await choose("Fredagsmys");
      await push(label);
      await release();
      expect(commands()).toEqual([command]);
      expect(screen.getByText(/^Fredagsmys finns inte kvar/)).toBeTruthy();
    });

    it("is explained for as long when it is the one that plays", async () => {
      const context = { uri: "spotify:playlist:fredag" };
      answers.player = { body: { ...playing, context } };
      await renderApp();
      answers.playlists = left;
      await choose("Fredagsmys");
      await wait(5000);
      expect(screen.getByText(/^Fredagsmys finns inte kvar/)).toBeTruthy();
    });

    it("is looked for everywhere, since it can have moved", async () => {
      const items = Array.from({ length: 50 }, (_, index) =>
        playlist(`${index}`, `Lista ${index}`),
      );
      const spy = jest.mocked(globalThis.fetch);
      const answer = spy.getMockImplementation()!;
      const last = { items: [playlist("fredag", "Fredagsmys")], next: null };
      await renderApp();
      spy.mockImplementation((input, init) => {
        const { searchParams } = new URL(String(input));
        const isLast = searchParams.get("offset") === "100";
        answers.playlists = {
          body: { ...(isLast ? last : { items, next: "x" }), total: 101 },
        };
        return answer(input, init);
      });
      await choose("Fredagsmys");
      expect(starts()).toEqual([["spotify:playlist:fredag", null]]);
      expect(pages().slice(1)).toEqual([
        "?limit=50&offset=0",
        "?limit=50&offset=50",
        "?limit=50&offset=100",
      ]);
    });

    it.each([
      ["fails", refuse(502)],
      ["cannot be understood", { body: { items: [] } }],
    ])("starts anyway when the check %s", async (_, answer) => {
      await renderApp();
      answers.playlists = answer;
      await choose("Fredagsmys");
      expect(starts()).toEqual([["spotify:playlist:fredag", null]]);
    });

    it("is not started when the player has been left meanwhile", async () => {
      const changeAppState = fakeAppState();
      await renderApp();
      const release = holdBack("/playlists");
      await choose("Fredagsmys");
      await changeAppState("background");
      await release();
      await changeAppState("active");
      expect(commands()).toEqual([]);
    });

    it("starts anyway when the check takes long", async () => {
      await renderApp();
      const spy = jest.mocked(globalThis.fetch);
      const answer = spy.getMockImplementation()!;
      spy.mockImplementation((input, init) =>
        String(input).includes("/playlists")
          ? new Promise((_, reject) => {
              init?.signal?.addEventListener("abort", () =>
                reject(new Error("aborted")),
              );
            })
          : answer(input, init),
      );
      await choose("Fredagsmys");
      expect(starts()).toEqual([]);
      await wait(3000);
      expect(starts()).toEqual([["spotify:playlist:fredag", null]]);
    });
  });

  describe("that Spotify accepted without starting it", () => {
    const failure = /^Fredagsmys gick inte att starta/;
    const settle = async () => {
      for (const delay of [300, 700, 1500]) {
        // oxlint-disable-next-line no-await-in-loop
        await wait(delay);
      }
    };

    it.each([
      ["nothing plays", nothing],
      ["the music has stopped", { body: paused }],
      ["the old music goes on", { body: playing }],
    ])("is explained when %s", async (_, answer) => {
      await renderApp();
      answers.player = answer;
      await choose("Fredagsmys");
      await settle();
      expect(screen.queryByText(failure)).toBeNull();
      await wait(4000);
      expect(screen.getByText(failure)).toBeTruthy();
    });

    it("is no longer explained when it starts after all", async () => {
      answers.player = nothing;
      await renderApp();
      await choose("Fredagsmys");
      await settle();
      await wait(4000);
      expect(screen.getByText(failure)).toBeTruthy();
      const context = { uri: "spotify:playlist:fredag" };
      answers.player = { body: { ...nextTrack, context } };
      await wait(9999);
      await wait(1);
      expect(screen.getByText("Sol i maj")).toBeTruthy();
      expect(screen.queryByText(failure)).toBeNull();
    });

    it.each([
      ["starts late", "spotify:playlist:fredag"],
      ["is named in another way", "spotify:user:ada:playlist:fredag"],
    ])("is not explained when it %s", async (_, uri) => {
      await renderApp();
      await choose("Fredagsmys");
      await settle();
      answers.player = { body: { ...nextTrack, context: { uri } } };
      await wait(4000);
      expect(screen.getByText("Sol i maj")).toBeTruthy();
      expect(screen.queryByText(failure)).toBeNull();
    });

    it("is not explained when somebody has paused", async () => {
      await renderApp();
      await choose("Fredagsmys");
      await push("Pausa");
      answers.player = { body: paused };
      await settle();
      await wait(4000);
      expect(screen.queryByText(failure)).toBeNull();
    });
  });

  it("starts although the one before it failed", async () => {
    answers.play = refuse(403);
    await renderApp();
    const release = holdBack("/play");
    await choose("Regnigt");
    await choose("Fredagsmys");
    answers.play = nothing;
    await release();
    await release();
    expect(starts().map(([uri]) => uri)).toEqual([
      "spotify:playlist:regn",
      "spotify:playlist:fredag",
    ]);
    expect(row("Fredagsmys")).toBeSelected();
    expect(screen.queryByText(/gick inte att starta/)).toBeNull();
  });

  it("starts although a press on something else before it failed", async () => {
    answers.next = refuse(403);
    await renderApp();
    const release = holdBack("/next");
    await push("Nästa låt");
    await choose("Fredagsmys");
    await release();
    expect(starts().map(([uri]) => uri)).toEqual(["spotify:playlist:fredag"]);
    expect(row("Fredagsmys")).toBeSelected();
  });

  it("does not ask for a device while music plays", async () => {
    answers.play = refuse(404, "NO_ACTIVE_DEVICE");
    // The two answers do not agree.
    answers.devices = { body: { devices: inactive } };
    await renderApp();
    await choose("Regnigt");
    expect(screen.queryByText("Välj var Regnigt ska spelas.")).toBeNull();
  });

  it("does not ask for a device when the playlist was refused", async () => {
    answers.player = nothing;
    answers.play = refuse(403);
    await renderApp();
    await choose("Regnigt");
    expect(screen.getByText(/^Regnigt gick inte att starta/)).toBeTruthy();
    expect(screen.queryByText("Välj var Regnigt ska spelas.")).toBeNull();
  });

  it("asks for another device when the chosen one cannot be controlled", async () => {
    answers.player = nothing;
    answers.play = refuse(404);
    answers.devices = { body: { devices: inactive } };
    await renderApp();
    await choose("Regnigt");
    answers.play = refuse(403, "DEVICE_NOT_CONTROLLABLE");
    await choose("Köket");
    expect(
      screen.getByText("Köket går inte att styra från Knuten."),
    ).toBeTruthy();
    expect(screen.getByText("Välj var Regnigt ska spelas.")).toBeTruthy();
  });

  it("keeps asking after a skip and then a playlist", async () => {
    const track = (name: string) => ({
      body: {
        ...playing,
        progress_ms: 0,
        item: { ...playing.item, name },
        context: { uri: "spotify:playlist:regn" },
      },
    });
    await renderApp();
    await push("Nästa låt");
    await choose("Regnigt");
    answers.player = track("Från hoppet");
    await wait(300);
    answers.player = track("Från listan");
    await wait(1000);
    expect(screen.getByText("Från listan")).toBeTruthy();
  });

  it("shows the track after a skip, not the first one", async () => {
    const track = (name: string) => ({
      body: {
        ...playing,
        progress_ms: 0,
        item: { ...playing.item, name },
        context: { uri: "spotify:playlist:regn" },
      },
    });
    await renderApp();
    await choose("Regnigt");
    await push("Nästa låt");
    answers.player = track("Första");
    await wait(300);
    answers.player = track("Andra");
    await wait(700);
    expect(screen.getByText("Andra")).toBeTruthy();
  });

  it("can be given up instead", async () => {
    answers.player = nothing;
    answers.play = refuse(404);
    answers.devices = { body: { devices: inactive } };
    await renderApp();
    await choose("Regnigt");
    await press("Avbryt");
    expect(row("Regnigt")).toBeTruthy();
    expect(starts()).toHaveLength(1);
  });

  it.each([
    [404, undefined],
    [403, "UNKNOWN"],
    [400, undefined],
  ])("says so when it cannot be started: %i", async (status, reason) => {
    await start({ preferredDevice });
    answers.play = refuse(status, reason);
    await renderApp();
    await choose("Fredagsmys");
    expect(
      screen.getByText(/^Fredagsmys gick inte att starta\. Prova en annan/),
    ).toBeTruthy();
    // The music that plays is left alone.
    expect(starts()).toHaveLength(1);
    expect(screen.getByText("Regn på taket")).toBeTruthy();
    expect(row("Fredagsmys")).not.toBeSelected();
  });
});

it("is where the mini player leads when nothing plays", async () => {
  await start({ playerSize: "mini" });
  answers.player = nothing;
  await renderApp();
  expect(pages()).toEqual([]);
  await press("Välj spellista");
  expect(row("Fredagsmys")).toBeEnabled();
});
