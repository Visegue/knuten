import { chooseArtwork } from "./artwork";
import { asFields, asList, asText } from "./fields";
import { getPersonal } from "./spotify-login";
import { SPOTIFY_HOME } from "./playback";

/** Kept only while it is shown. */
export type Playlist = {
  /** What Spotify starts. */
  uri: string;
  name: string;
  owner: string | null;
  artwork: string | null;
  link: string;
};

export type PlaylistPage = {
  playlists: Playlist[];
  hasMore: boolean;
  /** How many there are in all, if Spotify says so. */
  total: number | null;
};

/** Spotify's design rules allow at most this many in one set. */
export const PAGE_SIZE = 20;

export function parsePlaylists(body: unknown): PlaylistPage {
  const { items, next, total } = asFields(body);
  const playlists = asList(items).flatMap((item) => {
    const uri = asText(item.uri);
    // Spotify can leave gaps for playlists that are not available.
    if (!uri?.startsWith("spotify:")) return [];
    const link = asText(asFields(item.external_urls).spotify);
    return {
      uri,
      name: asText(item.name) ?? "Spellista utan namn",
      owner: asText(asFields(item.owner).display_name),
      artwork: chooseArtwork(item.images),
      link: link?.startsWith(SPOTIFY_HOME) ? link : SPOTIFY_HOME,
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
  const query = `limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`;
  return parsePlaylists(
    await getPersonal(`me/playlists?${query}`, accessToken, signal),
  );
}
