import { act, fireEvent, screen } from "@testing-library/react-native";

import { errorLog } from "@/diagnostics/report-error";
import { readSpotify, writeSpotify } from "@/settings/device-storage";
import {
  button,
  commands,
  nextTrack,
  push,
  refuse,
  renderApp,
} from "@/test-support/player-app";
import {
  answers,
  bo,
  connected,
  fakeSpotify,
  flush,
  livingRoom,
  playing,
  playlist,
} from "@/test-support/spotify";

jest.mock("@/settings/device-storage", () =>
  jest.requireActual("@/settings/device-storage.web"),
);

/** Whose name each render showed a track with. */
const mockShown: string[] = [];
jest.mock("@/components/player-parts", () => {
  const parts = jest.requireActual("@/components/player-parts");
  const NowPlaying: typeof parts.NowPlaying = (props: {
    account: { name: string };
    playback: { title: string };
  }) => {
    mockShown.push(`${props.account.name}: ${props.playback.title}`);
    return parts.NowPlaying(props);
  };
  return { ...parts, NowPlaying };
});

const [ada] = connected.accounts;
const start = (changes: object = {}) =>
  writeSpotify(
    JSON.stringify({
      ...connected,
      accounts: [ada, bo],
      playerSize: "large",
      ...changes,
    }),
  );
const saved = async () => JSON.parse((await readSpotify())!);
const account = (name: string) =>
  screen.getByRole("radio", { name: `Visa ${name}` });
const show = async (name: string) => {
  await fireEvent.press(account(name));
  await flush();
};

/** Answers for Bo, by the last part of the address. */
let bos: Record<string, { status?: number; body: unknown }>;
/** Holds back what Ada is answered about this, until released. */
let held: string | null;
let release: () => Promise<void>;
/** Who asked for what, by the access token that was used. */
let asked: string[];

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(2026, 0, 8, 17, 0) });
  await start();
  errorLog.clear();
  fakeSpotify();
  bos = {
    player: { body: { ...nextTrack, device: livingRoom } },
    playlists: { body: { items: [playlist("bo", "Bos lista")], next: null } },
    devices: { body: { devices: [livingRoom] } },
  };
  held = null;
  asked = [];
  const waiting: (() => void)[] = [];
  release = async () => {
    waiting.splice(0).forEach((resolve) => resolve());
    await flush();
  };
  const fetch = jest.mocked(globalThis.fetch);
  const answer = fetch.getMockImplementation()!;
  fetch.mockImplementation(async (input, init) => {
    const name = new URL(String(input)).pathname.split("/").at(-1)!;
    if (name === "token") {
      const isBo = String(init?.body).includes("bos");
      return new Response(
        JSON.stringify({ access_token: isBo ? "at-bo" : "at-ada" }),
      );
    }
    const authorization = new Headers(init?.headers).get("Authorization");
    const isBo = authorization === "Bearer at-bo";
    asked.push(`${isBo ? "bo" : "ada"} ${name}`);
    const special = isBo ? bos[name] : undefined;
    const response = special
      ? new Response(JSON.stringify(special.body), {
          status: special.status ?? 200,
        })
      : await answer(input, init);
    if (!isBo && name === held) {
      await new Promise<void>((resolve) => waiting.push(resolve));
    }
    return response;
  });
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it("changes everything that is shown, and nothing that plays", async () => {
  await renderApp();
  expect(account("Ada")).toBeChecked();
  expect(screen.getByText("Ada · Spelas på Köket")).toBeTruthy();
  await show("Bo");
  expect(account("Bo")).toBeChecked();
  expect(screen.getByText("Bo · Spelas på Vardagsrummet")).toBeTruthy();
  expect(screen.getByText("Sol i maj")).toBeTruthy();
  expect(screen.getByText("Bos lista")).toBeTruthy();
  expect(screen.queryByText("Regn på taket")).toBeNull();
  expect(screen.queryByText("Fredagsmys")).toBeNull();
  expect(commands()).toEqual([]);
  expect((await saved()).activeId).toBe("bo");

  await push("Pausa");
  expect(asked.at(-1)).toBe("bo pause");
});

it("never shows a track with another account's name, not even at once", async () => {
  await renderApp();
  mockShown.length = 0;
  await show("Bo");
  await show("Ada");
  expect(new Set(mockShown)).toEqual(
    new Set(["Ada: Regn på taket", "Bo: Sol i maj"]),
  );
});

