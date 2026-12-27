import { act, fireEvent, screen } from "@testing-library/react-native";
import { Slot } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { Text } from "react-native";

import { readSpotify, writeSpotify } from "@/settings/device-storage";
import { SettingsProvider } from "@/settings/settings-provider";
import { createChallenge, loginEndsAt } from "@/spotify/spotify-login";
import { SpotifyProvider } from "@/spotify/spotify-provider";
import SettingsScreen from "../app/settings/index";
import SpotifyGuideScreen from "../app/settings/spotify/guide";
import SpotifySettingsScreen from "../app/settings/spotify/index";
import SpotifyTermsScreen from "../app/settings/spotify/terms";

jest.mock("@/settings/device-storage", () =>
  jest.requireActual("@/settings/device-storage.web"),
);
jest.mock("expo-crypto", () => {
  const crypto = jest.requireActual("node:crypto");
  return {
    CryptoDigestAlgorithm: { SHA256: "sha256" },
    CryptoEncoding: { BASE64: "base64" },
    getRandomBytes: (count: number) =>
      new Uint8Array(crypto.randomBytes(count)),
    digestStringAsync: async (_: string, text: string) =>
      crypto.createHash("sha256").update(text).digest("base64"),
  };
});
const mockOpen = jest.fn();
jest.mock("expo-web-browser", () => ({
  openAuthSessionAsync: (...input: unknown[]) => mockOpen(...input),
}));
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn() }));

const APP_ID = "0123456789abcdef0123456789abcdef";
const connected = {
  appId: APP_ID,
  account: {
    id: "ada",
    name: "Ada",
    refreshToken: "gammal",
    loggedInAt: "2026-01-06T07:00:00.000Z",
  },
};

type Answer = { status?: number; body: unknown };
let answers: { token: Answer; me: Answer };
let requests: { url: string; body: URLSearchParams }[];

const saved = async () => JSON.parse((await readSpotify()) ?? "{}");
// The router's test tools use fake timers, so this only waits for promises.
const flush = () =>
  act(async () => {
    // oxlint-disable-next-line no-await-in-loop
    for (let i = 0; i < 50; i += 1) await Promise.resolve();
  });
const press = async (label: string) => {
  await fireEvent.press(screen.getByText(label));
  await flush();
};

const redirect = (query: string) => async (url: string) => ({
  type: "success",
  url: `knuten://spotify?${query}&state=${new URL(url).searchParams.get("state")}`,
});

async function renderApp(initialUrl = "/settings/spotify") {
  await renderRouter(
    {
      _layout: () => (
        <SettingsProvider onLoadError={<Text>Fel</Text>}>
          <SpotifyProvider>
            <Slot />
          </SpotifyProvider>
        </SettingsProvider>
      ),
      "settings/index": SettingsScreen,
      "settings/spotify/index": SpotifySettingsScreen,
      "settings/spotify/guide": SpotifyGuideScreen,
      "settings/spotify/terms": SpotifyTermsScreen,
    },
    { initialUrl },
  );
  await flush();
}

async function logIn(appId = APP_ID) {
  await fireEvent.changeText(screen.getByLabelText("Klistra in app-id"), appId);
  await press("Jag godkänner villkoren och integritetspolicyn");
  await press("Logga in hos Spotify");
}

beforeEach(async () => {
  await writeSpotify(JSON.stringify({ appId: null, account: null }));
  requests = [];
  answers = {
    token: { body: { access_token: "at", refresh_token: "ny" } },
    me: { body: { id: "ada", display_name: "Ada" } },
  };
  mockOpen.mockReset().mockImplementation(redirect("code=engangskod"));
  jest.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    requests.push({ url, body: new URLSearchParams(String(init?.body ?? "")) });
    const { status = 200, body } = url.endsWith("/me")
      ? answers.me
      : answers.token;
    return new Response(
      typeof body === "string" ? body : JSON.stringify(body),
      { status },
    );
  });
});
afterEach(() => {
  jest.restoreAllMocks();
});

it("follows the example in RFC 7636", async () => {
  expect(
    await createChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"),
  ).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
});

it("ends a login after six months, also when the month is shorter", () => {
  const end = (loggedInAt: string) =>
    loginEndsAt({ ...connected.account, loggedInAt }).toDateString();
  expect(end("2026-01-06T07:00:00Z")).toBe("Mon Jul 06 2026");
  expect(end("2026-08-31T07:00:00Z")).toBe("Sun Feb 28 2027");
});

it("connects the first account and disconnects it again", async () => {
  await renderApp("/settings");
  await press("Koppla ett Spotify-konto");
  await logIn(` ${APP_ID.toUpperCase()} `);

  expect(screen.getByText(/Kontot är kopplat/)).toBeTruthy();
  expect(await saved()).toMatchObject({
    appId: APP_ID,
    account: { id: "ada", name: "Ada", refreshToken: "ny" },
  });
  const [url, address, options] = mockOpen.mock.calls[0];
  const query = new URL(url).searchParams;
  expect(address).toBe("knuten://spotify");
  expect(options).toEqual({ preferEphemeralSession: true });
  expect(query.get("code_challenge")).toBe(
    await createChallenge(requests[0]!.body.get("code_verifier")!),
  );
  expect(url + requests[0]!.body.toString()).not.toContain("client_secret");

  await press("Koppla bort kontot");
  await press("Ja, ta bort");
  expect(await saved()).toEqual({ appId: APP_ID, account: null });

  // The app ID is only entered once.
  expect(screen.queryByLabelText("Klistra in app-id")).toBeNull();
  await press("Ta bort app-id");
  await press("Ja, ta bort");
  expect(await saved()).toEqual({ appId: null, account: null });
});

