import { act, fireEvent, screen } from "@testing-library/react-native";
import { router, Slot } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { Linking, Platform, Text } from "react-native";

import { readSpotify, writeSpotify } from "@/settings/device-storage";
import { SettingsProvider } from "@/settings/settings-provider";
import { createChallenge, loginEndsAt } from "@/spotify/spotify-login";
import { SpotifyProvider } from "@/spotify/spotify-provider";
import {
  answers,
  APP_ID,
  bo,
  connected,
  fakeSpotify,
  flush,
  holdBack,
  press,
  requests,
  respond,
} from "@/test-support/spotify";
import SettingsScreen from "../app/settings/index";
import AccountScreen from "../app/settings/spotify/account/[id]";
import AddAccountScreen from "../app/settings/spotify/add";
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

const { inspect } = jest.requireActual("node:util");

const saved = async () => JSON.parse((await readSpotify()) ?? "{}");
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
      "settings/spotify/account/[id]": AccountScreen,
      "settings/spotify/add": AddAccountScreen,
      "settings/spotify/guide": SpotifyGuideScreen,
      "settings/spotify/terms": SpotifyTermsScreen,
    },
    { initialUrl },
  );
  await flush();
}

/** Opens the page of an account, from the list of them. */
async function open(name: string) {
  await fireEvent.press(
    screen.getByRole("button", { name: new RegExp(`^Ändra ${name},`) }),
  );
  await flush();
}
const disconnect = async (name: string) => {
  await open(name);
  await press(`Koppla bort ${name}`);
  await press("Ja, ta bort");
  await flush();
};
const row = (name: string) =>
  screen.getByRole("button", { name: new RegExp(`^Ändra ${name},`) }).props
    .accessibilityLabel;

async function logIn(appId = APP_ID) {
  await fireEvent.changeText(screen.getByLabelText("Klistra in app-id"), appId);
  await press("Jag godkänner villkoren och integritetspolicyn");
  await press("Logga in hos Spotify");
}

beforeEach(async () => {
  await writeSpotify(
    JSON.stringify({ appId: null, accounts: [], activeId: null }),
  );
  mockOpen.mockReset().mockImplementation(redirect("code=engangskod"));
  fakeSpotify();
});
afterEach(() => {
  jest.restoreAllMocks();
});

it("follows the example in RFC 7636", async () => {
  expect(
    await createChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"),
  ).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
});

it("ends a login after 180 days, as Spotify does", () => {
  const end = (loggedInAt: string) =>
    loginEndsAt({ loggedInAt }).toDateString();
  expect(end("2026-01-06T07:00:00Z")).toBe("Sun Jul 05 2026");
  expect(end("2026-03-01T07:00:00Z")).toBe("Fri Aug 28 2026");
});

it("connects the first account and disconnects it again", async () => {
  await renderApp("/settings");
  await press("Koppla ett Spotify-konto");
  await logIn(` ${APP_ID.toUpperCase()} `);

  expect(screen.getByText("Ada är kopplat.")).toBeTruthy();
  expect(row("Ada")).toMatch(/Aktivt · Inloggad till/);
  expect(await saved()).toMatchObject({
    appId: APP_ID,
    accounts: [{ id: "ada", name: "Ada", refreshToken: "ny" }],
    activeId: "ada",
  });
  const [url, address, options] = mockOpen.mock.calls[0];
  const query = new URL(url).searchParams;
  expect(address).toBe("knuten://spotify");
  expect(query.get("scope")?.split(" ")).toEqual([
    "user-read-playback-state",
    "user-modify-playback-state",
    "playlist-read-private",
    "playlist-read-collaborative",
    "user-library-read",
  ]);
  expect(options).toEqual({ preferEphemeralSession: true });
  expect(query.get("code_challenge")).toBe(
    await createChallenge(requests[0]!.body.get("code_verifier")!),
  );
  expect(url + requests[0]!.body.toString()).not.toContain("client_secret");

  await disconnect("Ada");
  expect(await saved()).toEqual({
    appId: APP_ID,
    accounts: [],
    activeId: null,
  });

  // The app ID is only entered once.
  expect(screen.queryByLabelText("Klistra in app-id")).toBeNull();
  await press("Ta bort app-id");
  await press("Ja, ta bort");
  expect(await saved()).toEqual({ appId: null, accounts: [], activeId: null });
});

