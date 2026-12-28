import { act, fireEvent, screen } from "@testing-library/react-native";

/** Invented. Never paste a real app ID or answer from Spotify into the tests. */
export const APP_ID = "0123456789abcdef0123456789abcdef";
export const connected = {
  appId: APP_ID,
  account: {
    id: "ada",
    name: "Ada",
    refreshToken: "gammal",
    loggedInAt: "2026-01-06T07:00:00.000Z",
  },
};

/** An invented track, shaped like the ones in Spotify's documentation. */
export const playing = {
  device: { name: "Köket", type: "Speaker" },
  is_playing: true,
  progress_ms: 60_000,
  currently_playing_type: "track",
  item: {
    type: "track",
    name: "Regn på taket",
    duration_ms: 200_000,
    artists: [{ name: "Molnen" }, { name: "Åskan" }],
    album: {
      images: [640, 300, 64].map((width) => ({
        url: `https://i.scdn.co/image/${width}`,
        width,
      })),
    },
    external_urls: { spotify: "https://open.spotify.com/track/regn" },
  },
};

type Answer = {
  status?: number;
  body: unknown;
  headers?: Record<string, string>;
};
type Name = "token" | "me" | "player" | "play" | "pause" | "next" | "previous";
const done: Answer = { status: 204, body: "" };
const usualAnswers = (): Record<Name, Answer> => ({
  token: { body: { access_token: "hemlig-at", refresh_token: "ny" } },
  me: { body: { id: "ada", display_name: "Ada" } },
  player: { body: playing },
  play: done,
  pause: done,
  next: done,
  previous: done,
});

/** What Spotify answers, by the last part of the address. */
export const answers = usualAnswers();
/** What Spotify has been asked since `fakeSpotify()`. */
export const requests: {
  method: string;
  url: string;
  body: URLSearchParams;
}[] = [];

const pathOf = (url: string) => new URL(url).pathname;

export const respond: typeof fetch = async (input, init) => {
  const url = String(input);
  const method = init?.method ?? "GET";
  requests.push({
    method,
    url,
    body: new URLSearchParams(String(init?.body ?? "")),
  });
  const name = pathOf(url).split("/").at(-1) as keyof typeof answers;
  const { status = 200, body, headers } = answers[name];
  // A Response with this status refuses to have a body, even an empty one.
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return new Response(status === 204 ? null : text, { status, headers });
};

/**
 * Answers every request with invented data. Call it before each test. To
 * change an answer, set `answers`; a new spy that calls `fetch` calls itself.
 */
export function fakeSpotify() {
  requests.length = 0;
  Object.assign(answers, usualAnswers());
  jest.spyOn(globalThis, "fetch").mockImplementation(respond);
}

/** Holds back the answers to requests for this address until released. */
export function holdBack(path: string) {
  const waiting: (() => void)[] = [];
  jest.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const response = await respond(input, init);
    if (pathOf(String(input)).endsWith(path)) {
      await new Promise<void>((resolve) => waiting.push(resolve));
    }
    return response;
  });
  return async () => {
    waiting.splice(0).forEach((release) => release());
    await flush();
  };
}

/** The router's test tools use fake timers, so this only waits for promises. */
export const flush = () =>
  act(async () => {
    // oxlint-disable-next-line no-await-in-loop
    for (let i = 0; i < 50; i += 1) await Promise.resolve();
  });

export const press = async (label: string) => {
  await fireEvent.press(screen.getByText(label));
  await flush();
};
