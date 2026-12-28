import { act, fireEvent, screen } from "@testing-library/react-native";
import { router } from "expo-router";

import { LARGE_TIME } from "@/components/player";
import { errorLog } from "@/diagnostics/report-error";
import * as storage from "@/settings/device-storage";
import { readSpotify, writeSpotify } from "@/settings/device-storage";
import {
  LOCK_TIME,
  isAccessCode,
  tryCode,
  waitsUntil,
  type Protection,
} from "@/spotify/access-code";
import { button, push, renderApp, wait } from "@/test-support/player-app";
import { fakeAppState } from "@/test-support/app-state";
import {
  APP_ID,
  bo,
  connected,
  fakeSpotify,
  flush,
  press,
  requests,
} from "@/test-support/spotify";

jest.mock("@/settings/device-storage", () =>
  jest.requireActual("@/settings/device-storage.web"),
);

const MINUTE = 60_000;
const code = "4711";
const start = (changes: object = {}) =>
  writeSpotify(
    JSON.stringify({ ...connected, protection: { code }, ...changes }),
  );
const saved = async () => JSON.parse((await readSpotify())!);
const SHOW = "Visa spelaren. Koden behövs.";
const enter = async (text: string) => {
  await fireEvent.changeText(screen.getByLabelText("Kod"), text);
  await press("Lås upp");
};
const unlock = async () => {
  await push(SHOW);
  await enter(code);
};
/** Everything on the screen, also what only VoiceOver reads. */
const everything = () => JSON.stringify(screen.toJSON());
const secrets = /Regn på taket|Molnen|scdn|Ada|Köket|Pausa|Nästa låt/;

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

it("accepts four to eight digits as a code", () => {
  expect(["1234", "12345678"].every(isAccessCode)).toBe(true);
  expect(["123", "123456789", "12a4", " 1234", ""].some(isAccessCode)).toBe(
    false,
  );
});

it("waits longer after each wrong code, but never forever", () => {
  let protection: Protection = { code };
  let now = 0;
  const waits: number[] = [];
  for (let count = 0; count < 9; count++) {
    ({ protection } = tryCode(protection, "0000", now));
    const until = waitsUntil(protection, now)?.getTime() ?? now;
    waits.push((until - now) / MINUTE);
    now = until;
  }
  expect(waits).toEqual([0, 0, 1, 2, 4, 8, 16, 16, 16]);
  // Not even the right one is accepted, and nothing is counted.
  const early = tryCode(protection, code, now - 1);
  expect(early).toEqual({ isRight: false, protection });
  expect(tryCode(protection, code, now)).toEqual({
    isRight: true,
    protection: { code },
  });
  // The clock has been set back a day.
  expect(waitsUntil(protection, now - 24 * 60 * MINUTE)).toBeNull();
});

describe("a locked player", () => {
  it.each(["mini", "large", "hidden"])(
    "shows nothing about the music when it was %s",
    async (playerSize) => {
      await start({ playerSize });
      await renderApp();
      expect(button(SHOW)).toBeTruthy();
      expect(everything()).not.toMatch(secrets);
      expect(requests).toEqual([]);
    },
  );

  it.each([
    ["mini", "Större spelare"],
    ["large", "Mindre spelare"],
    ["hidden", "Större spelare"],
  ])("opens as %s with the right code", async (playerSize, label) => {
    await start({ playerSize });
    await renderApp();
    await unlock();
    expect(screen.getByText("Regn på taket")).toBeTruthy();
    expect(button(label)).toBeTruthy();
  });

  it("stays locked after a wrong code", async () => {
    await renderApp();
    await push(SHOW);
    await enter("0000");
    expect(screen.getByText("Fel kod.")).toBeTruthy();
    expect(everything()).not.toMatch(secrets);
    await press("‹ Hela familjen");
    expect(button(SHOW)).toBeTruthy();
  });

  it("makes repeated guesses wait, also after a restart", async () => {
    await renderApp();
    await push(SHOW);
    await enter("0000");
    await enter("1111");
    await enter("2222");
    const text = "Fel kod för många gånger. Försök igen klockan 17:01.";
    expect(screen.getByText(text)).toBeTruthy();
    await screen.unmount();

    await renderApp();
    await push(SHOW);
    expect(screen.getByText(text)).toBeTruthy();
    await enter(code);
    expect(screen.getByText(text)).toBeTruthy();
    await wait(MINUTE);
    expect(screen.queryByText(text)).toBeNull();
    await enter(code);
    expect(screen.getByText("Regn på taket")).toBeTruthy();
    expect((await saved()).protection).toEqual({ code });
  });

  it("does not tell that a code was wrong if that cannot be saved", async () => {
    await renderApp();
    await push(SHOW);
    const storage = jest.requireMock("@/settings/device-storage");
    const write = jest.spyOn(storage, "writeSpotify");
    write.mockRejectedValue(new Error("full"));
    await enter("9753");
    expect(screen.getByText(/kunde inte kontrolleras/)).toBeTruthy();
    await enter(code);
    expect(screen.getByText("Regn på taket")).toBeTruthy();
    const log = JSON.stringify(errorLog.getEntries());
    expect(log).toContain("write-spotify");
    expect(log).not.toMatch(/4711|9753/);
  });

  it("counts guesses that cannot be saved", async () => {
    await renderApp();
    await push(SHOW);
    const storage = jest.requireMock("@/settings/device-storage");
    const write = jest.spyOn(storage, "writeSpotify");
    write.mockRejectedValue(new Error("full"));
    await enter("1111");
    await enter("2222");
    await enter("3333");
    await enter(code);
    expect(screen.getByText(/kunde inte kontrolleras/)).toBeTruthy();
    await wait(MINUTE);
    await enter(code);
    expect(screen.getByText("Regn på taket")).toBeTruthy();
  });

  it("can be started over by those who have forgotten the code", async () => {
    await start({
      accounts: [connected.accounts[0], bo],
      preferredDevice: { id: "koket", name: "Köket", accountId: "ada" },
      playerSize: "large",
    });
    await renderApp();
    await push(SHOW);
    await press("Har ni glömt koden?");
    expect(everything()).not.toMatch(secrets);
    await press("Ja, ta bort");
    expect(await saved()).toEqual({
      appId: APP_ID,
      accounts: [],
      activeId: null,
      playerSize: "large",
    });
    // Back at the calendar, without a player.
    expect(screen.getByText("Maja")).toBeTruthy();
    expect(screen.queryByLabelText(SHOW)).toBeNull();
  });
});

