import * as Crypto from "expo-crypto";
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";

/** Must match the address registered with Spotify exactly. */
export const REDIRECT_URI = "knuten://spotify";

/** What the player needs: see and control the music, and list playlists. */
const SCOPES = [
  "user-read-playback-state",
  "user-modify-playback-state",
  "playlist-read-private",
].join(" ");

const TIMEOUT = 20_000;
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
  | "cancelled"
  | "declined"
  | "not-listed"
  | "expired"
  | "unreachable"
  | "busy"
  | "server-error"
  | "interrupted"
  | "ios-only"
  | "failed";

/** Carries no app ID, token or answer from Spotify, so it is safe to log. */
export class SpotifyError extends Error {
  constructor(readonly problem: SpotifyProblem) {
    super(`Spotify problem: ${problem}`);
    this.name = "SpotifyError";
  }
}

type Tokens = { accessToken: string; refreshToken: string | undefined };

export function normalizeAppId(input: string): string {
  const appId = input.trim().toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(appId)) throw new SpotifyError("not-an-app-id");
  return appId;
}

export const loginEndsAt = ({
  loggedInAt,
}: Pick<SpotifyAccount, "loggedInAt">): Date =>
  new Date(new Date(loggedInAt).getTime() + LOGIN_LIFETIME);

/** Returns the status and the parsed body, or null if it is not an object. */
async function request(
  url: string,
  init: RequestInit,
): Promise<{ status: number; body: Record<string, unknown> | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT);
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
    };
  } catch {
    // The original error may contain the request, so it is not passed on.
    throw new SpotifyError("unreachable");
  } finally {
    clearTimeout(timer);
  }
}

function problemFromStatus(status: number): SpotifyProblem {
  if (status === 429) return "busy";
  return status >= 500 ? "server-error" : "failed";
}

async function requestTokens(
  parameters: Record<string, string>,
): Promise<Tokens> {
  const { status, body } = await request(
    "https://accounts.spotify.com/api/token",
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(parameters).toString(),
    },
  );
  if (body?.error === "invalid_client") throw new SpotifyError("wrong-app-id");
  if (body?.error === "invalid_grant") {
    // During a first login it is the one-time code that was refused.
    const isRenewal = parameters.grant_type === "refresh_token";
    throw new SpotifyError(isRenewal ? "expired" : "failed");
  }
  if (status !== 200) throw new SpotifyError(problemFromStatus(status));
  if (typeof body?.access_token !== "string") throw new SpotifyError("failed");
  return {
    accessToken: body.access_token,
    refreshToken:
      typeof body.refresh_token === "string" ? body.refresh_token : undefined,
  };
}

/** Spotify lets anyone log in, but refuses accounts missing from its list. */
async function fetchProfile(
  accessToken: string,
): Promise<{ id: string; name: string }> {
  const { status, body } = await request("https://api.spotify.com/v1/me", {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      // Asks iOS not to keep the person's name in its network cache.
      "Cache-Control": "no-store",
    },
  });
  if (status === 403) throw new SpotifyError("not-listed");
  if (status !== 200) throw new SpotifyError(problemFromStatus(status));
  if (typeof body?.id !== "string") throw new SpotifyError("failed");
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
  } catch {
    // The original error may contain the address with the app ID.
    throw new SpotifyError("failed");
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
): Promise<{ accessToken: string; refreshToken: string }> {
  const tokens = await requestTokens({
    client_id: appId,
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });
  return {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken ?? refreshToken,
  };
}
