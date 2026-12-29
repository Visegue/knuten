import { SPOTIFY_HOME } from "./playback";
import type { ListedPlaylist } from "./playlists";

/**
 * The tracks that an account has liked. Spotify does not count them as a
 * playlist, but starts them in the same way. The address is not documented, and
 * holds the account's ID, so never log it.
 */
export const likedSongsOf = (accountId: string): ListedPlaylist => ({
  uri: `spotify:user:${encodeURIComponent(accountId)}:collection`,
  name: "Gillade låtar",
  owner: null,
  artwork: null,
  link: `${SPOTIFY_HOME}collection/tracks`,
  position: 0,
});

export const isLikedSongs = (uri: string): boolean =>
  /^spotify:user:[^:]+:collection$/.test(uri);
