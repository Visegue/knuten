import { chooseArtwork } from "./artwork";
import { parseDevice, type PlaybackDevice } from "./devices";
import { asFields, asList, asText } from "./fields";
import type { Track } from "./playlists";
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
  /** Tells tracks apart. Opening it can restart the track without its list. */
  link: string;
  /** Opens the playlist or album it comes from, or only Spotify. */
  contextLink: string;
  isPlaying: boolean;
  /** Where it plays, or would play if it went on. */
  device: PlaybackDevice | null;
  /** Whether Spotify allows pausing what plays, or playing what is paused. */
  canToggle: boolean;
  canSkipNext: boolean;
  canSkipPrevious: boolean;
  canSeek: boolean;
  /** The playlist or album it comes from, as Spotify names it. */
  context: string | null;
  /** How much had been played at `readAt`, in milliseconds. */
  position: number | null;
  readAt: number;
  /** In milliseconds. */
  duration: number | null;
};

export type Command =
  | { type: "play" | "pause" | "next" | "previous" }
  /** Goes to a place in what plays, in milliseconds. */
  | { type: "seek"; position: number }
  /** Moves the music without starting or pausing it. */
  | { type: "move"; device: PlaybackDevice }
  /** Starts the music on a device when it does not play anywhere. */
  | { type: "start"; device: PlaybackDevice }
  /** Starts a playlist, where the account plays unless a device is named. */
  | {
      type: "playlist";
      uri: string;
      name: string;
      /** The one to start from. Otherwise Spotify chooses. */
      track?: Track;
      /** Where it was seen among the account's playlists, counted from 0. */
      position: number;
      device?: PlaybackDevice;
    }
  | { type: "volume"; device: PlaybackDevice; percent: number };

export type PlaylistCommand = Extract<Command, { type: "playlist" }>;

export const SPOTIFY_HOME = "https://open.spotify.com/";

/** Where to find something in Spotify, or the start page if it has no address. */
export function linkOf(content: Record<string, unknown>): string {
  const link = asText(asFields(content.external_urls).spotify);
  return link?.startsWith(SPOTIFY_HOME) ? link : SPOTIFY_HOME;
}

/** The artists of a track, or the name of the podcast or the book. */
export function subtitleOf(item: Record<string, unknown>): string | null {
  const artists = asList(item.artists).flatMap(
    ({ name }) => asText(name) ?? [],
  );
  return (
    artists.join(", ") || asText(asFields(item.show ?? item.audiobook).name)
  );
}

/**
 * Whether this is the track that plays. Local files share a link, and Spotify
 * can replace a track with another copy of it, which has a link of its own.
 */
export const isSameTrack = (
  track: Pick<Playback, "title" | "subtitle">,
  playback: Playback,
): boolean =>
  track.title === playback.title && track.subtitle === playback.subtitle;

/** Reads Spotify's answer, or returns null when nothing is playing. */
export function parsePlayback(
  body: unknown,
  readAt = Date.now(),
): Playback | null {
  const answer = asFields(body);
  const isPlaying = answer.is_playing === true;
  const item = asFields(answer.item);
  const title = asText(item.name);
  if (!title && !isPlaying) return null;

  // A track has artists and an album, an episode a show, a chapter a book.
  const album = asFields(item.album);
  const show = asFields(item.show ?? item.audiobook);
  const context = asFields(answer.context);
  const { duration_ms: duration } = item;
  const { progress_ms: progress } = answer;
  const device = answer.device ? parseDevice(answer.device) : null;
  const disallows = asFields(asFields(answer.actions).disallows);
  const isControllable = device?.isControllable !== false;
  const kind = answer.currently_playing_type === "ad" ? "ad" : "unknown";
  return {
    kind: title ? "described" : kind,
    title: title ?? "",
    subtitle: subtitleOf(item),
    artwork: chooseArtwork(item.images, album.images, show.images),
    link: linkOf(item),
    contextLink: linkOf(context),
    isPlaying,
    device,
    canToggle:
      isControllable && disallows[isPlaying ? "pausing" : "resuming"] !== true,
    canSkipNext: isControllable && disallows.skipping_next !== true,
    canSkipPrevious: isControllable && disallows.skipping_prev !== true,
    canSeek: isControllable && disallows.seeking !== true,
    context: asText(context.uri),
    position: typeof progress === "number" ? progress : null,
    readAt,
    duration: typeof duration === "number" ? duration : null,
  };
}

/** Counts on from the last answer, since Spotify is only asked now and then. */
export function positionAt(playback: Playback, now: number): number | null {
  const { position, readAt, isPlaying, duration } = playback;
  if (position === null || !isPlaying) return position;
  const counted = position + Math.max(0, now - readAt);
  return duration === null ? counted : Math.min(counted, duration);
}

/** Going back this early leads to the track before, and later to the start. */
const START_OF_TRACK = 3000;

/** What going back means right now, as in other music players. */
export function goBack(playback: Playback, now: number): Command {
  const { canSeek, canSkipPrevious } = playback;
  const isAtStart = (positionAt(playback, now) ?? 0) <= START_OF_TRACK;
  return canSeek && (!isAtStart || !canSkipPrevious)
    ? { type: "seek", position: 0 }
    : { type: "previous" };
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
  command: Command,
): SpotifyError {
  const { reason } = asFields(body?.error);
  if (status === 401) return new SpotifyError("expired");
  // The device was there when the list was fetched.
  if (status === 404 && "device" in command && command.device) {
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
      throw commandError(answer, command);
    }
  };
  switch (command.type) {
    case "play":
    case "pause":
      return send("PUT", `me/player/${command.type}`);
    case "next":
    case "previous":
      return send("POST", `me/player/${command.type}`);
    case "seek":
      return send("PUT", `me/player/seek?position_ms=${command.position}`);
    case "move":
      // Without "play", what is paused stays paused.
      return send("PUT", "me/player", { device_ids: [command.device.id] });
    case "start": {
      const query = new URLSearchParams({ device_id: command.device.id ?? "" });
      return send("PUT", `me/player/play?${query}`);
    }
    case "playlist": {
      const { uri, track, device } = command;
      const query = device?.id
        ? `?${new URLSearchParams({ device_id: device.id })}`
        : "";
      return send("PUT", `me/player/play${query}`, {
        context_uri: uri,
        // By place, since a list can hold the same track twice.
        ...(track && { offset: { position: track.position } }),
      });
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
