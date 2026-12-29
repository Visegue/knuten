import * as Crypto from "expo-crypto";
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";

import { describeError } from "@/diagnostics/describe-error";
import { KnutenError, type ErrorFacts } from "@/diagnostics/knuten-error";

/** Where the family's app ID and its users are managed. */
export const DASHBOARD = "https://developer.spotify.com/dashboard";
/** Must match the address registered with Spotify exactly. */
export const REDIRECT_URI = "knuten://spotify";

/** What the player needs: see and control the music, and show the lists. */
const SCOPES = [
  "user-read-playback-state",
  "user-modify-playback-state",
  "playlist-read-private",
  "playlist-read-collaborative",
  "user-library-read",
].join(" ");

const TIMEOUT = 20_000;
/** Used when Spotify asks Knuten to wait but does not say how long. */
const DEFAULT_WAIT = 60_000;
/** A used up quota lasts much longer than a short burst of requests. */
const DEFAULT_QUOTA_WAIT = 60 * 60_000;
/** Spotify ends every login after this time, even if it has been renewed. */
const LOGIN_LIFETIME = 180 * 24 * 60 * 60 * 1000;

export type SpotifyAccount = {
  id: string;
  name: string;
  /** Secret: gives access to the account. Never show or log it. */
  refreshToken: string;
  /** When the person logged in, as an ISO timestamp. */
  loggedInAt: string;
};

export type SpotifyProblem =
  | "not-an-app-id"
  | "wrong-app-id"
  | "full"
  | "cancelled"
  | "declined"
  | "not-listed"
  | "expired"
  | "unreachable"
  | "busy"
  | "server-error"
  | "interrupted"
  | "no-premium"
  | "no-device"
  | "device-gone"
  | "not-controllable"
  | "playlist-gone"
  | "unreadable"
  /** The login is from before Knuten asked for this. */
  | "not-permitted"
  | "refused"
  | "ios-only"
  | "failed";

/** Answers that Knuten cannot explain, so the log needs to tell about them. */
const unexplained: readonly SpotifyProblem[] = [
  "failed",
  "refused",
  "server-error",
];

/** Spotify's terms only leave room for the status in the log. */
type SpotifyFacts = Pick<ErrorFacts, "status" | "origin"> & {
  /** Spotify must not be asked again before this time. */
  retryAt?: Date;
};

/** Carries no app ID, token or answer from Spotify, so it is safe to log. */
export class SpotifyError extends KnutenError<SpotifyProblem> {
  readonly isExpected: boolean;
  readonly retryAt: Date | undefined;

  constructor(
    problem: SpotifyProblem,
    { retryAt, status, origin }: SpotifyFacts = {},
  ) {
    super(`Spotify problem: ${problem}`, problem, { status, origin });
    this.name = "SpotifyError";
    this.isExpected = !unexplained.includes(problem);
    this.retryAt = retryAt;
  }
}

/** Access tokens are secrets and are only kept in memory. */
type AccessToken = { accessToken: string; expiresAt: number };
type Tokens = AccessToken & { refreshToken: string | undefined };

export type SpotifyAnswer = {
  status: number;
  /** Null if it is not an object. */
  body: Record<string, unknown> | null;
  retryAfter: string | null;
};

export function normalizeAppId(input: string): string {
  const appId = input.trim().toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(appId)) throw new SpotifyError("not-an-app-id");
  return appId;
}

export const loginEndsAt = ({
  loggedInAt,
}: Pick<SpotifyAccount, "loggedInAt">): Date =>
  new Date(new Date(loggedInAt).getTime() + LOGIN_LIFETIME);

/** How long before a login ends that Knuten reminds about it. */
const REMINDER_TIME = 14 * 24 * 60 * 60_000;

/** Whether somebody should log in again, before or after the login has ended. */
export const needsLoginSoon = (
  account: Pick<SpotifyAccount, "loggedInAt">,
  now: Date,
): boolean => loginEndsAt(account).getTime() - now.getTime() <= REMINDER_TIME;

async function request(
  url: string,
  init: RequestInit,
  signal?: AbortSignal,
): Promise<SpotifyAnswer> {
  if (signal?.aborted) throw new SpotifyError("interrupted");
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, TIMEOUT);
  signal?.addEventListener("abort", abort);
  try {
    const response = await fetch(url, {
      ...init,
      credentials: "omit",
      signal: controller.signal,
    });
    const text = await response.text();
    let body: unknown = null;
    try {
      body = JSON.parse(text);
    } catch {
      // Some errors are plain text. The status says enough.
    }
    return {
      status: response.status,
      body: typeof body === "object" ? (body as Record<string, unknown>) : null,
      retryAfter: response.headers.get("Retry-After"),
    };
  } catch (caught) {
    // The original error may contain the request, so it is not passed on.
    throw new SpotifyError("unreachable", { origin: describeError(caught) });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}

function waitingTime({ body, retryAfter }: SpotifyAnswer): number {
  const seconds = Number.parseInt(retryAfter ?? "", 10);
  if (seconds >= 0) return seconds * 1000;
  const isQuota = JSON.stringify(body)?.includes("QUOTA_EXCEEDED");
  return isQuota ? DEFAULT_QUOTA_WAIT : DEFAULT_WAIT;
}

export function errorFrom(answer: SpotifyAnswer): SpotifyError {
  const { status } = answer;
  if (status === 429) {
    const retryAt = new Date(Date.now() + waitingTime(answer));
    return new SpotifyError("busy", { status, retryAt });
  }
  return new SpotifyError(status >= 500 ? "server-error" : "failed", {
    status,
  });
}