it("uses an account that was saved before there could be several", async () => {
  const [account] = connected.accounts;
  const playerSize = "hidden";
  await writeSpotify(JSON.stringify({ appId: APP_ID, account, playerSize }));
  await renderApp();
  expect(screen.getByText("Ada")).toBeTruthy();
  expect(await saved()).toEqual({
    appId: APP_ID,
    accounts: [{ ...account, refreshToken: "ny" }],
    activeId: "ada",
    playerSize,
  });
});

it.each([
  [100, false],
  [170, true],
])("offers a new login in time, after %i days: %s", async (days, isOffered) => {
  const time = Date.now() - days * 24 * 60 * 60_000;
  const loggedInAt = new Date(time).toISOString();
  const accounts = [{ ...connected.accounts[0]!, loggedInAt }];
  await writeSpotify(JSON.stringify({ ...connected, accounts }));
  await renderApp();
  expect(/Behöver logga in igen senast/.test(row("Ada"))).toBe(isOffered);
});

it.each(["{}", "[]", '{"appId":null}', '{"appId":null,"accounts":null}'])(
  "opens although %s is saved",
  async (value) => {
    await writeSpotify(value);
    await renderApp();
    expect(screen.getByText("Logga in hos Spotify")).toBeTruthy();
  },
);

it("asks for a new approval after a failed login", async () => {
  await writeSpotify(
    JSON.stringify({ appId: APP_ID, accounts: [], activeId: null }),
  );
  await renderApp();
  answers.token = { status: 500, body: {} };
  await press("Jag godkänner villkoren och integritetspolicyn");
  await press("Logga in hos Spotify");
  expect(mockOpen).toHaveBeenCalledTimes(1);
  await press("Logga in hos Spotify");
  expect(screen.getByText(/Läs och godkänn villkoren/)).toBeTruthy();
  expect(mockOpen).toHaveBeenCalledTimes(1);
});

it("keeps the names out of the settings when there is a code", async () => {
  const protection = { code: "4711" };
  await writeSpotify(JSON.stringify({ ...connected, protection }));
  await renderApp("/settings");
  expect(screen.getByText("Skyddat med kod")).toBeTruthy();
  expect(screen.queryByText(/Ada/)).toBeNull();
});

