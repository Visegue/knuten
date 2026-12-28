import { fireEvent, screen } from "@testing-library/react-native";
import { Dimensions, Linking } from "react-native";

import { LARGE_TIME } from "@/components/player";
import { errorLog } from "@/diagnostics/report-error";
import { readSpotify, writeSpotify } from "@/settings/device-storage";
import { fakeAppState } from "@/test-support/app-state";
import {
  button,
  commands,
  paused,
  push,
  refuse,
  renderApp as renderPlayer,
  wait,
} from "@/test-support/player-app";
import {
  answers,
  connected,
  fakeSpotify,
  flush,
  holdBack,
  kitchen,
  laptop,
  livingRoom,
  playing,
  press,
  requests,
} from "@/test-support/spotify";

jest.mock("@/settings/device-storage", () =>
  jest.requireActual("@/settings/device-storage.web"),
);

const preferredDevice = {
  id: "vardagsrummet",
  name: "Vardagsrummet",
  kind: "tv",
};
const nothing = { status: 204, body: "" };
const saved = async () => JSON.parse((await readSpotify())!);
const asked = (path: string) =>
  requests.filter(({ url }) => new URL(url).pathname.endsWith(path)).length;
/** The row of a device, whatever is said about it. */
const row = (name: string) =>
  screen.getByRole("button", { name: new RegExp(`^${name}\\.`) });
const choose = async (name: string) => {
  await fireEvent.press(row(name));
  await flush();
};
const lastUrl = () => new URL(requests.at(-1)!.url);
const touch = () =>
  fireEvent(screen.getByTestId("player"), "startShouldSetResponderCapture");
const isLarge = () => screen.queryByLabelText("Mindre spelare") !== null;

/** Opens the devices too, if the player is large. */
const renderApp = async () => {
  await renderPlayer();
  if (isLarge()) await push("Enheter");
};

const start = (changes: object = {}) =>
  writeSpotify(
    JSON.stringify({ ...connected, playerSize: "large", ...changes }),
  );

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

describe("the size", () => {
  it("changes between large, mini and hidden without asking again", async () => {
    await start({ playerSize: "mini" });
    await renderApp();
    expect(isLarge()).toBe(false);
    expect(asked("/devices")).toBe(0);
    await push("Större spelare");
    expect(isLarge()).toBe(true);
    expect(screen.getByText("Fredagsmys")).toBeTruthy();
    expect((await saved()).playerSize).toBe("large");
    // The music is still known.
    expect(asked("/player")).toBe(1);
    await push("Mindre spelare");
    expect(isLarge()).toBe(false);
    await push("Större spelare");
    await push("Dölj spelaren");
    expect(screen.getByText("Visa spelaren")).toBeTruthy();
  });

  it("becomes mini two minutes after the last touch", async () => {
    await renderApp();
    await wait(LARGE_TIME - 1000);
    await touch();
    await wait(LARGE_TIME - 1000);
    expect(isLarge()).toBe(true);
    await wait(1000);
    expect(isLarge()).toBe(false);
    expect(screen.getByText("Regn på taket")).toBeTruthy();
    expect((await saved()).playerSize).toBe("mini");
  });

  it("covers the calendar on a phone", async () => {
    const size = { fontScale: 1, scale: 2 };
    jest
      .spyOn(Dimensions, "get")
      .mockReturnValue({ ...size, height: 800, width: 390 });
    await renderApp();
    expect(screen.queryByLabelText("Inställningar")).toBeNull();
    expect(row("Köket")).toBeTruthy();
    await push("Mindre spelare");
    expect(screen.getByLabelText("Inställningar")).toBeTruthy();
  });

  it("leaves the calendar in sight on the panel", async () => {
    await renderApp();
    expect(screen.getByLabelText("Inställningar")).toBeTruthy();
  });
});

