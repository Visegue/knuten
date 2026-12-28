import type { Dispatch, SetStateAction } from "react";

import { reportError, reporting } from "@/diagnostics/report-error";
import { readSpotify, writeSpotify } from "@/settings/device-storage";
import { createQueue } from "@/settings/in-order";
import { tryCode, type Protection } from "./access-code";
import {
  findDevice,
  requestDevices,
  type PlaybackDevice,
  type PreferredDevice,
} from "./devices";
import { requestCommand, requestPlayback, type Command } from "./playback";
import { isListed, requestPlaylists } from "./playlists";
import {
  SpotifyError,
  logIn,
  normalizeAppId,
  renewLogin,
  type SpotifyAccount,
} from "./spotify-login";

/** The one who owns the app ID and five others. Spotify allows no more. */
export const MOST_ACCOUNTS = 6;

/** Hidden is a small button. Large leaves room for lists and volume. */
export type PlayerSize = "hidden" | "mini" | "large";

/** What is saved in the Keychain. */
export type Connection = {
  /** Confidential: Spotify's terms forbid sharing it. Never log it. */
  appId: string | null;
  accounts: SpotifyAccount[];
  /** The Spotify ID of the account that the player shows. */
  activeId: string | null;
  /** Belongs to the device, so it is kept when the accounts are removed. */
  playerSize?: PlayerSize;
  /**
   * Shared by the accounts. It comes from Spotify, so it is removed with the
   * account it was chosen for.
   */
  preferredDevice?: (PreferredDevice & { accountId: string }) | null;
  /** Missing until the family has answered. Removed with the last account. */
  protection?: Protection;
};

const noAccounts = {
  accounts: [],
  activeId: null,
  preferredDevice: undefined,
  protection: undefined,
};
export const notConnected: Connection = { appId: null, ...noAccounts };

/** Before several accounts could be connected, a single one was saved. */
type Earlier = Omit<Connection, "accounts" | "activeId"> & {
  account: SpotifyAccount | null;
};

function parseConnection(saved: string): Connection {
  const connection = JSON.parse(saved) as Connection | Earlier;
  if ("account" in connection) {
    const { account, preferredDevice, ...rest } = connection;
    if (!account) return { ...rest, ...noAccounts };
    const { id } = account;
    return {
      ...rest,
      accounts: [account],
      activeId: id,
      preferredDevice: preferredDevice && { ...preferredDevice, accountId: id },
    };
  }
  // The calendar must be shown even if the saved value is damaged.
  const { appId = null, activeId } = connection;
  const accounts = Array.isArray(connection.accounts)
    ? connection.accounts
    : [];
  const active = accounts.find(({ id }) => id === activeId) ?? accounts[0];
  return { ...connection, appId, accounts, activeId: active?.id ?? null };
}

export async function loadConnection(): Promise<Connection> {
  const saved = await reporting(
    { area: "storage", step: "read-spotify" },
    readSpotify,
  );
  return reporting({ area: "settings", step: "read-spotify" }, async () =>
    saved ? parseConnection(saved) : notConnected,
  );
}

/** Nobody should have to wait longer than this for the music. */
const CHECK_TIME = 3000;

/** An access token this close to its end is replaced before it is used. */
const RENEWAL_MARGIN = 60_000;

type Renewed = Awaited<ReturnType<typeof renewLogin>>;

/** Whether it is the same account, and the same login to it. */
const isSameLogin = (one: SpotifyAccount, other: SpotifyAccount) =>
  one.id === other.id && one.loggedInAt === other.loggedInAt;