describe("another account", () => {
  const preferredDevice = { id: "koket", name: "Köket", kind: "speaker" };
  const both = {
    ...connected,
    accounts: [connected.accounts[0]!, bo],
    preferredDevice,
  };
  const logInAs = async (id: string, name: string) => {
    answers.me = { body: { id, display_name: name } };
    await press("Lägg till konto");
    await press("Kontot är tillagt, fortsätt");
    await press("Jag godkänner villkoren och integritetspolicyn");
    await press("Logga in hos Spotify");
  };

  it("is added without logging the first one out", async () => {
    await writeSpotify(JSON.stringify({ ...connected, preferredDevice }));
    await renderApp();
    answers.token = { body: { access_token: "at", refresh_token: "bos" } };
    await logInAs("bo", "Bo");
    expect(screen.getByText("Bo är kopplat.")).toBeTruthy();
    expect(await saved()).toMatchObject({
      accounts: [
        { id: "ada", loggedInAt: connected.accounts[0]!.loggedInAt },
        { id: "bo", refreshToken: "bos" },
      ],
      activeId: "ada",
      preferredDevice,
    });
  });

  it("needs its own approval of the terms", async () => {
    await writeSpotify(JSON.stringify(connected));
    await renderApp();
    await press("Lägg till konto");
    await press("Kontot är tillagt, fortsätt");
    await press("Logga in hos Spotify");
    expect(screen.getByText(/Läs och godkänn villkoren/)).toBeTruthy();
    expect(mockOpen).not.toHaveBeenCalled();
  });

  it("is not added twice", async () => {
    await writeSpotify(JSON.stringify(both));
    await renderApp();
    answers.token = { body: { access_token: "at", refresh_token: "nyast" } };
    await logInAs("bo", "Bo");
    expect(screen.getByText(/^Bo var redan kopplat/)).toBeTruthy();
    const { accounts } = await saved();
    expect(accounts).toHaveLength(2);
    expect(accounts[1]).toMatchObject({ id: "bo", refreshToken: "nyast" });
  });

  it("is refused when there are six", async () => {
    const accounts = ["a", "b", "c", "d", "e", "f"].map((id) => ({
      ...bo,
      id,
      name: `Konto ${id}`,
    }));
    await writeSpotify(
      JSON.stringify({ ...connected, accounts, activeId: "a" }),
    );
    await renderApp();
    expect(screen.getByText(/^Sex konton är kopplade/)).toBeTruthy();
    expect(screen.queryByText("Lägg till konto")).toBeNull();
  });

  it("starts with what has to be done at Spotify", async () => {
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue();
    await writeSpotify(JSON.stringify(connected));
    await renderApp();
    await press("Lägg till konto");
    expect(screen.getByText(/User Management.*e-postadress/)).toBeTruthy();
    expect(screen.queryByText("Logga in hos Spotify")).toBeNull();
    await press("Öppna Spotifys sida");
    expect(openURL).toHaveBeenCalledWith(
      "https://developer.spotify.com/dashboard",
    );
    await press("Kontot är tillagt, fortsätt");
    expect(screen.getByText("Logga in hos Spotify")).toBeTruthy();
  });

  it("is only told about once", async () => {
    await writeSpotify(JSON.stringify(connected));
    await renderApp();
    await logInAs("bo", "Bo");
    expect(screen.getByText("Bo är kopplat.")).toBeTruthy();
    await open("Ada");
    await act(async () => router.back());
    await flush();
    expect(row("Bo")).toBeTruthy();
    expect(screen.queryByText("Bo är kopplat.")).toBeNull();
  });

  it("can be made the active one", async () => {
    await writeSpotify(JSON.stringify(both));
    await renderApp();
    expect(row("Ada")).toMatch(/Aktivt/);
    expect(row("Bo")).not.toMatch(/Aktivt/);
    await open("Bo");
    await press("Gör kontot aktivt");
    expect(screen.getByText(/^Kontot är aktivt/)).toBeTruthy();
    expect(screen.queryByText("Gör kontot aktivt")).toBeNull();
    expect((await saved()).activeId).toBe("bo");
    await press("‹ Spotify");
    expect(row("Bo")).toMatch(/Aktivt/);
    expect(row("Ada")).not.toMatch(/Aktivt/);
  });

  it("is told about when it was the wrong one that logged in", async () => {
    await writeSpotify(JSON.stringify(connected));
    await renderApp();
    await open("Ada");
    answers.me = { body: { id: "bo", display_name: "Bo" } };
    await press("Logga in igen");
    await press("Jag godkänner villkoren och integritetspolicyn");
    await press("Logga in hos Spotify");
    expect(screen.getByText("Bo är kopplat.")).toBeTruthy();
    expect(row("Ada")).toBeTruthy();
  });

  it("does not open the list when somebody has left meanwhile", async () => {
    await writeSpotify(JSON.stringify(connected));
    await renderApp();
    const release = holdBack("/me");
    await logInAs("bo", "Bo");
    await press("‹ Spotify");
    await press("‹ Inställningar");
    await release();
    expect(screen).toHavePathname("/settings");
    expect((await saved()).accounts).toHaveLength(2);
  });

  it("stays when one is disconnected, and becomes the active one", async () => {
    await writeSpotify(JSON.stringify(both));
    await renderApp();
    await disconnect("Ada");
    expect(await saved()).toMatchObject({
      appId: APP_ID,
      accounts: [{ id: "bo" }],
      activeId: "bo",
      preferredDevice,
    });
    expect(JSON.stringify(await saved())).not.toMatch(/Ada|gammal/);
  });

  it.each([
    ["ada", undefined],
    ["bo", "koket"],
  ])("takes along the device chosen for %s only", async (accountId, left) => {
    await writeSpotify(
      JSON.stringify({
        ...both,
        preferredDevice: { ...preferredDevice, accountId },
      }),
    );
    await renderApp();
    await disconnect("Ada");
    expect((await saved()).preferredDevice?.id).toBe(left);
  });

  it("is no longer said to be connected once it is removed", async () => {
    await writeSpotify(JSON.stringify(connected));
    await renderApp();
    await logInAs("bo", "Bo");
    expect(screen.getByText("Bo är kopplat.")).toBeTruthy();
    await disconnect("Bo");
    expect(screen.queryByText("Bo är kopplat.")).toBeNull();
  });

  it("does not change the active one when it is disconnected", async () => {
    await writeSpotify(JSON.stringify(both));
    await renderApp();
    await disconnect("Bo");
    expect(await saved()).toMatchObject({
      accounts: [{ id: "ada" }],
      activeId: "ada",
    });
  });

  it("works although the first login has ended", async () => {
    await writeSpotify(JSON.stringify(both));
    jest
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input, init) =>
        String(init?.body).includes("gammal")
          ? new Response('{"error":"invalid_grant"}', { status: 400 })
          : respond(input, init),
      );
    await renderApp();
    expect(row("Ada")).toMatch(/Behöver logga in igen$/);
    expect(row("Bo")).toMatch(/5 juli/);
  });
});

