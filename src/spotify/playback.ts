import {
  SpotifyError,
  errorFrom,
  requestPersonal,
  type SpotifyAnswer,
  type SpotifyProblem,
} from "./spotify-login";

/** What the account is playing or has paused. Kept only while it is shown. */
export type Playback = {
  /** An ad or something else that Spotify does not describe has no title. */
  kind: "described" | "ad" | "unknown";
  title: string;
  /** The artists of a track, or the name of the podcast. */
  subtitle: string | null;
  artwork: string | null;
  /** Opens the content in Spotify, or only Spotify when it has no address. */
  link: string;
  isPlaying: boolean;
  /** The name of the playback device. */
  device: string | null;
  /** False for a playback device that Spotify lets nobody control. */
  isControllable: boolean;
  /** Whether Spotify allows pausing what plays, or playing what is paused. */
  canToggle: boolean;
  canSkipNext: boolean;
  canSkipPrevious: boolean;
  /** How much has been played, in milliseconds. */
  position: number | null;
  /** How much is left, in milliseconds. */
  remaining: number | null;
};

export type Command = "play" | "pause" | "next" | "previous";

export const SPOTIFY_HOME = "https://open.spotify.com/";

/** Sharp enough for the player without downloading the largest picture. */
const ARTWORK_WIDTH = 200;

type Fields = Record<string, unknown>;
const asFields = (value: unknown): Fields =>
  typeof value === "object" && value !== null ? (value as Fields) : {};
const asList = (value: unknown): Fields[] =>
  Array.isArray(value) ? value.map(asFields) : [];
const asText = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value : null;

function chooseArtwork(...sources: unknown[]): string | null {
  const images = sources.map(asList).find((list) => list.length > 0) ?? [];
  const pictures = images
    .map(({ url, width }) => ({
      url: asText(url),
      width: typeof width === "number" ? width : 0,
    }))
    .filter(({ url }) => url?.startsWith("https://"))
    // A new list, so sorting it in place is safe. Hermes lacks toSorted().
    .sort((a, b) => a.width - b.width);
  const chosen =
    pictures.find(({ width }) => width >= ARTWORK_WIDTH) ?? pictures.at(-1);
  return chosen?.url ?? null;
}

/** Reads Spotify's answer, or returns null when nothing is playing. */
export function parsePlayback(body: unknown): Playback | null {
  const answer = asFields(body);
  const isPlaying = answer.is_playing === true;
  const item = asFields(answer.item);
  const title = asText(item.name);
  if (!title && !isPlaying) return null;

  // A track has artists and an album, an episode a show, a chapter a book.
  const album = asFields(item.album);
  const show = asFields(item.show ?? item.audiobook);
  const artists = asList(item.artists).flatMap(
    ({ name }) => asText(name) ?? [],
  );
  const link = asText(asFields(item.external_urls).spotify);
  const { duration_ms: duration } = item;
  const { progress_ms: progress } = answer;
  const position = typeof progress === "number" ? progress : null;
  const device = asFields(answer.device);
  const disallows = asFields(asFields(answer.actions).disallows);
  const isControllable = device.is_restricted !== true;
  const kind = answer.currently_playing_type === "ad" ? "ad" : "unknown";
  return {
    kind: title ? "described" : kind,
    title: title ?? "",
    subtitle: artists.join(", ") || asText(show.name),
    artwork: chooseArtwork(item.images, album.images, show.images),
    link: link?.startsWith(SPOTIFY_HOME) ? link : SPOTIFY_HOME,
    isPlaying,
    device: asText(device.name),
    isControllable,
    canToggle:
      isControllable && disallows[isPlaying ? "pausing" : "resuming"] !== true,
    canSkipNext: isControllable && disallows.skipping_next !== true,
    canSkipPrevious: isControllable && disallows.skipping_prev !== true,
    position,
    remaining:
      typeof duration === "number" && position !== null
        ? Math.max(0, duration - position)
        : null,
  };
}

export async function requestPlayback(
  accessToken: string,
  signal: AbortSignal,
): Promise<Playback | null> {
  // Without additional_types, Spotify says nothing about podcasts.
  const answer = await requestPersonal(
    "me/player?additional_types=track,episode",
    accessToken,
    signal,
  );
  if (answer.status === 204) return null;
  if (answer.status === 401) throw new SpotifyError("expired");
  if (answer.status === 403) throw new SpotifyError("not-listed");
  if (answer.status !== 200) throw errorFrom(answer);
  if (!answer.body) {
    throw new SpotifyError("failed", { status: answer.status });
  }
  return parsePlayback(answer.body);
}

const methods = {
  play: "PUT",
  pause: "PUT",
  next: "POST",
  previous: "POST",
} as const satisfies Record<Command, string>;

/** Spotify's documentation leaves these reasons out, so they may change. */
const reasons = new Map<unknown, SpotifyProblem>([
  ["PREMIUM_REQUIRED", "no-premium"],
  ["NO_ACTIVE_DEVICE", "no-device"],
  ["DEVICE_NOT_CONTROLLABLE", "not-controllable"],
]);

function commandError(answer: SpotifyAnswer): SpotifyError {
  const { status, body } = answer;
  const { reason } = asFields(body?.error);
  if (status === 401) return new SpotifyError("expired");
  if (status !== 403 && status !== 404) return errorFrom(answer);
  const fallback = status === 404 ? "no-device" : "refused";
  return new SpotifyError(reasons.get(reason) ?? fallback, { status });
}

/** Spotify sends it to the playback device that the account uses. */
export async function requestCommand(
  accessToken: string,
  command: Command,
): Promise<void> {
  const answer = await requestPersonal(
    `me/player/${command}`,
    accessToken,
    undefined,
    methods[command],
  );
  if (answer.status >= 300) throw commandError(answer);
}
