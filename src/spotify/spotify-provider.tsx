import {
  createContext,
  use,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { readSpotify, writeSpotify } from "@/settings/device-storage";
import { createQueue } from "@/settings/in-order";
import {
  logIn,
  normalizeAppId,
  renewLogin,
  type SpotifyAccount,
} from "./spotify-login";

type Connection = {
  /** Confidential: Spotify's terms forbid sharing it. Never log it. */
  appId: string | null;
  account: SpotifyAccount | null;
};

const notConnected: Connection = { appId: null, account: null };

type SpotifyState = {
  /** The app ID itself is never handed to the views. */
  hasAppId: boolean;
  account: SpotifyAccount | null;
  /** Uses the saved app ID when none is given. */
  connect: (appId?: string) => Promise<void>;
  /** Throws a SpotifyError if the login no longer works. */
  checkLogin: () => Promise<void>;
  /** Deletes everything about the account but keeps the family's app ID. */
  disconnect: () => Promise<void>;
  removeAppId: () => Promise<void>;
};

const SpotifyContext = createContext<SpotifyState | null>(null);

async function load(): Promise<Connection> {
  const saved = await readSpotify();
  return saved ? (JSON.parse(saved) as Connection) : notConnected;
}

function createActions(show: (connection: Connection) => void) {
  const inOrder = createQueue();
  const save = (change: (current: Connection) => Connection) =>
    inOrder(async () => {
      const next = change(await load());
      await writeSpotify(JSON.stringify(next));
      show(next);
    });

  const checkLogin = async () => {
    const { appId, account } = await load();
    if (!appId || !account) return;
    const { refreshToken } = await renewLogin(appId, account.refreshToken);
    if (refreshToken === account.refreshToken) return;
    await save((current) =>
      // The account may have been disconnected or replaced in the meantime.
      current.account?.refreshToken === account.refreshToken
        ? { ...current, account: { ...current.account, refreshToken } }
        : current,
    );
  };
  let ongoingCheck: Promise<void> | null = null;

  return {
    connect: async (input?: string) => {
      const appId = normalizeAppId(input ?? (await load()).appId ?? "");
      const account = await logIn(appId);
      await save(() => ({ appId, account }));
    },
    // Two renewals at once could make Spotify reject one of them.
    checkLogin: () => {
      ongoingCheck ??= checkLogin().finally(() => {
        ongoingCheck = null;
      });
      return ongoingCheck;
    },
    disconnect: () => save((current) => ({ ...current, account: null })),
    removeAppId: () => save(() => notConnected),
  };
}

export function SpotifyProvider({ children }: { children: ReactNode }) {
  const [{ appId, account }, show] = useState(notConnected);
  const [actions] = useState(() => createActions(show));

  useEffect(() => {
    const showSaved = async () => {
      try {
        show(await load());
      } catch {
        // The calendar must work anyway. Changes also read first, so an
        // unreadable connection is reported then and never overwritten.
      }
    };
    void showSaved();
  }, []);

  const value = useMemo(
    () => ({ ...actions, hasAppId: appId !== null, account }),
    [actions, appId, account],
  );
  return <SpotifyContext value={value}>{children}</SpotifyContext>;
}

export function useSpotify(): SpotifyState {
  const state = use(SpotifyContext);
  if (!state) throw new Error("useSpotify requires a SpotifyProvider");
  return state;
}
