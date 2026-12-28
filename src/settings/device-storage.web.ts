/**
 * The web version is for development only. Browsers have no equivalent to the
 * Keychain, so nothing is kept after the page is closed.
 */
let settings: string | null = null;
/** `pnpm screenshots` starts the page with invented data. */
const { knutenDemo } = globalThis as {
  knutenDemo?: { spotify?: string; errorLog?: string };
};
let spotify: string | null = knutenDemo?.spotify ?? null;
let errorLog: string | null = knutenDemo?.errorLog ?? null;
const calendars = new Map<string, string>();

export async function readSettings(): Promise<string | null> {
  return settings;
}

export async function writeSettings(value: string): Promise<void> {
  settings = value;
}

export async function readSpotify(): Promise<string | null> {
  return spotify;
}

export async function writeSpotify(value: string): Promise<void> {
  spotify = value;
}

export async function readCalendar(id: string): Promise<string | null> {
  return calendars.get(id) ?? null;
}

export async function writeCalendar(id: string, value: string): Promise<void> {
  calendars.set(id, value);
}

export async function keepOnlyCalendars(ids: readonly string[]): Promise<void> {
  for (const id of calendars.keys()) {
    if (!ids.includes(id)) calendars.delete(id);
  }
}

export function readErrorLog(): string | null {
  return errorLog;
}

export function writeErrorLog(value: string): void {
  errorLog = value;
}

/** Browsers get the text as an address that holds all of it. */
export function writeSharedLog(text: string): string {
  return `data:text/plain;charset=utf-8,${encodeURIComponent(text)}`;
}

export function deleteSharedLog(): void {}