it("requires the terms to be accepted before the login opens", async () => {
  await renderApp();
  await fireEvent.changeText(
    screen.getByLabelText("Klistra in app-id"),
    APP_ID,
  );
  await press("Logga in hos Spotify");
  expect(screen.getByText(/Läs och godkänn villkoren/)).toBeTruthy();
  expect(mockOpen).not.toHaveBeenCalled();
});

describe("explains what went wrong", () => {
  const failures: [string, RegExp, () => void][] = [
    [
      "a cancelled login",
      /Inloggningen avbröts/,
      () => mockOpen.mockResolvedValue({ type: "cancel" }),
    ],
    [
      "a declined login",
      /Du godkände inte Knuten/,
      () => mockOpen.mockImplementation(redirect("error=access_denied")),
    ],
    [
      "an answer to somebody else's login",
      /Inloggningen misslyckades/,
      () =>
        mockOpen.mockResolvedValue({
          type: "success",
          url: "knuten://spotify?code=x&state=annan",
        }),
    ],
    [
      "a browser that cannot open",
      /Inloggningen misslyckades/,
      () => mockOpen.mockRejectedValue(new Error(`client_id=${APP_ID}`)),
    ],
    [
      "an unknown app ID",
      /känner inte igen app-id/,
      () =>
        (answers.token = { status: 400, body: { error: "invalid_client" } }),
    ],
    [
      "an account missing from the user list",
      /saknas det i appens användarlista/,
      () => (answers.me = { status: 403, body: "Check settings" }),
    ],
    [
      "too many requests",
      /tar inte emot fler anrop/,
      () => (answers.me = { status: 429, body: "" }),
    ],
    [
      "no network",
      /gick inte att nå/,
      () => jest.spyOn(globalThis, "fetch").mockRejectedValue(new Error()),
    ],
  ];

  it.each(failures)("%s", async (_, text, prepare) => {
    prepare();
    const logs = (["log", "warn", "error"] as const).map((method) =>
      jest.spyOn(console, method),
    );
    await renderApp();
    await logIn();
    expect(screen.getByText(text)).toBeTruthy();
    expect(await saved()).toEqual({ appId: null, account: null });
    expect(JSON.stringify(logs.map((log) => log.mock.calls))).not.toMatch(
      new RegExp(`${APP_ID}|engangskod`),
    );
  });

  it("something that is not an app ID", async () => {
    await renderApp();
    await logIn("https://open.spotify.com");
    expect(screen.getByText(/inget app-id/)).toBeTruthy();
    expect(mockOpen).not.toHaveBeenCalled();
  });
});

it("saves a replaced refresh token", async () => {
  await writeSpotify(JSON.stringify(connected));
  await renderApp();
  expect(requests[0]!.body.get("refresh_token")).toBe("gammal");
  expect((await saved()).account).toEqual({
    ...connected.account,
    refreshToken: "ny",
  });
  expect(screen.getByText(/senast 6 juli/)).toBeTruthy();
});

it("keeps the refresh token when Spotify does not send a new one", async () => {
  answers.token = { body: { access_token: "at" } };
  await writeSpotify(JSON.stringify(connected));
  await renderApp();
  expect(await saved()).toEqual(connected);
});

it("does not bring back an account disconnected during a check", async () => {
  await writeSpotify(JSON.stringify(connected));
  let answer = (_response: Response) => {};
  jest.spyOn(globalThis, "fetch").mockReturnValue(
    new Promise((resolve) => {
      answer = resolve;
    }),
  );
  await renderApp();
  await press("Koppla bort kontot");
  await press("Ja, ta bort");
  answer(new Response(JSON.stringify(answers.token.body)));
  await flush();
  expect((await saved()).account).toBeNull();
});

it("asks for a new login when the old one has ended", async () => {
  answers.token = { status: 400, body: { error: "invalid_grant" } };
  await writeSpotify(JSON.stringify(connected));
  await renderApp();
  expect(screen.getByText(/har gått ut/)).toBeTruthy();

  answers.token = { body: { access_token: "at", refresh_token: "ny" } };
  await press("Jag godkänner villkoren och integritetspolicyn");
  await press("Logga in hos Spotify");
  expect(screen.queryByText(/har gått ut/)).toBeNull();
  expect((await saved()).account.refreshToken).toBe("ny");
});

it("shows what to enter at Spotify in the guide", async () => {
  await renderApp();
  await press("Öppna guiden");
  expect(screen.getByLabelText("Kopiera App name: Knuten")).toBeTruthy();
  expect(
    screen.getByLabelText("Kopiera Redirect URI: knuten://spotify"),
  ).toBeTruthy();
});
