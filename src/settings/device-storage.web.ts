/**
 * The web version is for development only. Browsers have no equivalent to the
 * Keychain, so nothing is kept after the page is closed.
 */
let settings: string | null = null;
/** `pnpm screenshots` starts the page with an invented account connected. */
const { knutenDemo } = globalThis as { knutenDemo?: { spotify?: string } };
let spotify: string | null = knutenDemo?.spotify ?? null;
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