export function createActions(show: Dispatch<SetStateAction<Connection>>) {
  /**
   * Accounts with a new refresh token that could not be saved, by ID. The saved
   * one no longer works, so the new one is used in its place and saved with the
   * next change.
   */
  const unsaved = new Map<string, SpotifyAccount>();

  const read = async (): Promise<Connection> => {
    const connection = await loadConnection();
    return {
      ...connection,
      accounts: connection.accounts.map((account) => {
        const newer = unsaved.get(account.id);
        return newer && isSameLogin(account, newer)
          ? { ...account, refreshToken: newer.refreshToken }
          : account;
      }),
    };
  };

  const inOrder = createQueue();
  const save = (change: (current: Connection) => Connection) =>
    inOrder(async () => {
      const next = change(await read());
      await reporting({ area: "storage", step: "write-spotify" }, () =>
        writeSpotify(JSON.stringify(next)),
      );
      for (const [id, newer] of unsaved) {
        const account = next.accounts.find((other) => other.id === id);
        // A change that was already under way may have written an older token.
        const isOlder =
          account &&
          isSameLogin(account, newer) &&
          account.refreshToken !== newer.refreshToken;
        if (!isOlder) unsaved.delete(id);
      }
      // A chosen size that could not be saved still counts until the app closes.
      show(({ playerSize = next.playerSize }) => ({ ...next, playerSize }));
    });

  /** The accounts removed since the start, so that a login cannot undo it. */
  const removed: (string | "everything")[] = [];
  /** Renewals under way, by refresh token. */
  const renewals = new Map<string, Promise<Renewed>>();

  /**
   * In memory only, by account ID. Used for as long as its refresh token is the
   * saved one.
   */
  const access = new Map<string, Renewed>();
  /** The latest try, which counts even if it could not be saved. */
  let latestTry: Protection | null = null;
  /** The limit belongs to the app ID, whatever is shown and asked for. */
  let limit: { appId: string; retryAt: Date } | null = null;

  /** Asks Spotify nothing for as long as it has told Knuten to wait. */
  const withinLimit = async <Result>(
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

  const findAccount = async (id: string) =>
    (await read()).accounts.find((account) => account.id === id);

  const isStillConnected = async (account: SpotifyAccount) => {
    const current = await findAccount(account.id);
    return current !== undefined && isSameLogin(current, account);
  };

  const renew = async (
    appId: string,
    account: SpotifyAccount,
  ): Promise<string> => {
    const { id, refreshToken: old } = account;
    // Two renewals at once could make Spotify reject one of them.
    const current = renewals.get(old) ?? renewLogin(appId, old);
    renewals.set(old, current);
    try {
      const renewed = await current;
      const { accessToken, refreshToken } = renewed;
      if (refreshToken !== old) {
        unsaved.set(id, { ...account, refreshToken });
        // Reading replaces the token, unless the account is no longer there.
        // The login works for now even if this fails.
        await save((latest) => latest).catch(() => undefined);
      }
      if (await isStillConnected(account)) access.set(id, renewed);
      return accessToken;
    } finally {
      if (renewals.get(old) === current) renewals.delete(old);
    }
  };

  /** Makes a request for the account, with a new access token if needed. */
  const asAccount = async <Result>(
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
      const latest = (await findAccount(account.id)) ?? account;
      const accessToken = await renew(appId, latest);
      await checkAccount();
      return ask(accessToken);
    };

    const known = access.get(account.id);
    const saved =
      known?.refreshToken === account.refreshToken &&
      known.expiresAt - RENEWAL_MARGIN > Date.now()
        ? known
        : null;
    let result: Result;
    try {
      result = await (saved ? ask(saved.accessToken) : askWithNewToken());
    } catch (caught) {
      const isRefused =
        caught instanceof SpotifyError && caught.problem === "expired";
      if (!saved || !isRefused) throw caught;
      // Spotify can end an access token early. A new one is tried only once.
      if (access.get(account.id) === saved) access.delete(account.id);
      result = await askWithNewToken();
    }
    await checkAccount();
    return result;
  };

  /**
   * What can be asked for one account. It stays with that account, also when
   * the player has moved on to another.
   */
  const forAccount = (accountId: string | null) => {
    const askSpotify = async <Result>(
      ask: (accessToken: string) => Promise<Result>,
    ): Promise<Result> => {
      const { appId, accounts } = await read();
      const account = accounts.find(({ id }) => id === accountId);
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

    /**
     * Spotify can stop the music and still accept a playlist that is gone, so
     * this has to be found out before.
     */
    const checkPlaylist = async (command: Command) => {
      if (command.type !== "playlist") return;
      const { uri, position } = command;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), CHECK_TIME);
      let isGone = false;
      try {
        isGone = !(await askSpotify((accessToken) =>
          isListed(accessToken, uri, position, controller.signal),
        ));
      } catch (caught) {
        // It is probably still there, so it gets the chance to start.
        reportError(caught, { area: "player", step: "fetch-playlists" });
      } finally {
        clearTimeout(timer);
      }
      if (isGone) throw new SpotifyError("playlist-gone");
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
      setPreferredDevice: (device: PreferredDevice | null) =>
        save((current) => ({
          ...current,
          preferredDevice:
            device &&
            accountId &&
            current.accounts.some(({ id }) => id === accountId)
              ? { ...device, accountId }
              : null,
        })),
      fetchPlayback: (signal: AbortSignal) =>
        askSpotify((accessToken) => requestPlayback(accessToken, signal)),
      fetchPlaylists: (page: number, signal: AbortSignal) =>
        askSpotify((accessToken) =>
          requestPlaylists(accessToken, page, signal),
        ),
      fetchDevices: (signal: AbortSignal) =>
        askSpotify((accessToken) => requestDevices(accessToken, signal)),
      sendCommand: async (command: Command) => {
        await checkPlaylist(command);
        if (command.type === "playlist" && command.device) {
          await startOn(command.device, command);
          return;
        }
        try {
          await send(command);
        } catch (caught) {
          const isNowhere =
            caught instanceof SpotifyError && caught.problem === "no-device";
          const canStart =
            command.type === "play" || command.type === "playlist";
          if (!isNowhere || !canStart) throw caught;
          await startElsewhere(command, caught);
        }
      },
    };
  };

  return {
    forAccount,
    setPlayerSize: async (playerSize: PlayerSize) => {
      // Shown at once, and until the app closes even if it cannot be saved.
      show((current) => ({ ...current, playerSize }));
      await save((current) => ({ ...current, playerSize }));
    },

    /** Null when only adults use the device. */
    chooseCode: (code: string | null) =>
      save((current) => {
        if (current.accounts.length === 0) return current;
        latestTry = null;
        return { ...current, protection: { code } };
      }),
    /** One at a time, and wrong ones are saved before anybody is told. */
    tryCode: async (code: string) => {
      let isRight = false;
      try {
        await save((current) => {
          const { protection } = current;
          if (!protection) return current;
          const isBehind =
            latestTry?.code === protection.code &&
            (latestTry.failures ?? 0) > (protection.failures ?? 0);
          const known = isBehind && latestTry ? latestTry : protection;
          const tried = tryCode(known, code, Date.now());
          ({ isRight } = tried);
          latestTry = tried.protection;
          return { ...current, protection: tried.protection };
        });
      } catch (caught) {
        // Only the count of wrong codes is lost.
        if (!isRight) throw caught;
      }
      return isRight;
    },
    /** Changes nothing about what plays. */
    setActiveAccount: (id: string) =>
      save((current) =>
        current.accounts.some((account) => account.id === id)
          ? { ...current, activeId: id }
          : current,
      ),
    connect: (input?: string) =>
      reporting({ area: "spotify-login", step: "connect" }, async () => {
        const removedBefore = removed.length;
        const appId = normalizeAppId(input ?? (await read()).appId ?? "");
        const account = await withinLimit(appId, () => logIn(appId));
        const { id, name } = account;
        let isNew = true;
        await save((current) => {
          const { accounts, activeId } = current;
          const removals = removed.slice(removedBefore);
          if (removals.includes(id) || removals.includes("everything")) {
            throw new SpotifyError("interrupted");
          }
          isNew = !accounts.some((other) => other.id === id);
          if (isNew && accounts.length >= MOST_ACCOUNTS) {
            throw new SpotifyError("full");
          }
          return {
            ...current,
            appId,
            accounts: isNew
              ? [...accounts, account]
              : accounts.map((other) => (other.id === id ? account : other)),
            activeId: activeId ?? id,
          };
        });
        return { name, isNew };
      }),
    checkLogin: (id: string) =>
      reporting({ area: "spotify-login", step: "check-login" }, async () => {
        const { appId, accounts } = await read();
        const account = accounts.find((other) => other.id === id);
        if (!appId || !account) return;
        await withinLimit(appId, () => renew(appId, account));
      }),
    disconnect: async (id: string) => {
      removed.push(id);
      await save((current) => {
        const accounts = current.accounts.filter((other) => other.id !== id);
        const [first] = accounts;
        if (!first) return { ...current, ...noAccounts };
        const { activeId, preferredDevice } = current;
        return {
          ...current,
          preferredDevice:
            preferredDevice?.accountId === id ? null : preferredDevice,
          accounts,
          activeId: activeId === id ? first.id : activeId,
        };
      });
      access.delete(id);
    },
    /** For those who have forgotten the code. Keeps the family's app ID. */
    disconnectAll: async () => {
      removed.push("everything");
      await save((current) => ({ ...current, ...noAccounts }));
      access.clear();
    },
    removeAppId: async () => {
      removed.push("everything");
      await save((current) => ({ ...current, ...notConnected }));
      access.clear();
    },
  };
}
