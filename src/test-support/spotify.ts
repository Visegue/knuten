import { act, fireEvent, screen } from "@testing-library/react-native";

/** Invented. Never paste a real app ID or answer from Spotify into the tests. */
export const APP_ID = "0123456789abcdef0123456789abcdef";
const ada = {
  id: "ada",
  name: "Ada",
  refreshToken: "gammal",
  loggedInAt: "2026-01-06T07:00:00.000Z",
};
export const connected = {
  appId: APP_ID,
  accounts: [ada],
  activeId: ada.id,
  /** Only adults use the device. */
  protection: { code: null },
};
/** A second account. */
export const bo = { ...ada, id: "bo", name: "Bo", refreshToken: "bos" };

export const kitchen = {
  id: "koket",
  name: "Köket",
  type: "Speaker",
  is_active: true,
  is_restricted: false,
  supports_volume: true,
  volume_percent: 40,
};
export const livingRoom = {
  ...kitchen,
  id: "vardagsrummet",
  name: "Vardagsrummet",
  type: "TV",
  is_active: false,
  volume_percent: 20,
};
export const laptop = {
  ...kitchen,
  id: "datorn",
  name: "Datorn",
  type: "Computer",
  is_active: false,
  is_restricted: true,
};

/** An invented playlist, shaped like the ones in Spotify's documentation. */
export const playlist = (id: string, name: string) => ({
  type: "playlist",
  uri: `spotify:playlist:${id}`,
  name,
  owner: { display_name: "Ada" },
  images: [{ url: `https://mosaic.scdn.co/${id}`, width: null }],
  external_urls: { spotify: `https://open.spotify.com/playlist/${id}` },
});

/** An invented item of a playlist, shaped like the ones in the documentation. */
export const track = (id: string, name: string, changes: object = {}) => ({
  is_local: false,
  item: {
    type: "track",
    uri: `spotify:track:${id}`,
    name,
    duration_ms: 185_000,
    artists: [{ name: "Molnen" }, { name: "Åskan" }],
    external_urls: { spotify: `https://open.spotify.com/track/${id}` },
    ...changes,
  },
});

/** An invented liked track, which Spotify wraps in another way. */
export const liked = (id: string, name: string, changes: object = {}) => ({
  added_at: "2026-01-02T07:00:00Z",
  track: track(id, name, changes).item,
});

/** An invented track, shaped like the ones in Spotify's documentation. */
export const playing = {
  device: kitchen,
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
type Name =
  | "token"
  | "me"
  | "player"
  | "devices"
  | "playlists"
  | "items"
  /** The liked songs. */
  | "tracks"
  | "move"
  | "volume"
  | "play"
  | "pause"
  | "next"
  | "previous"
  | "seek";
const done: Answer = { status: 204, body: "" };
const usualAnswers = (): Record<Name, Answer> => ({
  token: { body: { access_token: "hemlig-at", refresh_token: "ny" } },
  me: { body: { id: "ada", display_name: "Ada" } },
  player: { body: playing },
  devices: { body: { devices: [kitchen, livingRoom, laptop] } },
  playlists: {
    body: {
      items: [playlist("fredag", "Fredagsmys"), playlist("regn", "Regnigt")],
      next: null,
      total: 2,
    },
  },
  items: {
    body: {
      items: [track("regn", "Regn på taket"), track("sol", "Sol i maj")],
      next: null,
      total: 2,
    },
  },
  tracks: {
    body: {
      items: [liked("vind", "Vind i håret"), liked("sol", "Sol i maj")],
      next: null,
      total: 2,
    },
  },
  move: done,
  volume: done,
  play: done,
  pause: done,
  next: done,
  previous: done,
  seek: done,
});

/** What Spotify answers, by the last part of the address, or "move". */
export const answers = usualAnswers();
/** What Spotify has been asked since `fakeSpotify()`. */
export const requests: {
  method: string;
  url: string;
  body: URLSearchParams;
  /** What was sent to the player, if anything. */
  json: unknown;
}[] = [];

const pathOf = (url: string) => new URL(url).pathname;

export const respond: typeof fetch = async (input, init) => {
  const url = String(input);
  const method = init?.method ?? "GET";
  const content = String(init?.body ?? "");
  requests.push({
    method,
    url,
    body: new URLSearchParams(content),
    json: content.startsWith("{") ? JSON.parse(content) : undefined,
  });
  const last = pathOf(url).split("/").at(-1) as Name;
  const name = last === "player" && method === "PUT" ? "move" : last;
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