describe("the playback devices", () => {
  it("are listed with kind and what happens on them", async () => {
    await renderApp();
    expect(row("Köket")).toHaveAccessibleName("Köket. Högtalare. Spelas här");
    expect(row("Köket")).toBeSelected();
    expect(screen.getByText("Högtalare · Spelas här")).toBeTruthy();
    expect(row("Vardagsrummet")).toHaveAccessibleName("Vardagsrummet. Tv");
    expect(row("Vardagsrummet")).toBeEnabled();
    expect(row("Datorn")).toBeDisabled();
    expect(
      screen.getByText("Dator · Spotify låter inte Knuten styra den"),
    ).toBeTruthy();
  });

  it("take over the music where it is, playing or paused", async () => {
    answers.player = { body: paused };
    await renderApp();
    await choose("Vardagsrummet");
    expect(requests.at(-1)).toMatchObject({
      method: "PUT",
      json: { device_ids: ["vardagsrummet"] },
    });
    // Nothing tells Spotify to play.
    expect(requests.at(-1)!.json).toEqual({ device_ids: ["vardagsrummet"] });
    expect(row("Vardagsrummet")).toHaveAccessibleName(
      "Vardagsrummet. Tv. Pausad här",
    );
    expect(screen.getByText("Ada · Pausad på Vardagsrummet")).toBeTruthy();
    // Spotify still names the other one.
    await wait(300);
    expect(row("Vardagsrummet")).toBeSelected();
    answers.player = { body: { ...paused, device: livingRoom } };
    await wait(700);
    expect(row("Vardagsrummet")).toBeSelected();
    expect(row("Köket")).not.toBeSelected();
  });

  it("say so when they are gone, and are fetched again", async () => {
    answers.move = refuse(404, "NO_ACTIVE_DEVICE");
    await renderApp();
    answers.devices = { body: { devices: [kitchen] } };
    await choose("Vardagsrummet");
    expect(
      screen.getByText(/^Vardagsrummet är inte tillgänglig just nu/),
    ).toBeTruthy();
    expect(asked("/devices")).toBe(2);
    expect(screen.queryByText("Vardagsrummet")).toBeNull();
    expect(row("Köket")).toBeSelected();
  });

  it("are fetched when shown again and on request", async () => {
    const changeAppState = fakeAppState();
    await renderApp();
    expect(asked("/devices")).toBe(1);
    await press("Uppdatera");
    expect(asked("/devices")).toBe(2);
    await push("Mindre spelare");
    await push("Större spelare");
    expect(asked("/devices")).toBe(3);
    await changeAppState("background");
    expect(screen.queryByText("Vardagsrummet")).toBeNull();
    await changeAppState("active");
    expect(asked("/devices")).toBe(4);
  });

  it("are fetched again every half minute while they are shown", async () => {
    const changeAppState = fakeAppState();
    await renderApp();
    answers.devices = { body: { devices: [kitchen] } };
    await wait(29_999);
    expect(asked("/devices")).toBe(1);
    await wait(1);
    expect(asked("/devices")).toBe(2);
    expect(screen.queryByText("Vardagsrummet")).toBeNull();

    // One failure does not take them away.
    answers.devices = { status: 502, body: "" };
    await wait(30_000);
    expect(row("Köket")).toBeSelected();
    expect(screen.queryByText("Spotify har problem just nu.")).toBeNull();
    answers.devices = { body: { devices: [kitchen, livingRoom] } };
    await wait(30_000);
    expect(row("Vardagsrummet")).toBeTruthy();
    expect(asked("/devices")).toBe(4);

    await changeAppState("background");
    await wait(60_000);
    expect(asked("/devices")).toBe(4);
  });

  it("are not fetched again while the playlists are shown", async () => {
    await renderApp();
    await press("Spellistor");
    await wait(60_000);
    expect(asked("/devices")).toBe(1);
  });

  it.each([
    ["Tablet", /Öppna Spotify på den, eller välj en annan/, true],
    ["Smartphone", /Öppna Spotify på den, eller/, true],
    ["Computer", /Öppna Spotify på den, eller/, false],
    ["Speaker", /Kontrollera att den är på, eller/, false],
  ])("say how a %s can be found again", async (type, advice, canOpen) => {
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue();
    openURL.mockClear();
    const device = { ...livingRoom, type };
    answers.devices = { body: { devices: [kitchen, device] } };
    answers.move = refuse(404);
    await renderApp();
    await choose("Vardagsrummet");
    expect(screen.getByText(advice)).toBeTruthy();
    expect(screen.queryAllByText("Öppna Spotify här")).toHaveLength(
      canOpen ? 1 : 0,
    );
  });

  it("open Spotify here for a tablet, or tell that it is missing", async () => {
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue();
    const device = { ...livingRoom, type: "Tablet" };
    answers.devices = { body: { devices: [kitchen, device] } };
    answers.move = refuse(404);
    await renderApp();
    await choose("Vardagsrummet");
    await press("Öppna Spotify här");
    expect(openURL).toHaveBeenLastCalledWith("spotify:");
    openURL.mockRejectedValue(new Error("no app"));
    await press("Öppna Spotify här");
    expect(screen.getByText(/inte installerad/)).toBeTruthy();
  });

  it("explain how to be found when there are none", async () => {
    answers.devices = { body: { devices: [] } };
    await renderApp();
    expect(screen.getByText(/Spotify hittar inga enheter/)).toBeTruthy();
  });

  it("tell when they cannot be fetched", async () => {
    answers.devices = { status: 502, body: "" };
    await renderApp();
    expect(screen.getByText("Spotify har problem just nu.")).toBeTruthy();
    expect(errorLog.getEntries()).toMatchObject([{ step: "fetch-devices" }]);
    answers.devices = { body: { devices: [kitchen] } };
    await press("Uppdatera");
    expect(row("Köket")).toBeSelected();
    expect(screen.queryByText("Spotify har problem just nu.")).toBeNull();
  });

  it("cannot be chosen without an ID", async () => {
    const nameless = { ...livingRoom, id: null, type: "Fridge" };
    answers.devices = { body: { devices: [nameless] } };
    await renderApp();
    expect(row("Vardagsrummet")).toBeDisabled();
    expect(screen.getByText(/^Annan enhet · /)).toBeTruthy();
    expect(screen.queryByLabelText("Förvald enhet: Vardagsrummet")).toBeNull();
  });

  it("are fetched again when Spotify allows it", async () => {
    answers.devices = {
      status: 429,
      body: {},
      headers: { "Retry-After": "20" },
    };
    await renderApp();
    expect(screen.getByText(/Försöker igen/)).toBeTruthy();
    answers.devices = { body: { devices: [kitchen] } };
    await wait(20_000);
    expect(row("Köket")).toBeTruthy();
    expect(asked("/devices")).toBe(2);
  });

  it("can be woken up when Spotify remembers music on one", async () => {
    const device = { ...kitchen, is_active: false };
    answers.player = { body: { ...paused, device } };
    answers.devices = { body: { devices: [device] } };
    await renderApp();
    expect(row("Köket")).toBeEnabled();
    await choose("Köket");
    expect(commands()).toEqual(["PUT play"]);
    expect(lastUrl().searchParams.get("device_id")).toBe("koket");
    expect(row("Köket")).toBeDisabled();
  });

  it("can be woken up when Spotify contradicts itself", async () => {
    await start({
      preferredDevice: { ...preferredDevice, name: "Borta", id: "x" },
    });
    answers.player = { body: paused };
    answers.play = refuse(404, "NO_ACTIVE_DEVICE");
    answers.devices = { body: { devices: [kitchen] } };
    await renderApp();
    expect(row("Köket")).toBeDisabled();
    await push("Spela");
    expect(row("Köket")).toBeEnabled();
  });

  it("start the music when it does not play anywhere", async () => {
    answers.player = nothing;
    await renderApp();
    await choose("Vardagsrummet");
    expect(commands()).toEqual(["PUT play"]);
    expect(lastUrl().searchParams.get("device_id")).toBe("vardagsrummet");
    answers.player = { body: { ...playing, device: livingRoom } };
    await wait(300);
    expect(row("Vardagsrummet")).toBeSelected();
  });
});

