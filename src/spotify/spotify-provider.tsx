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
  SpotifyError,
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

/** What views may know. The login itself stays in this file. */
export type ConnectedAccount = Pick<SpotifyAccount, "name" | "loggedInAt">;

type SpotifyState = {
  /** The app ID itself is never handed to the views. */
  hasAppId: boolean;
  account: ConnectedAccount | null;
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

  /** Counts removals, so that a login under way cannot undo one. */
  let removals = 0;
  let renewal: {
    refreshToken: string;
    result: ReturnType<typeof renewLogin>;
  } | null = null;

  return {
    connect: async (input?: string) => {
      const removalsBefore = removals;
      const appId = normalizeAppId(input ?? (await load()).appId ?? "");
      const account = await logIn(appId);
      await save(() => {
        if (removals !== removalsBefore) throw new SpotifyError("interrupted");
        return { appId, account };
      });
    },
    checkLogin: async () => {
      const { appId, account } = await load();
      if (!appId || !account) return;
      // Two renewals at once could make Spotify reject one of them.
      if (renewal?.refreshToken !== account.refreshToken) {
        renewal = {
          refreshToken: account.refreshToken,
          result: renewLogin(appId, account.refreshToken),
        };
      }
      const current = renewal;
      try {
        const { refreshToken } = await current.result;
        if (refreshToken === account.refreshToken) return;
        await save((latest) =>
          // The account may have been disconnected or replaced in the meantime.
          latest.account?.refreshToken === account.refreshToken
            ? { ...latest, account: { ...latest.account, refreshToken } }
            : latest,
        );
      } finally {
        if (renewal === current) renewal = null;
      }
    },
    disconnect: () => {
      removals += 1;
      return save((current) => ({ ...current, account: null }));
    },
    removeAppId: () => {
      removals += 1;
      return save(() => notConnected);
    },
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
    () => ({
      ...actions,
      hasAppId: appId !== null,
      account: account && {
        name: account.name,
        loggedInAt: account.loggedInAt,
      },
    }),
    [actions, appId, account],
  );
  return <SpotifyContext value={value}>{children}</SpotifyContext>;
}

export function useSpotify(): SpotifyState {
  const state = use(SpotifyContext);
  if (!state) throw new Error("useSpotify requires a SpotifyProvider");
  return state;
}