describe("an unlocked player", () => {
  it("locks when nobody has touched it for ten minutes", async () => {
    await renderApp();
    await unlock();
    await wait(LOCK_TIME - 1000);
    const { onStartShouldSetResponderCapture } =
      screen.getByTestId("player").props;
    await act(async () => {
      expect(onStartShouldSetResponderCapture()).toBe(false);
    });
    await wait(LOCK_TIME - 1000);
    expect(screen.getByText("Regn på taket")).toBeTruthy();
    await wait(1000);
    expect(button(SHOW)).toBeTruthy();
    expect(everything()).not.toMatch(secrets);
  });

  it("locks although it has shrunk or been hidden meanwhile", async () => {
    await start({ playerSize: "large" });
    await renderApp();
    await unlock();
    await wait(LARGE_TIME);
    await push("Dölj spelaren");
    expect(button("Visa spelaren")).toBeTruthy();
    await wait(LOCK_TIME);
    expect(button(SHOW)).toBeTruthy();
  });

  it("counts from the last touch, not from when it shrank", async () => {
    await start({ playerSize: "large" });
    await renderApp();
    await unlock();
    await wait(LARGE_TIME);
    await wait(LOCK_TIME - LARGE_TIME - 1000);
    expect(button("Större spelare")).toBeTruthy();
    await wait(1000);
    expect(button(SHOW)).toBeTruthy();
  });

  it("counts a touch where it is hidden", async () => {
    await start({ playerSize: "mini" });
    await renderApp();
    await unlock();
    await push("Dölj spelaren");
    await wait(LOCK_TIME - 1000);
    const { onStartShouldSetResponderCapture } =
      screen.getByTestId("hidden-player").props;
    await act(async () => onStartShouldSetResponderCapture());
    await push("Visa spelaren");
    await wait(2000);
    expect(screen.getByText("Regn på taket")).toBeTruthy();
  });

  it("locks when the code is changed", async () => {
    await renderApp();
    await unlock();
    await act(async () => router.push("/settings/spotify"));
    await enter(code);
    await press("Byt kod");
    await fireEvent.changeText(screen.getByLabelText("Ny kod"), "2580");
    await press("Spara koden");
    await act(async () => router.dismissTo("/"));
    await flush();
    expect(button(SHOW)).toBeTruthy();
  });

  it("counts the time in the background", async () => {
    const changeAppState = fakeAppState();
    await renderApp();
    await unlock();
    await changeAppState("background");
    // Timers stand still there, but the clock does not.
    jest.setSystemTime(Date.now() + LOCK_TIME);
    await changeAppState("active");
    expect(button(SHOW)).toBeTruthy();
  });

  it("is locked after a restart", async () => {
    await renderApp();
    await unlock();
    await screen.unmount();
    await renderApp();
    expect(button(SHOW)).toBeTruthy();
  });
});

