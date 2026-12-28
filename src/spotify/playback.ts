import { parseDevice, type PlaybackDevice } from "./devices";
import { asFields, asList, asText } from "./fields";
import {
  SpotifyError,
  errorFrom,
  getPersonal,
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
  /** Where it plays, or would play if it went on. */
  device: PlaybackDevice | null;
  /** Whether Spotify allows pausing what plays, or playing what is paused. */
  canToggle: boolean;
  canSkipNext: boolean;
  canSkipPrevious: boolean;
  /** How much has been played, in milliseconds. */
  position: number | null;
  /** How much is left, in milliseconds. */
  remaining: number | null;
};

export type Command =
  | { type: "play" | "pause" | "next" | "previous" }
  /** Moves the music without starting or pausing it. */
  | { type: "move"; device: PlaybackDevice }
  /** Starts the music on a device when it does not play anywhere. */
  | { type: "start"; device: PlaybackDevice }
  | { type: "volume"; device: PlaybackDevice; percent: number };

export const SPOTIFY_HOME = "https://open.spotify.com/";

/** Sharp enough for the player without downloading the largest picture. */
const ARTWORK_WIDTH = 200;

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
  const device = answer.device ? parseDevice(answer.device) : null;
  const disallows = asFields(asFields(answer.actions).disallows);
  const isControllable = device?.isControllable !== false;
  const kind = answer.currently_playing_type === "ad" ? "ad" : "unknown";
  return {
    kind: title ? "described" : kind,
    title: title ?? "",
    subtitle: artists.join(", ") || asText(show.name),
    artwork: chooseArtwork(item.images, album.images, show.images),
    link: link?.startsWith(SPOTIFY_HOME) ? link : SPOTIFY_HOME,
    isPlaying,
    device,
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
  const body = await getPersonal(
    "me/player?additional_types=track,episode",
    accessToken,
    signal,
  );
  return body && parsePlayback(body);
}

/** Spotify's documentation leaves these reasons out, so they may change. */
const reasons = new Map<unknown, SpotifyProblem>([
  ["PREMIUM_REQUIRED", "no-premium"],
  ["NO_ACTIVE_DEVICE", "no-device"],
  ["DEVICE_NOT_CONTROLLABLE", "not-controllable"],
]);

function commandError(
  { status, body, ...answer }: SpotifyAnswer,
  isForDevice: boolean,
): SpotifyError {
  const { reason } = asFields(body?.error);
  if (status === 401) return new SpotifyError("expired");
  // The device was there when the list was fetched.
  if (status === 404 && isForDevice) {
    return new SpotifyError("device-gone", { status });
  }
  if (status !== 403 && status !== 404) {
    return errorFrom({ status, body, ...answer });
  }
  const fallback = status === 404 ? "no-device" : "refused";
  return new SpotifyError(reasons.get(reason) ?? fallback, { status });
}

/**
 * Spotify sends it to the playback device that the account uses, unless
 * another one is named.
 */
export async function requestCommand(
  accessToken: string,
  command: Command,
): Promise<void> {
  const send = async (
    method: "POST" | "PUT",
    path: string,
    content?: Record<string, unknown>,
  ) => {
    const answer = await requestPersonal(
      path,
      accessToken,
      undefined,
      method,
      content,
    );
    if (answer.status >= 300) {
      const { type } = command;
      throw commandError(answer, type === "move" || type === "start");
    }
  };
  switch (command.type) {
    case "play":
    case "pause":
      return send("PUT", `me/player/${command.type}`);
    case "next":
    case "previous":
      return send("POST", `me/player/${command.type}`);
    case "move":
      // Without "play", what is paused stays paused.
      return send("PUT", "me/player", { device_ids: [command.device.id] });
    case "start": {
      const query = new URLSearchParams({ device_id: command.device.id ?? "" });
      return send("PUT", `me/player/play?${query}`);
    }
    case "volume": {
      const { percent, device } = command;
      const query = new URLSearchParams({
        volume_percent: String(percent),
        // The music may be on its way to another device.
        ...(device.id && { device_id: device.id }),
      });
      return send("PUT", `me/player/volume?${query}`);
    }
  }
}