describe("the preferred device", () => {
  it("is saved, shown and removed", async () => {
    await renderApp();
    await push("Förvald enhet: Vardagsrummet");
    expect((await saved()).preferredDevice).toEqual({
      ...preferredDevice,
      accountId: "ada",
    });
    expect(screen.getByText("Tv · Förvald")).toBeTruthy();
    expect(button("Förvald enhet: Vardagsrummet")).toBeChecked();
    // Choosing it moves nothing.
    expect(commands()).toEqual([]);
    await push("Förvald enhet: Vardagsrummet");
    expect((await saved()).preferredDevice).toBeNull();
  });

  it("is used when the account plays nowhere", async () => {
    await start({ playerSize: "mini", preferredDevice });
    answers.player = nothing;
    answers.play = refuse(404, "NO_ACTIVE_DEVICE");
    await renderApp();
    // Spotify accepts it once a device is named.
    const answer = jest.mocked(globalThis.fetch).getMockImplementation()!;
    jest.mocked(globalThis.fetch).mockImplementation((input, init) => {
      if (String(input).includes("device_id=")) {
        answers.play = nothing;
        answers.player = { body: { ...playing, device: livingRoom } };
      }
      return answer(input, init);
    });
    await press("Spela");
    await wait(300);
    expect(commands()).toEqual(["PUT play", "PUT play"]);
    expect(screen.getByText("Ada · Spelas på Vardagsrummet")).toBeTruthy();
  });

  it("is left alone while the account plays somewhere", async () => {
    await start({ preferredDevice });
    answers.player = { body: paused };
    await renderApp();
    await push("Spela");
    expect(commands()).toEqual(["PUT play"]);
    expect(lastUrl().search).toBe("");
  });

  it("is found by its name when Spotify has changed its ID", async () => {
    await start({ preferredDevice: { ...preferredDevice, id: "gammalt" } });
    answers.player = nothing;
    answers.play = refuse(404);
    await renderApp();
    expect(screen.getByText("Tv · Förvald")).toBeTruthy();
    await press("Spela");
    const urls = requests.map(({ url }) => url);
    expect(urls.some((url) => url.endsWith("device_id=vardagsrummet"))).toBe(
      true,
    );
  });

  it("leads to the others when it is not available", async () => {
    await start({ playerSize: "mini", preferredDevice });
    answers.player = nothing;
    answers.play = refuse(404);
    answers.devices = { body: { devices: [kitchen, laptop] } };
    await renderApp();
    await press("Spela");
    expect(
      screen.getByText(/^Den förvalda enheten är inte tillgänglig/),
    ).toBeTruthy();
    expect(commands()).toEqual(["PUT play"]);
    await press("Välj en annan enhet");
    expect(isLarge()).toBe(true);
    expect(
      screen.getByText(/^Vardagsrummet är förvald men inte tillgänglig/),
    ).toBeTruthy();
    expect(row("Köket")).toBeEnabled();
  });
});