it("forgets the preferred playback device with the account", async () => {
  const preferredDevice = { id: "koket", name: "Köket", kind: "speaker" };
  await writeSpotify(JSON.stringify({ ...connected, preferredDevice }));
  await renderApp("/settings/spotify");
  await disconnect("Ada");
  expect(await saved()).toEqual({
    appId: APP_ID,
    accounts: [],
    activeId: null,
  });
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
      /Något gick fel i kontakten/,
      () =>
        mockOpen.mockResolvedValue({
          type: "success",
          url: "knuten://spotify?code=x&state=annan",
        }),
    ],
    [
      "a browser that cannot open",
      /Något gick fel i kontakten/,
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
      "a refused one-time code",
      /Något gick fel i kontakten/,
      () => (answers.token = { status: 400, body: { error: "invalid_grant" } }),
    ],
    [
      "a problem at Spotify",
      /Spotify har problem just nu/,
      () => (answers.me = { status: 503, body: "" }),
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
    expect(await saved()).toEqual({
      appId: null,
      accounts: [],
      activeId: null,
    });
    // Unlike JSON, inspect() includes what an Error says.
    expect(
      inspect(
        logs.map((log) => log.mock.calls),
        { depth: 9 },
      ),
    ).not.toMatch(new RegExp(`${APP_ID}|engangskod|hemlig`));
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
  expect((await saved()).accounts[0]).toEqual({
    ...connected.accounts[0],
    refreshToken: "ny",
  });
  expect(row("Ada")).toMatch(/5 juli/);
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
  await disconnect("Ada");
  answer(new Response(JSON.stringify(answers.token.body)));
  await flush();
  expect((await saved()).accounts[0]).toBeUndefined();
});

it("asks for a new login when the old one has ended", async () => {
  answers.token = { status: 400, body: { error: "invalid_grant" } };
  await writeSpotify(JSON.stringify(connected));
  await renderApp();
  expect(row("Ada")).toMatch(/Behöver logga in igen$/);
  await open("Ada");
  expect(screen.getByText(/har gått ut/)).toBeTruthy();

  answers.token = { body: { access_token: "at", refresh_token: "ny" } };
  await press("Logga in igen");
  await press("Jag godkänner villkoren och integritetspolicyn");
  await press("Logga in hos Spotify");
  expect(screen.queryByText(/har gått ut/)).toBeNull();
  expect(screen.getByText(/har loggat in igen/)).toBeTruthy();
  expect((await saved()).accounts[0].refreshToken).toBe("ny");
});

it("shows what to enter at Spotify in the guide", async () => {
  await renderApp();
  await press("Öppna guiden");
  expect(screen.getByLabelText("Kopiera App name: Knuten")).toBeTruthy();
  expect(
    screen.getByLabelText("Kopiera Redirect URI: knuten://spotify"),
  ).toBeTruthy();
});

it("does not bring back an account disconnected during a new login", async () => {
  answers.token = { status: 400, body: { error: "invalid_grant" } };
  await writeSpotify(JSON.stringify(connected));
  await renderApp();
  answers.token = { body: { access_token: "at", refresh_token: "ny" } };
  const release = holdBack("/me");
  await open("Ada");
  await press("Logga in igen");
  await press("Jag godkänner villkoren och integritetspolicyn");
  await press("Logga in hos Spotify");
  await press("Koppla bort Ada");
  await press("Ja, ta bort");
  await release();
  expect(await saved()).toEqual({
    appId: APP_ID,
    accounts: [],
    activeId: null,
  });
});

it("does not bring back an account when everything is started over", async () => {
  const protection = { code: "4711" };
  await writeSpotify(JSON.stringify({ ...connected, protection }));
  await renderApp();
  await fireEvent.changeText(screen.getByLabelText("Kod"), "4711");
  await press("Lås upp");
  const release = holdBack("/me");
  await press("Lägg till konto");
  await press("Kontot är tillagt, fortsätt");
  await press("Jag godkänner villkoren och integritetspolicyn");
  await press("Logga in hos Spotify");
  // The page can be left and opened again meanwhile.
  await press("‹ Spotify");
  await press("‹ Inställningar");
  await press("Konton och spelare");
  await press("Har ni glömt koden?");
  await press("Ja, ta bort");
  await release();
  expect(await saved()).toEqual({
    appId: APP_ID,
    accounts: [],
    activeId: null,
  });
});

