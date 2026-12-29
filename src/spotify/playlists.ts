import { chooseArtwork } from "./artwork";
import { asFields, asList, asText } from "./fields";
import { getPersonal, SpotifyError } from "./spotify-login";
import { isLikedSongs } from "./liked-songs";
import { linkOf, subtitleOf } from "./playback";

/** Kept only while it is shown. */
export type Playlist = {
  /** What Spotify starts. */
  uri: string;
  name: string;
  owner: string | null;
  artwork: string | null;
  link: string;
};

/** With its place among the account's playlists, counted from 0. */
export type ListedPlaylist = Playlist & { position: number };

export type PlaylistPage = {
  playlists: Playlist[];
  hasMore: boolean;
  /** How many there are in all, if Spotify says so. */
  total: number | null;
};

/** Spotify's design rules allow at most this many in one set. */
export const PAGE_SIZE = 20;

/**
 * Where a page of the playlists starts, counted from 0. The first page has one
 * less, since the liked songs come first.
 */
export const firstOnPage = (page: number): number =>
  Math.max(0, page * PAGE_SIZE - 1);

export function parsePlaylists(body: unknown): PlaylistPage {
  const { items, next, total } = asFields(body);
  const playlists = asList(items).flatMap((item) => {
    const uri = asText(item.uri);
    // Spotify can leave gaps for playlists that are not available.
    if (!uri?.startsWith("spotify:")) return [];
    return {
      uri,
      name: asText(item.name) ?? "Spellista utan namn",
      owner: asText(asFields(item.owner).display_name),
      artwork: chooseArtwork(item.images),
      link: linkOf(item),
    };
  });
  return {
    playlists,
    hasMore: asText(next) !== null,
    total: typeof total === "number" ? total : null,
  };
}

/** Reads one page of the playlists that the account has made or saved. */
export async function requestPlaylists(
  accessToken: string,
  page: number,
  signal?: AbortSignal,
): Promise<PlaylistPage> {
  const offset = firstOnPage(page);
  const query = `limit=${firstOnPage(page + 1) - offset}&offset=${offset}`;
  return parsePlaylists(
    await getPersonal(`me/playlists?${query}`, accessToken, signal),
  );
}

/** A track or an episode in a playlist. Kept only while it is shown. */
export type Track = {
  /** Its place in the whole list, counted from 0. */
  position: number;
  title: string;
  /** The artists, or the name of the podcast. */
  subtitle: string | null;
  link: string;
  /** In milliseconds. */
  duration: number | null;
  isPlayable: boolean;
};

export type TrackPage = {
  /** Only those that Spotify describes. */
  tracks: Track[];
  /** Whether Spotify sent nothing at all, not even gaps. */
  isEmpty: boolean;
  hasMore: boolean;
  /** How many there are in all, if Spotify says so. */
  total: number | null;
};

/** `page` is the one that was asked for, counted from 0. */
export function parseTracks(body: unknown, page: number): TrackPage {
  const { items, next, total } = asFields(body);
  const entries = asList(items);
  const tracks = entries.flatMap((entry, index) => {
    // Spotify has renamed it, and can still use the older name.
    const item = asFields(entry.item ?? entry.track);
    const title = asText(item.name);
    // Spotify leaves gaps for what is no longer available.
    if (!title) return [];
    const { duration_ms: duration } = item;
    const isRestricted = asText(asFields(item.restrictions).reason) !== null;
    return {
      position: page * PAGE_SIZE + index,
      title,
      subtitle: subtitleOf(item),
      link: linkOf(item),
      duration: typeof duration === "number" ? duration : null,
      isPlayable: item.is_playable !== false && !isRestricted,
    };
  });
  return {
    tracks,
    isEmpty: entries.length === 0,
    hasMore: asText(next) !== null,
    total: typeof total === "number" ? total : null,
  };
}

/**
 * Reads one page of the tracks that the account has liked. Logins from before
 * Knuten showed them do not allow it.
 */
async function requestLikedSongs(
  accessToken: string,
  page: number,
  signal: AbortSignal,
): Promise<TrackPage> {
  const query = new URLSearchParams({
    limit: String(PAGE_SIZE),
    offset: String(page * PAGE_SIZE),
    market: "from_token",
  });
  try {
    return parseTracks(
      await getPersonal(`me/tracks?${query}`, accessToken, signal),
      page,
    );
  } catch (caught) {
    if (!(caught instanceof SpotifyError)) throw caught;
    const { problem } = caught;
    if (problem !== "not-listed") throw caught;
    throw new SpotifyError("not-permitted", { status: 403 });
  }
}

/** Reads one page of what a playlist or the liked songs hold. */
export async function requestTracks(
  accessToken: string,
  uri: string,
  page: number,
  signal: AbortSignal,
): Promise<TrackPage> {
  if (isLikedSongs(uri)) return requestLikedSongs(accessToken, page, signal);
  const id = encodeURIComponent(uri.split(":").at(-1) ?? "");
  const query = new URLSearchParams({
    limit: String(PAGE_SIZE),
    offset: String(page * PAGE_SIZE),
    additional_types: "track,episode",
    // Spotify only tells what can be played when it is asked about a market.
    market: "from_token",
  });
  try {
    return parseTracks(
      await getPersonal(`playlists/${id}/items?${query}`, accessToken, signal),
      page,
    );
  } catch (caught) {
    if (!(caught instanceof SpotifyError)) throw caught;
    const { problem, facts } = caught;
    // Spotify keeps some lists to itself, such as the ones it makes.
    if (problem !== "not-listed" && facts.status !== 404) throw caught;
    throw new SpotifyError("unreadable", { status: facts.status });
  }
}

/** The most that Spotify gives at a time. None of these are shown. */
const CHECK_SIZE = 50;

/**
 * Whether the account still has a playlist. Looks first around `position`,
 * where it was last seen, and then through the rest in case it has moved.
 */
export async function isListed(
  accessToken: string,
  uri: string,
  position: number,
  signal: AbortSignal,
): Promise<boolean> {
  const look = async (part: number) => {
    const query = `limit=${CHECK_SIZE}&offset=${part * CHECK_SIZE}`;
    const { playlists, total } = parsePlaylists(
      await getPersonal(`me/playlists?${query}`, accessToken, signal),
    );
    return { isHere: playlists.some((other) => other.uri === uri), total };
  };
  const likely = Math.floor(position / CHECK_SIZE);
  const { isHere, total } = await look(likely);
  if (isHere) return true;
  if (total === null) throw new SpotifyError("failed");
  for (let part = 0; part * CHECK_SIZE < total; part += 1) {
    // Most accounts have few parts, and the first ones can be enough.
    // oxlint-disable-next-line no-await-in-loop
    if (part !== likely && (await look(part)).isHere) return true;
  }
  return false;
}