describe("the volume", () => {
  const at = (volume_percent: number, type = "Speaker") => ({
    body: { ...playing, device: { ...kitchen, type, volume_percent } },
  });
  const percents = () =>
    requests
      .filter(({ url }) => url.includes("/volume"))
      .map(({ url }) =>
        Number(new URL(url).searchParams.get("volume_percent")),
      );

  const settle = async () => {
    await wait(300);
    await wait(700);
    await wait(1500);
  };
  const write = async (text: string) => {
    await fireEvent.press(screen.getByLabelText(/^Volym \d+ procent$/));
    await fireEvent.changeText(screen.getByLabelText(/^Volym på/), text);
    await fireEvent.press(screen.getByText("Ställ in"));
    await flush();
  };

  it("changes in steps and only sends the last of several", async () => {
    await renderApp();
    expect(screen.getByText("40 %")).toBeTruthy();
    const release = holdBack("/volume");
    await push("Höj volymen");
    await push("Höj volymen");
    await push("Höj volymen");
    expect(screen.getByText("46 %")).toBeTruthy();
    await release();
    await release();
    expect(percents()).toEqual([42, 46]);
    // The speaker rounds it.
    answers.player = {
      body: { ...playing, device: { ...kitchen, volume_percent: 45 } },
    };
    await settle();
    expect(screen.getByText("45 %")).toBeTruthy();
    await push("Sänk volymen");
    expect(screen.getByText("43 %")).toBeTruthy();
  });

  it("is not fooled by an answer from between two steps", async () => {
    await renderApp();
    await push("Höj volymen");
    await push("Höj volymen");
    await push("Höj volymen");
    answers.player = at(42);
    await wait(300);
    expect(screen.getByText("46 %")).toBeTruthy();
    await push("Höj volymen");
    expect(percents().at(-1)).toBe(48);
  });

  it("does not jump back up when it has been lowered elsewhere", async () => {
    answers.player = at(20);
    await renderApp();
    await write("60");
    answers.player = at(60);
    await settle();
    answers.player = at(20);
    await wait(10_000);
    expect(screen.getByText("20 %")).toBeTruthy();
    await push("Höj volymen");
    expect(percents()).toEqual([60, 22]);
  });

  it("does not jump to a volume that was never sent", async () => {
    answers.player = at(20);
    answers.next = refuse(403);
    await renderApp();
    const release = holdBack("/next");
    await push("Nästa låt");
    await write("60");
    await release();
    expect(screen.getByText("20 %")).toBeTruthy();
    await push("Höj volymen");
    expect(percents()).toEqual([22]);
  });

  it("forgets small steps after a while", async () => {
    answers.player = at(20);
    await renderApp();
    await push("Höj volymen");
    await push("Höj volymen");
    await push("Höj volymen");
    answers.player = at(26);
    await settle();
    answers.player = at(20);
    await wait(10_000);
    await push("Höj volymen");
    expect(percents().at(-1)).toBe(22);
  });

  it("never changes more than ten percent at a press", async () => {
    answers.player = at(40);
    await renderApp();
    for (let press = 0; press < 6; press += 1) {
      // oxlint-disable-next-line no-await-in-loop
      await push("Höj volymen");
      // oxlint-disable-next-line no-await-in-loop
      await settle();
    }
    expect(percents()).toEqual([42, 44, 46, 48, 50, 42]);
  });

  it.each([
    ["Speaker", 2],
    ["AVR", 2],
    ["TV", 2],
    ["CastAudio", 2],
    ["CastVideo", 2],
    ["Computer", 10],
    ["Smartphone", 10],
  ])("changes on a %s by %i percent", async (type, step) => {
    answers.player = at(40, type);
    await renderApp();
    await push("Höj volymen");
    expect(percents()).toEqual([40 + step]);
  });

  it("does not get stuck on a speaker with coarse steps", async () => {
    answers.player = at(40);
    await renderApp();
    await push("Höj volymen");
    await settle();
    // It was rounded away.
    expect(screen.getByText("40 %")).toBeTruthy();
    await push("Höj volymen");
    await settle();
    await push("Höj volymen");
    expect(percents()).toEqual([42, 44, 46]);
    answers.player = at(45);
    await settle();
    expect(screen.getByText("45 %")).toBeTruthy();
    // It moves both ways from there.
    await push("Höj volymen");
    await settle();
    await push("Sänk volymen");
    expect(percents().slice(3)).toEqual([47, 43]);
  });

  it("does not add up steps that Spotify refused", async () => {
    answers.volume = refuse(502);
    await renderApp();
    await push("Höj volymen");
    await push("Höj volymen");
    expect(percents()).toEqual([42, 42]);
  });

  it("follows the finger and only sends where it was lifted", async () => {
    await renderApp();
    const slide = async (event: string, value: number) => {
      const slider = screen.getByTestId("Volym", {
        includeHiddenElements: true,
      });
      await fireEvent(slider, event, { nativeEvent: { value } });
      await flush();
    };
    await slide("rNCSliderSlidingStart", 40);
    await slide("rNCSliderValueChange", 33);
    await slide("rNCSliderValueChange", 21);
    expect(screen.getByText("21 %")).toBeTruthy();
    expect(percents()).toEqual([]);
    await slide("rNCSliderSlidingComplete", 21);
    expect(percents()).toEqual([21]);
    expect(screen.getByText("21 %")).toBeTruthy();
  });

  it("can be read and changed with VoiceOver", async () => {
    await renderApp();
    const volume = screen.getByRole("adjustable", { name: "Volym" });
    expect(volume.props.accessibilityValue).toEqual({ text: "40 procent" });
    await fireEvent(volume, "accessibilityAction", {
      nativeEvent: { actionName: "decrement" },
    });
    expect(percents()).toEqual([38]);
  });

  it("can be written", async () => {
    await renderApp();
    const field = () => screen.getByLabelText("Volym på Köket, 0–100 %");
    await push("Volym 40 procent");
    for (const wrong of ["", "101", "1,5"]) {
      // oxlint-disable-next-line no-await-in-loop
      await fireEvent.changeText(field(), wrong);
      // oxlint-disable-next-line no-await-in-loop
      await press("Ställ in");
      expect(screen.getByText("Skriv ett tal från 0 till 100.")).toBeTruthy();
    }
    expect(percents()).toEqual([]);
    await fireEvent.changeText(field(), "7");
    await press("Ställ in");
    expect(percents()).toEqual([7]);
    expect(screen.queryByText("Ställ in")).toBeNull();
    expect(screen.getByText("7 %")).toBeTruthy();

    await push("Volym 7 procent");
    await press("Avbryt");
    expect(screen.queryByText("Ställ in")).toBeNull();
    expect(percents()).toEqual([7]);
  });

  it("waits for a small step too", async () => {
    const device = { ...kitchen, volume_percent: 97 };
    answers.player = { body: { ...playing, device } };
    await renderApp();
    await push("Höj volymen");
    await wait(300);
    expect(screen.getByText("99 %")).toBeTruthy();
  });

  it("goes to the device it was meant for", async () => {
    await renderApp();
    const release = holdBack("/pause");
    await push("Pausa");
    await choose("Vardagsrummet");
    await push("Höj volymen");
    await choose("Köket");
    await release();
    const sent = requests.find(({ url }) => url.includes("/volume"))!;
    expect(new URL(sent.url).search).toBe(
      "?volume_percent=22&device_id=vardagsrummet",
    );
  });

  it("goes back when Spotify refuses", async () => {
    answers.volume = refuse(403, "VOLUME_CONTROL_DISALLOW");
    await renderApp();
    await push("Sänk volymen");
    expect(screen.getByText("40 %")).toBeTruthy();
    expect(screen.getByText(/utförde inte kommandot/)).toBeTruthy();
  });

  it.each([{ supports_volume: false }, { volume_percent: null }])(
    "is explained when it cannot be changed: %j",
    async (change) => {
      const device = { ...kitchen, ...change };
      answers.player = { body: { ...playing, device } };
      await renderApp();
      expect(screen.queryByLabelText("Höj volymen")).toBeNull();
      expect(
        screen.getByText("Volymen på Köket går inte att ändra från Knuten."),
      ).toBeTruthy();
    },
  );

  it("tells when the device has gone", async () => {
    answers.volume = refuse(404);
    await renderApp();
    await push("Sänk volymen");
    expect(screen.getByText(/^Köket är inte tillgänglig/)).toBeTruthy();
  });

  it("stops at the ends", async () => {
    const device = { ...kitchen, volume_percent: 100 };
    answers.player = { body: { ...playing, device } };
    await renderApp();
    expect(button("Höj volymen")).toBeDisabled();
    expect(button("Sänk volymen")).toBeEnabled();
  });
});

it("opens the Spotify app or tells that it is missing", async () => {
  const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue();
  await renderApp();
  await press("Öppna Spotify-appen");
  expect(openURL).toHaveBeenCalledWith("spotify:");
  expect(screen.queryByText(/inte installerad/)).toBeNull();
  openURL.mockRejectedValue(new Error("no app"));
  await press("Öppna Spotify-appen");
  expect(screen.getByText(/inte installerad/)).toBeTruthy();
  expect(errorLog.getEntries()).toEqual([]);
});