it("does not bring back an app ID removed during a login", async () => {
  await writeSpotify(JSON.stringify({ appId: APP_ID, account: null }));
  await renderApp();
  const release = holdBack("/me");
  await press("Jag godkänner villkoren och integritetspolicyn");
  await press("Logga in hos Spotify");
  await press("Ta bort app-id");
  await press("Ja, ta bort");
  await release();
  expect(await saved()).toEqual({ appId: null, accounts: [], activeId: null });
  expect(screen.getByText(/togs bort under inloggningen/)).toBeTruthy();
});

it("keeps the account during a network failure and can try again", async () => {
  await writeSpotify(JSON.stringify(connected));
  jest.spyOn(globalThis, "fetch").mockRejectedValue(new Error());
  await renderApp();
  await open("Ada");
  expect(screen.getByText(/gick inte att nå/)).toBeTruthy();
  expect(screen.getByText(/Kontot är kopplat/)).toBeTruthy();
  expect(await saved()).toEqual(connected);

  jest.spyOn(globalThis, "fetch").mockImplementation(respond);
  await press("Försök igen");
  expect(screen.queryByText(/gick inte att nå/)).toBeNull();
  expect((await saved()).accounts[0].refreshToken).toBe("ny");
});

it("lets a saved app ID that Spotify refuses be replaced", async () => {
  answers.token = { status: 400, body: { error: "invalid_client" } };
  await writeSpotify(JSON.stringify(connected));
  await renderApp();
  await open("Ada");
  expect(screen.getByText(/känner inte igen app-id/)).toBeTruthy();
  await press("‹ Spotify");
  await press("Ta bort app-id");
  expect(screen.getByText(/Då kopplas Ada också bort/)).toBeTruthy();
  await press("Ja, ta bort");
  expect(screen.getByLabelText("Klistra in app-id")).toBeTruthy();
});

it("renews a login only once when it is checked twice at the same time", async () => {
  await writeSpotify(JSON.stringify(connected));
  const release = holdBack("/token");
  await renderApp();
  await press("‹ Inställningar");
  await press("Ada");
  await release();
  expect(requests).toHaveLength(1);
  expect((await saved()).accounts[0].refreshToken).toBe("ny");
});

it("does not show the old account's error on a new one", async () => {
  await writeSpotify(JSON.stringify(connected));
  let refuseAda = () => {};
  jest.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    if (!String(init?.body).includes("gammal")) return respond(input, init);
    await new Promise<void>((resolve) => {
      refuseAda = resolve;
    });
    return new Response('{"error":"invalid_grant"}', { status: 400 });
  });
  await renderApp();
  await disconnect("Ada");
  answers.me = { body: { id: "bo", display_name: "Bo" } };
  await press("Jag godkänner villkoren och integritetspolicyn");
  await press("Logga in hos Spotify");
  expect(row("Bo")).toMatch(/Inloggad/);
  refuseAda();
  await flush();
  expect(row("Bo")).toMatch(/Inloggad/);
});

it("gives up when Spotify does not answer", async () => {
  await writeSpotify(JSON.stringify(connected));
  jest.spyOn(globalThis, "fetch").mockImplementation(
    (_, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error()));
      }),
  );
  await renderApp();
  await open("Ada");
  expect(screen.queryByText(/gick inte att nå/)).toBeNull();
  await act(async () => jest.advanceTimersByTime(20_000));
  await flush();
  expect(screen.getByText(/gick inte att nå/)).toBeTruthy();
});

it("says so when the login could not be saved", async () => {
  await renderApp();
  jest
    .spyOn(jest.requireMock("@/settings/device-storage"), "writeSpotify")
    .mockRejectedValue(new Error("keychain"));
  await logIn();
  expect(screen.getByText(/kunde inte läsas eller sparas/)).toBeTruthy();
  expect(screen.getByLabelText("Klistra in app-id")).toBeTruthy();
});

it("only connects where the login is kept private", async () => {
  jest.replaceProperty(Platform, "OS", "android");
  await renderApp();
  await logIn();
  expect(
    screen.getByText(/bara att koppla Spotify i appen på iPad/),
  ).toBeTruthy();
  expect(mockOpen).not.toHaveBeenCalled();
});

it("confirms a copied value only for a moment", async () => {
  await renderApp("/settings/spotify/guide");
  await fireEvent.press(screen.getByLabelText("Kopiera App name: Knuten"));
  await flush();
  expect(screen.getByText("Kopierat")).toBeTruthy();
  await act(async () => jest.advanceTimersByTime(3000));
  expect(screen.queryByText("Kopierat")).toBeNull();
});