it("starts from the first page of the other account's playlists", async () => {
  const items = [playlist("fredag", "Fredagsmys")];
  answers.playlists = { body: { items, next: "https://api.spotify.com/x" } };
  await renderApp();
  await push("Nästa sida");
  expect(screen.getByText(/^Sida 2/)).toBeTruthy();
  await show("Bo");
  expect(screen.queryByText(/^Sida 2/)).toBeNull();
  expect(screen.getByText("Bos lista")).toBeTruthy();
});

it("ends with the last choice of two quick ones", async () => {
  await renderApp();
  await act(async () => {
    fireEvent.press(account("Bo"));
    fireEvent.press(account("Ada"));
  });
  await flush();
  expect((await saved()).activeId).toBe("ada");
  expect(account("Ada")).toBeChecked();
});

it("keeps the open list", async () => {
  await renderApp();
  await fireEvent.press(screen.getByText("Enheter"));
  await flush();
  await show("Bo");
  expect(button("Förvald enhet: Vardagsrummet")).toBeTruthy();
  expect(screen.queryByText("Bos lista")).toBeNull();
});

it("keeps the active account after a restart", async () => {
  await start({ activeId: "bo", playerSize: "mini" });
  await renderApp();
  expect(screen.getByText("Bo · Spelas på Vardagsrummet")).toBeTruthy();
  expect(asked).toEqual(["bo player"]);
});

it.each(["player", "playlists"])(
  "never shows an answer about %s for the account before",
  async (name) => {
    held = name;
    await renderApp();
    await show("Bo");
    await release();
    expect(screen.getByText("Sol i maj")).toBeTruthy();
    expect(screen.getByText("Bos lista")).toBeTruthy();
    expect(screen.queryByText("Regn på taket")).toBeNull();
    expect(screen.queryByText("Fredagsmys")).toBeNull();
  },
);

it("keeps a command with the account it was given for", async () => {
  await start({
    preferredDevice: { id: "koket", name: "Köket", kind: "speaker" },
  });
  answers.play = refuse(404, "NO_ACTIVE_DEVICE");
  answers.player = { body: { ...playing, is_playing: false } };
  held = "play";
  await renderApp();
  await push("Spela");
  await show("Bo");
  await release();
  await release();
  expect(asked.filter((text) => text.endsWith("play"))).toEqual([
    "ada play",
    "ada play",
  ]);
  expect(screen.getByText("Bo · Spelas på Vardagsrummet")).toBeTruthy();
});

it("leaves out the choice when there is only one account", async () => {
  await start({ accounts: [ada] });
  await renderApp();
  expect(screen.queryByRole("radio")).toBeNull();
});

it("asks for a new login for the active account only", async () => {
  bos.player = { status: 401, body: {} };
  await renderApp();
  await show("Bo");
  await push("Mindre spelare");
  expect(screen.getByText("Inloggningen för Bo har gått ut.")).toBeTruthy();
  expect(screen.getByText("Logga in igen")).toBeTruthy();
  await push("Större spelare");
  await show("Ada");
  expect(screen.getByText("Regn på taket")).toBeTruthy();
});

describe("a login that ends soon", () => {
  const loggedIn = (days: number) => {
    const time = Date.now() - days * 24 * 60 * 60_000;
    return new Date(time).toISOString();
  };

  it("is mentioned for the last two weeks, in large only", async () => {
    await start({
      accounts: [{ ...ada, loggedInAt: loggedIn(165) }, bo],
    });
    await renderApp();
    expect(screen.queryByText(/behöver logga in igen/)).toBeNull();
    await screen.unmount();

    await start({
      accounts: [ada, { ...bo, loggedInAt: loggedIn(167) }],
    });
    await renderApp();
    expect(
      screen.getByText("Bo behöver logga in igen senast 21 januari."),
    ).toBeTruthy();
    await push("Mindre spelare");
    expect(screen.queryByText(/behöver logga in igen/)).toBeNull();
  });

  it.each(["ada", "bo"])(
    "is still mentioned after that, for %s",
    async (id) => {
      const accounts = [ada!, bo].map((one) =>
        one.id === id ? { ...one, loggedInAt: loggedIn(181) } : one,
      );
      await start({ accounts });
      await renderApp();
      expect(
        screen.getByText(/^(Ada|Bo) behöver logga in igen\.$/),
      ).toBeTruthy();
      expect(button("Pausa")).toBeEnabled();
    },
  );
});

it("can seek with an account that has Premium after one that has not", async () => {
  const slider = () =>
    screen.queryByTestId("Tid i låten", { includeHiddenElements: true });
  await renderApp();
  expect(slider()).toBeTruthy();
  answers.pause = refuse(403, "PREMIUM_REQUIRED");
  await push("Pausa");
  expect(slider()).toBeNull();
  await show("Bo");
  expect(slider()).toBeTruthy();
});