/** Asks for something that belongs to the person who has logged in. */
export const requestPersonal = (
  path: string,
  accessToken: string,
  signal?: AbortSignal,
  method: "GET" | "POST" | "PUT" = "GET",
  content?: Record<string, unknown>,
): Promise<SpotifyAnswer> =>
  request(
    `https://api.spotify.com/v1/${path}`,
    {
      method,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        // Asks iOS not to keep the answer in its network cache.
        "Cache-Control": "no-store",
        ...(content && { "Content-Type": "application/json" }),
      },
      body: content && JSON.stringify(content),
    },
    signal,
  );

/** Reads something about the account. Null means that there is nothing. */
export async function getPersonal(
  path: string,
  accessToken: string,
  signal?: AbortSignal,
): Promise<Record<string, unknown> | null> {
  const answer = await requestPersonal(path, accessToken, signal);
  const { status, body } = answer;
  if (status === 204) return null;
  if (status === 401) throw new SpotifyError("expired");
  if (status === 403) throw new SpotifyError("not-listed");
  if (status !== 200) throw errorFrom(answer);
  if (!body) throw new SpotifyError("failed", { status });
  return body;
}

async function requestTokens(
  parameters: Record<string, string>,
): Promise<Tokens> {
  const askedAt = Date.now();
  const answer = await request("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(parameters).toString(),
  });
  const { status, body } = answer;
  if (body?.error === "invalid_client") throw new SpotifyError("wrong-app-id");
  if (body?.error === "invalid_grant") {
    // During a first login it is the one-time code that was refused.
    const isRenewal = parameters.grant_type === "refresh_token";
    throw new SpotifyError(isRenewal ? "expired" : "failed", { status });
  }
  if (status !== 200) throw errorFrom(answer);
  if (typeof body?.access_token !== "string") {
    throw new SpotifyError("failed", { status });
  }
  const lifetime = typeof body.expires_in === "number" ? body.expires_in : 3600;
  return {
    accessToken: body.access_token,
    expiresAt: askedAt + lifetime * 1000,
    refreshToken:
      typeof body.refresh_token === "string" ? body.refresh_token : undefined,
  };
}

/** Spotify lets anyone log in, but refuses accounts missing from its list. */
async function fetchProfile(
  accessToken: string,
): Promise<{ id: string; name: string }> {
  const answer = await requestPersonal("me", accessToken);
  const { status, body } = answer;
  if (status === 403) throw new SpotifyError("not-listed");
  if (status !== 200) throw errorFrom(answer);
  if (typeof body?.id !== "string") {
    throw new SpotifyError("failed", { status });
  }
  const name = body.display_name;
  return {
    id: body.id,
    name: typeof name === "string" && name.trim() ? name : "Spotify-konto",
  };
}

const randomText = () =>
  Array.from(Crypto.getRandomBytes(32), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");

export async function createChallenge(verifier: string): Promise<string> {
  const digest = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    verifier,
    { encoding: Crypto.CryptoEncoding.BASE64 },
  );
  return digest.replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

/** Opens Spotify's login page and returns the one-time code it sends back. */
async function askForCode(appId: string, verifier: string): Promise<string> {
  const state = randomText();
  const query = new URLSearchParams({
    client_id: appId,
    response_type: "code",
    redirect_uri: REDIRECT_URI,
    scope: SCOPES,
    state,
    code_challenge_method: "S256",
    code_challenge: await createChallenge(verifier),
  });
  let result: WebBrowser.WebBrowserAuthSessionResult;
  try {
    result = await WebBrowser.openAuthSessionAsync(
      `https://accounts.spotify.com/authorize?${query.toString()}`,
      REDIRECT_URI,
      // The panel is shared, so the browser must not remember who logged in.
      { preferEphemeralSession: true },
    );
  } catch (caught) {
    // The original error may contain the address with the app ID.
    throw new SpotifyError("failed", { origin: describeError(caught) });
  }
  if (result.type !== "success") throw new SpotifyError("cancelled");
  const answer = new URLSearchParams(
    result.url.split("#")[0]?.split("?")[1] ?? "",
  );
  if (answer.get("state") !== state) throw new SpotifyError("failed");
  if (answer.get("error") === "access_denied") {
    throw new SpotifyError("declined");
  }
  const code = answer.get("code");
  if (!code) throw new SpotifyError("failed");
  return code;
}

/** Lets a person log in, and checks that Knuten may use the account. */
export async function logIn(appId: string): Promise<SpotifyAccount> {
  // Web browsers cannot return to knuten://, and Android has no private window
  // here, so the next person could end up in somebody else's account.
  if (Platform.OS !== "ios") throw new SpotifyError("ios-only");
  const verifier = randomText();
  const code = await askForCode(appId, verifier);
  const loggedInAt = new Date().toISOString();
  const { accessToken, refreshToken } = await requestTokens({
    client_id: appId,
    grant_type: "authorization_code",
    code,
    redirect_uri: REDIRECT_URI,
    code_verifier: verifier,
  });
  if (!refreshToken) throw new SpotifyError("failed");
  return { ...(await fetchProfile(accessToken)), refreshToken, loggedInAt };
}

/** Spotify may replace the refresh token, and the old one then stops working. */
export async function renewLogin(
  appId: string,
  refreshToken: string,
): Promise<AccessToken & { refreshToken: string }> {
  const tokens = await requestTokens({
    client_id: appId,
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });
  return { ...tokens, refreshToken: tokens.refreshToken ?? refreshToken };
}