describe("the question about children", () => {
  const unanswered = { protection: undefined };

  it.each(["mini", "large"])(
    "comes before the player for those already connected, as %s",
    async (playerSize) => {
      await start({ ...unanswered, playerSize });
      await renderApp();
      expect(screen.getByText(/Använder barn den här enheten/)).toBeTruthy();
      expect(everything()).not.toMatch(secrets);
      await press("Svara");
      await press("Bara vuxna använder enheten");
      expect((await saved()).protection).toEqual({ code: null });
      expect(screen.getByText(/Ni har svarat att bara vuxna/)).toBeTruthy();
    },
  );

  it("waits until a hidden player is opened", async () => {
    await start({ ...unanswered, playerSize: "hidden" });
    await renderApp();
    expect(screen.queryByText(/Använder barn/)).toBeNull();
    await push("Visa spelaren");
    expect(screen.getByText(/Använder barn/)).toBeTruthy();
  });

  it("explains the rule without claiming that Spotify approves", async () => {
    await start(unanswered);
    await renderApp("/settings/spotify");
    expect(screen.getByText(/Spotifys utvecklarvillkor kräver/)).toBeTruthy();
    expect(screen.getByText(/Spotify har inte godkänt/)).toBeTruthy();
  });

  it("can be answered with a code, which locks the player", async () => {
    await start(unanswered);
    await renderApp("/settings/spotify");
    await press("Välj en kod");
    await fireEvent.changeText(screen.getByLabelText("Ny kod"), "12");
    await press("Spara koden");
    expect(screen.getByText("Koden ska ha 4–8 siffror.")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Ny kod"), "2580");
    await press("Spara koden");
    expect((await saved()).protection).toEqual({ code: "2580" });
    // The one who chose it is still here.
    expect(screen.getByText("Byt kod")).toBeTruthy();
    expect(everything()).not.toContain("2580");
  });
});

describe("the settings", () => {
  it("ask for the code first, and say nothing about the accounts", async () => {
    await renderApp("/settings/spotify");
    expect(everything()).not.toMatch(secrets);
    expect(screen.queryByText(/Koppla|app-id|Byt kod|Stäng av/)).toBeNull();
    expect(requests).toEqual([]);
    await enter(code);
    expect(screen.getByText("Ada")).toBeTruthy();
    await press("Byt kod");
    await fireEvent.changeText(screen.getByLabelText("Ny kod"), "2580");
    await press("Spara koden");
    expect((await saved()).protection).toEqual({ code: "2580" });
    await press("Stäng av koden");
    await press("Ja, ta bort");
    expect((await saved()).protection).toEqual({ code: null });
  });

  it.each(["/settings/spotify/account/ada", "/settings/spotify/add"])(
    "ask for the code at %s too",
    async (page) => {
      await renderApp(page);
      expect(everything()).not.toMatch(secrets);
      expect(screen.queryByText(/Koppla|User Management|villkor/)).toBeNull();
      expect(requests).toEqual([]);
      await enter(code);
      expect(
        screen.getByText(/^(Koppla bort Ada|Öppna Spotifys sida)$/),
      ).toBeTruthy();
    },
  );

  it("ask only once for all of their pages, until they are left", async () => {
    await renderApp("/settings/spotify");
    await enter(code);
    await fireEvent.press(screen.getByText("Ada"));
    expect(screen.getByText("Koppla bort Ada")).toBeTruthy();
    await press("‹ Spotify");
    await press("Lägg till konto");
    expect(screen.getByText("Öppna Spotifys sida")).toBeTruthy();
    await act(async () => router.dismissTo("/"));
    await flush();
    await act(async () => router.push("/settings/spotify"));
    expect(screen.getByLabelText("Kod")).toBeTruthy();
    expect(everything()).not.toMatch(secrets);
  });

  it("stay closed when somebody leaves before the code is checked", async () => {
    await renderApp("/settings/spotify");
    let release = () => {};
    const write = jest
      .spyOn(storage, "writeSpotify")
      .mockImplementationOnce(
        () => new Promise<void>((resolve) => (release = resolve)),
      );
    await enter(code);
    expect(write).toHaveBeenCalled();
    await act(async () => router.dismissTo("/"));
    await act(async () => router.push("/settings/spotify"));
    await act(async () => release());
    await flush();
    expect(screen.getByLabelText("Kod")).toBeTruthy();
    expect(everything()).not.toMatch(secrets);
  });

  it("ask again after a while", async () => {
    await renderApp("/settings/spotify");
    await enter(code);
    await wait(LOCK_TIME);
    expect(screen.getByLabelText("Kod")).toBeTruthy();
    expect(everything()).not.toMatch(secrets);
  });

  it("stay open for as long as somebody touches them", async () => {
    await renderApp("/settings/spotify");
    await enter(code);
    await wait(LOCK_TIME - 1000);
    const { onStartShouldSetResponderCapture } =
      screen.getByTestId("spotify-settings").props;
    await act(async () => onStartShouldSetResponderCapture());
    await wait(LOCK_TIME - 1000);
    expect(screen.getByText("Ada")).toBeTruthy();
  });

  it("forget the code with the last account", async () => {
    await renderApp("/settings/spotify");
    await enter(code);
    await fireEvent.press(screen.getByText("Ada"));
    await press("Koppla bort Ada");
    await press("Ja, ta bort");
    await flush();
    expect(await saved()).toEqual({
      appId: APP_ID,
      accounts: [],
      activeId: null,
    });
  });
});
