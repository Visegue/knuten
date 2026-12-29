import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { useIdleTimer } from "@/components/use-idle-timer";
import { LOCK_TIME } from "./access-code";
import {
  createActions,
  loadConnection,
  notConnected,
  type Connected,
  type PlayerSize,
} from "./accounts";
import type { PlaybackDevice, PreferredDevice } from "./devices";
import type { Command, Playback, PlaylistCommand } from "./playback";
import type { PlaylistPage, TrackPage } from "./playlists";
import type { SpotifyAccount } from "./spotify-login";

export type { Connected, PlayerSize };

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
  /** Whether the family has chosen a code, or says that only adults are here. */
  protection: "unanswered" | "adults" | "code";
  /** Nothing about the music or the accounts may be shown while it is. */
  isLocked: boolean;
  /** Null when only adults use the device. A new code locks the player. */
  chooseCode: (code: string | null) => Promise<void>;
  /** Whether it is the right one. Unlocks nothing by itself. */
  tryCode: (code: string) => Promise<boolean>;
  /** Too many wrong codes. In milliseconds since 1970. */
  codeRetryAt: number | null;
  /** Until it is locked again or the app is closed. */
  unlockPlayer: () => void;
  /** Puts off the locking, which happens when nobody has touched it. */
  touchPlayer: () => void;
  /** False when the code is needed first. */
  areSettingsOpen: boolean;
  /** Until nobody has touched them for a while, or has left them. */
  openSettings: () => void;
  touchSettings: () => void;
  /** Tells that a page of the settings is open. Returns what to call after. */
  enterSettings: () => () => void;
  /** For those who have forgotten the code. */
  disconnectAll: () => Promise<void>;
  /** The size to show, which is hidden while the player is locked. */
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
  /** What a playlist holds. */
  fetchTracks: (
    uri: string,
    page: number,
    signal: AbortSignal,
  ) => Promise<TrackPage>;
  fetchDevices: (signal: AbortSignal) => Promise<PlaybackDevice[]>;
  /** Throws a SpotifyError if the account no longer has the playlist. */
  checkPlaylist: (command: PlaylistCommand) => Promise<void>;
  /** Throws a SpotifyError if the command was refused or did not arrive. */
  sendCommand: (command: Command) => Promise<void>;
  /**
   * Uses the saved app ID when none is given. An account that is already
   * connected gets the new login. Tells whose account it was.
   */
  connect: (appId?: string) => Promise<Connected>;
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
  const { preferredDevice = null } = connection;
  const { playerSize: chosenSize = "mini" } = connection;
  const { code, retryAt: codeRetryAt = null } = connection.protection ?? {};
  // Anything unexpected counts as no answer, which does not show the music.
  const protection: SpotifyState["protection"] =
    code === null ? "adults" : typeof code === "string" ? "code" : "unanswered";
  // In memory only, so a restart locks the player.
  const [isUnlocked, setIsUnlocked] = useState(false);
  const lock = useCallback(() => setIsUnlocked(false), []);
  // Here and not in the player, which can crash or be replaced meanwhile.
  const touchPlayer = useIdleTimer(isUnlocked, LOCK_TIME, lock);
  const [hasOpened, setHasOpened] = useState(false);
  const closeSettings = useCallback(() => setHasOpened(false), []);
  const touchSettings = useIdleTimer(hasOpened, LOCK_TIME, closeSettings);
  const openPages = useRef(0);
  const settings = useMemo(() => {
    const closeIfLeft = async () => {
      // One page can take over from another.
      await null;
      if (openPages.current === 0) closeSettings();
    };
    return {
      openSettings: () => setHasOpened(true),
      enterSettings: () => {
        openPages.current += 1;
        return () => {
          openPages.current -= 1;
          void closeIfLeft();
        };
      },
    };
  }, [closeSettings]);
  const isLocked = protection === "code" && !isUnlocked;
  const playerSize = isLocked
    ? "hidden"
    : protection === "unanswered" && chosenSize === "large"
      ? "mini"
      : chosenSize;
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

  const locking = useMemo(
    () => ({
      chooseCode: async (next: string | null) => {
        lock();
        await actions.chooseCode(next);
      },
      unlockPlayer: () => {
        setIsUnlocked(true);
        // Somebody asked to see it.
        if (chosenSize === "hidden") {
          void actions.setPlayerSize("mini").catch(() => undefined);
        }
      },
    }),
    [actions, chosenSize, lock],
  );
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
      ...locking,
      ...settings,
      areSettingsOpen: protection !== "code" || hasOpened,
      touchSettings,
      touchPlayer,
      protection,
      isLocked,
      codeRetryAt,
      hasAppId: appId !== null,
      accounts: known,
      account: known.find(({ id }) => id === activeId) ?? null,
      playerSize,
      preferredDevice,
    };
  }, [
    actions,
    forActive,
    locking,
    settings,
    hasOpened,
    touchSettings,
    touchPlayer,
    protection,
    isLocked,
    codeRetryAt,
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
