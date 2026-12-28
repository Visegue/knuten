import {
  createContext,
  use,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  createActions,
  loadConnection,
  notConnected,
  type PlayerSize,
} from "./accounts";
import type { PlaybackDevice, PreferredDevice } from "./devices";
import type { Command, Playback } from "./playback";
import type { PlaylistPage } from "./playlists";
import type { SpotifyAccount } from "./spotify-login";

export type { PlayerSize };

/** What views may know. The login itself stays with `createActions`. */
export type ConnectedAccount = Pick<
  SpotifyAccount,
  "id" | "name" | "loggedInAt"
>;

type SpotifyState = {
  /** The app ID itself is never handed to the views. */
  hasAppId: boolean;
  accounts: ConnectedAccount[];
  /** The active one, which the player shows and controls. */
  account: ConnectedAccount | null;
  setActiveAccount: (id: string) => Promise<void>;
  playerSize: PlayerSize;
  setPlayerSize: (playerSize: PlayerSize) => Promise<void>;
  /** Used when the account does not play anywhere. */
  preferredDevice: PreferredDevice | null;
  setPreferredDevice: (device: PreferredDevice | null) => Promise<void>;
  /**
   * What the active account plays, or null if that is nothing. Throws a SpotifyError,
   * without asking Spotify, for as long as Spotify has told Knuten to wait.
   */
  fetchPlayback: (signal: AbortSignal) => Promise<Playback | null>;
  /** These throw a SpotifyError in the same way. Pages count from zero. */
  fetchPlaylists: (page: number, signal: AbortSignal) => Promise<PlaylistPage>;
  fetchDevices: (signal: AbortSignal) => Promise<PlaybackDevice[]>;
  /** Throws a SpotifyError if the command was refused or did not arrive. */
  sendCommand: (command: Command) => Promise<void>;
  /**
   * Uses the saved app ID when none is given. An account that is already
   * connected gets the new login. Tells whose account it was.
   */
  connect: (appId?: string) => Promise<{ name: string; isNew: boolean }>;
  /** Throws a SpotifyError if the login no longer works. */
  checkLogin: (id: string) => Promise<void>;
  /** Deletes everything about the account but keeps the family's app ID. */
  disconnect: (id: string) => Promise<void>;
  /** Also disconnects the accounts, which cannot be used without it. */
  removeAppId: () => Promise<void>;
};

const SpotifyContext = createContext<SpotifyState | null>(null);

export function SpotifyProvider({ children }: { children: ReactNode }) {
  const [connection, show] = useState(notConnected);
  const { appId, accounts, activeId } = connection;
  const { playerSize = "mini", preferredDevice = null } = connection;
  const [actions] = useState(() => createActions(show));

  useEffect(() => {
    const showSaved = async () => {
      try {
        show(await loadConnection());
      } catch {
        // The calendar must work anyway. Changes also read first, so an
        // unreadable connection is shown then and never overwritten.
      }
    };
    void showSaved();
  }, []);

  const forActive = useMemo(
    () => actions.forAccount(activeId),
    [actions, activeId],
  );
  const value = useMemo(() => {
    const known = accounts.map(({ id, name, loggedInAt }) => ({
      id,
      name,
      loggedInAt,
    }));
    return {
      ...actions,
      ...forActive,
      hasAppId: appId !== null,
      accounts: known,
      account: known.find(({ id }) => id === activeId) ?? null,
      playerSize,
      preferredDevice,
    };
  }, [
    actions,
    forActive,
    appId,
    accounts,
    activeId,
    playerSize,
    preferredDevice,
  ]);
  return <SpotifyContext value={value}>{children}</SpotifyContext>;
}

export function useSpotify(): SpotifyState {
  const state = use(SpotifyContext);
  if (!state) throw new Error("useSpotify requires a SpotifyProvider");
  return state;
}
