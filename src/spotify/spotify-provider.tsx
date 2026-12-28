import {
  createContext,
  use,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";

import { reporting } from "@/diagnostics/report-error";
import { readSpotify, writeSpotify } from "@/settings/device-storage";
import { createQueue } from "@/settings/in-order";
import {
  findDevice,
  requestDevices,
  type PlaybackDevice,
  type PreferredDevice,
} from "./devices";
import {
  requestCommand,
  requestPlayback,
  type Command,
  type Playback,
} from "./playback";
import { requestPlaylists, type PlaylistPage } from "./playlists";
import {
  SpotifyError,
  logIn,
  normalizeAppId,
  renewLogin,
  type SpotifyAccount,
} from "./spotify-login";

/** Hidden is a small button. Large leaves room for devices and volume. */
export type PlayerSize = "hidden" | "mini" | "large";

type Connection = {
  /** Confidential: Spotify's terms forbid sharing it. Never log it. */
  appId: string | null;
  account: SpotifyAccount | null;
  /** Belongs to the device, so it is kept when the account is removed. */
  playerSize?: PlayerSize;
  /** Comes from Spotify, so it is removed with the account. */
  preferredDevice?: PreferredDevice | null;
};

const noAccount = { account: null, preferredDevice: undefined };
const notConnected: Connection = { appId: null, ...noAccount };

/** What views may know. The login itself stays in this file. */
export type ConnectedAccount = Pick<SpotifyAccount, "name" | "loggedInAt">;

type SpotifyState = {
  /** The app ID itself is never handed to the views. */
  hasAppId: boolean;
  account: ConnectedAccount | null;
  playerSize: PlayerSize;
  setPlayerSize: (playerSize: PlayerSize) => Promise<void>;
  /** Used when the account does not play anywhere. */
  preferredDevice: PreferredDevice | null;
  setPreferredDevice: (device: PreferredDevice | null) => Promise<void>;
  /**
   * What the account plays, or null if that is nothing. Throws a SpotifyError,
   * without asking Spotify, for as long as Spotify has told Knuten to wait.
   */
  fetchPlayback: (signal: AbortSignal) => Promise<Playback | null>;
  /** These throw a SpotifyError in the same way. Pages count from zero. */
  fetchPlaylists: (page: number, signal: AbortSignal) => Promise<PlaylistPage>;
  fetchDevices: (signal: AbortSignal) => Promise<PlaybackDevice[]>;
  /** Throws a SpotifyError if the command was refused or did not arrive. */
  sendCommand: (command: Command) => Promise<void>;
  /** Uses the saved app ID when none is given. */
  connect: (appId?: string) => Promise<void>;
  /** Throws a SpotifyError if the login no longer works. */
  checkLogin: () => Promise<void>;
  /** Deletes everything about the account but keeps the family's app ID. */
  disconnect: () => Promise<void>;
  /** Also disconnects the account, which cannot be used without it. */
  removeAppId: () => Promise<void>;
};

const SpotifyContext = createContext<SpotifyState | null>(null);

async function load(): Promise<Connection> {
  const saved = await reporting(
    { area: "storage", step: "read-spotify" },
    readSpotify,
  );
  return reporting({ area: "settings", step: "read-spotify" }, async () =>
    saved ? (JSON.parse(saved) as Connection) : notConnected,
  );
}

/** An access token this close to its end is replaced before it is used. */
const RENEWAL_MARGIN = 60_000;

function createActions(show: Dispatch<SetStateAction<Connection>>) {
  /**
   * A new refresh token that could not be saved. The saved one no longer works,
   * so the new one is used in its place and saved with the next change.
   */
  let unsaved: Pick<SpotifyAccount, "loggedInAt" | "refreshToken"> | null =
    null;

  const read = async (): Promise<Connection> => {
    const connection = await load();
    const { account } = connection;
    return account && account.loggedInAt === unsaved?.loggedInAt
      ? { ...connection, account: { ...account, ...unsaved } }
      : connection;
  };

  const inOrder = createQueue();
  const save = (change: (current: Connection) => Connection) =>
    inOrder(async () => {
      const next = change(await read());
      await reporting({ area: "storage", step: "write-spotify" }, () =>
        writeSpotify(JSON.stringify(next)),
      );
      // A change that was already under way may have written an older token.
      const isOlder =
        next.account?.loggedInAt === unsaved?.loggedInAt &&
        next.account?.refreshToken !== unsaved?.refreshToken;
      if (!isOlder) unsaved = null;
      // A chosen size that could not be saved still counts until the app closes.
      show(({ playerSize = next.playerSize }) => ({ ...next, playerSize }));
    });

  /** Counts removals, so that a login under way cannot undo one. */
  let removals = 0;
  let renewal: {
    refreshToken: string;
    result: ReturnType<typeof renewLogin>;
  } | null = null;

  /** In memory only. Used for as long as its refresh token is the saved one. */
  let access: Awaited<ReturnType<typeof renewLogin>> | null = null;
  /** The limit belongs to the app ID, whatever is shown and asked for. */
  let limit: { appId: string; retryAt: Date } | null = null;

  /** Asks Spotify nothing for as long as it has told Knuten to wait. */
  const withinLimit = async <Result,>(
    appId: string,
    ask: () => Promise<Result>,
  ): Promise<Result> => {
    if (limit?.appId === appId && limit.retryAt.getTime() > Date.now()) {
      throw new SpotifyError("busy", { retryAt: limit.retryAt });
    }
    try {
      return await ask();
    } catch (caught) {
      if (caught instanceof SpotifyError && caught.retryAt) {
        limit = { appId, retryAt: caught.retryAt };
      }
      throw caught;
    }
  };

  const isStillConnected = async ({ loggedInAt }: SpotifyAccount) =>
    (await read()).account?.loggedInAt === loggedInAt;

  const renew = async (
    appId: string,
    account: SpotifyAccount,
  ): Promise<string> => {
    // Two renewals at once could make Spotify reject one of them.
    if (renewal?.refreshToken !== account.refreshToken) {
      renewal = {
        refreshToken: account.refreshToken,
        result: renewLogin(appId, account.refreshToken),
      };
    }
    const current = renewal;
    try {
      const renewed = await current.result;
      const { accessToken, refreshToken } = renewed;
      if (refreshToken !== account.refreshToken) {
        unsaved = { loggedInAt: account.loggedInAt, refreshToken };
        // Reading replaces the token, unless the account is no longer there.
        // The login works for now even if this fails.
        await save((latest) => latest).catch(() => undefined);
      }
      if (await isStillConnected(account)) access = renewed;
      return accessToken;
    } finally {
      if (renewal === current) renewal = null;
    }
  };

  /** Makes a request for the account, with a new access token if needed. */
  const asAccount = async <Result,>(
    appId: string,
    account: SpotifyAccount,
    ask: (accessToken: string) => Promise<Result>,
  ): Promise<Result> => {
    const checkAccount = async () => {
      if (!(await isStillConnected(account))) {
        throw new SpotifyError("interrupted");
      }
    };
    const askWithNewToken = async () => {
      // The refresh token may have been replaced since the account was read.
      const latest = (await read()).account ?? account;
      const accessToken = await renew(appId, latest);
      await checkAccount();
      return ask(accessToken);
    };

    const saved =
      access?.refreshToken === account.refreshToken &&
      access.expiresAt - RENEWAL_MARGIN > Date.now()
        ? access
        : null;
    let result: Result;
    try {
      result = await (saved ? ask(saved.accessToken) : askWithNewToken());
    } catch (caught) {
      const isRefused =
        caught instanceof SpotifyError && caught.problem === "expired";
      if (!saved || !isRefused) throw caught;
      // Spotify can end an access token early. A new one is tried only once.
      if (access === saved) access = null;
      result = await askWithNewToken();
    }
    await checkAccount();
    return result;
  };

  /** Makes a request for the connected account. */
  const askSpotify = async <Result,>(
    ask: (accessToken: string) => Promise<Result>,
  ): Promise<Result> => {
    const { appId, account } = await read();
    if (!appId || !account) throw new SpotifyError("interrupted");
    return withinLimit(appId, () => asAccount(appId, account, ask));
  };

  const send = (command: Command) =>
    askSpotify((accessToken) => requestCommand(accessToken, command));
  const findDevices = () =>
    askSpotify((accessToken) => requestDevices(accessToken));

  /** Starts something on a device that has been listed. */
  const startOn = async (device: PlaybackDevice, command: Command) => {
    const isPlaylist = command.type === "playlist";
    try {
      await send(
        isPlaylist ? { ...command, device } : { type: "start", device },
      );
    } catch (caught) {
      const isGone =
        caught instanceof SpotifyError && caught.problem === "device-gone";
      if (!isGone || !isPlaylist) throw caught;
      // The answer is the same when it is the playlist that is missing.
      const devices = await findDevices();
      if (!devices.some(({ id }) => id === device.id)) throw caught;
      throw new SpotifyError("refused", { status: caught.facts.status });
    }
  };

  /** Starts something when Spotify has said that no device is active. */
  const startElsewhere = async (command: Command, refusal: SpotifyError) => {
    const { preferredDevice } = await read();
    const isPlaylist = command.type === "playlist";
    if (!preferredDevice && !isPlaylist) throw refusal;
    const devices = await findDevices();
    // Then it is the playlist that is missing.
    if (isPlaylist && devices.some(({ isActive }) => isActive)) {
      throw new SpotifyError("refused", { status: refusal.facts.status });
    }
    if (!preferredDevice) throw refusal;
    const device = findDevice(devices, preferredDevice);
    if (!device?.id || !device.isControllable) {
      throw new SpotifyError("device-gone");
    }
    await startOn(device, command);
  };

  return {
    setPlayerSize: async (playerSize: PlayerSize) => {
      // Shown at once, and until the app closes even if it cannot be saved.
      show((current) => ({ ...current, playerSize }));
      await save((current) => ({ ...current, playerSize }));
    },
    fetchPlayback: (signal: AbortSignal) =>
      askSpotify((accessToken) => requestPlayback(accessToken, signal)),
    fetchPlaylists: (page: number, signal: AbortSignal) =>
      askSpotify((accessToken) => requestPlaylists(accessToken, page, signal)),
    fetchDevices: (signal: AbortSignal) =>
      askSpotify((accessToken) => requestDevices(accessToken, signal)),
    sendCommand: async (command: Command) => {
      if (command.type === "playlist" && command.device) {
        await startOn(command.device, command);
        return;
      }
      try {
        await send(command);
      } catch (caught) {
        const isNowhere =
          caught instanceof SpotifyError && caught.problem === "no-device";
        const canStart = command.type === "play" || command.type === "playlist";
        if (!isNowhere || !canStart) throw caught;
        await startElsewhere(command, caught);
      }
    },
    setPreferredDevice: (preferredDevice: PreferredDevice | null) =>
      save((current) => ({
        ...current,
        preferredDevice: current.account && preferredDevice,
      })),
    connect: (input?: string) =>
      reporting({ area: "spotify-login", step: "connect" }, async () => {
        const removalsBefore = removals;
        const appId = normalizeAppId(input ?? (await read()).appId ?? "");
        const account = await withinLimit(appId, () => logIn(appId));
        await save((current) => {
          if (removals !== removalsBefore) {
            throw new SpotifyError("interrupted");
          }
          const isSame = current.account?.id === account.id;
          return {
            ...current,
            // Another person's devices leave with their account.
            ...(!isSame && noAccount),
            appId,
            account,
          };
        });
      }),
    checkLogin: () =>
      reporting({ area: "spotify-login", step: "check-login" }, async () => {
        const { appId, account } = await read();
        if (!appId || !account) return;
        await withinLimit(appId, () => renew(appId, account));
      }),
    disconnect: async () => {
      removals += 1;
      await save((current) => ({ ...current, ...noAccount }));
      access = null;
    },
    removeAppId: async () => {
      removals += 1;
      await save((current) => ({ ...current, ...notConnected }));
      access = null;
    },
  };
}

export function SpotifyProvider({ children }: { children: ReactNode }) {
  const [connection, show] = useState(notConnected);
  const { appId, account } = connection;
  const { playerSize = "mini", preferredDevice = null } = connection;
  const [actions] = useState(() => createActions(show));

  useEffect(() => {
    const showSaved = async () => {
      try {
        show(await load());
      } catch {
        // The calendar must work anyway. Changes also read first, so an
        // unreadable connection is shown then and never overwritten.
      }
    };
    void showSaved();
  }, []);

  const value = useMemo(
    () => ({
      ...actions,
      hasAppId: appId !== null,
      account: account && {
        name: account.name,
        loggedInAt: account.loggedInAt,
      },
      playerSize,
      preferredDevice,
    }),
    [actions, appId, account, playerSize, preferredDevice],
  );
  return <SpotifyContext value={value}>{children}</SpotifyContext>;
}

export function useSpotify(): SpotifyState {
  const state = use(SpotifyContext);
  if (!state) throw new Error("useSpotify requires a SpotifyProvider");
  return state;
}
