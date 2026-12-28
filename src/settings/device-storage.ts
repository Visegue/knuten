import { Directory, File, Paths } from "expo-file-system";
import * as SecureStore from "expo-secure-store";

const SETTINGS_KEY = "knuten.settings";
const SPOTIFY_KEY = "knuten.spotify";

/** Keeps secrets out of backups and off other devices. */
const onlyThisDevice = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

const fileName = (id: string) => `${id}.events.json`;
const calendarDirectory = () => new Directory(Paths.document, "calendars");
const calendarFile = (id: string) =>
  new File(calendarDirectory(), fileName(id));

/** Settings contain calendar links, so they are kept in the iOS Keychain. */
export async function readSettings(): Promise<string | null> {
  return SecureStore.getItemAsync(SETTINGS_KEY);
}

export async function writeSettings(value: string): Promise<void> {
  await SecureStore.setItemAsync(SETTINGS_KEY, value, onlyThisDevice);
}

/** The app ID and the login, which gives access to the Spotify account. */
export async function readSpotify(): Promise<string | null> {
  return SecureStore.getItemAsync(SPOTIFY_KEY);
}

export async function writeSpotify(value: string): Promise<void> {
  await SecureStore.setItemAsync(SPOTIFY_KEY, value, onlyThisDevice);
}

/** The coming weeks of a calendar, which are too large for the Keychain. */
export async function readCalendar(id: string): Promise<string | null> {
  const file = calendarFile(id);
  return file.exists ? file.text() : null;
}

export async function writeCalendar(id: string, value: string): Promise<void> {
  calendarDirectory().create({ intermediates: true, idempotent: true });
  const file = calendarFile(id);
  if (!file.exists) file.create();
  await file.write(value);
}

/** Deletes every other file, including those from removed calendars. */
export async function keepOnlyCalendars(ids: readonly string[]): Promise<void> {
  const directory = calendarDirectory();
  if (!directory.exists) return;
  const kept = ids.map(fileName);
  for (const entry of directory.list()) {
    if (!kept.includes(entry.name)) entry.delete();
  }
}

/** The system may empty this folder and leaves it out of backups. */
const errorLogFile = () => new File(Paths.cache, "error-log.json");
const sharedLogFile = () => new File(Paths.cache, "knuten-fellogg.txt");

/** At once, since the app can be about to close when something goes wrong. */
export function readErrorLog(): string | null {
  const file = errorLogFile();
  return file.exists ? file.textSync() : null;
}

export function writeErrorLog(value: string): void {
  const file = errorLogFile();
  if (!file.exists) file.create({ intermediates: true });
  file.writeSync(value);
}

/** Makes a file for the time it takes to share it, and returns its address. */
export function writeSharedLog(text: string): string {
  const file = sharedLogFile();
  if (!file.exists) file.create({ intermediates: true });
  file.writeSync(text);
  return file.uri;
}

export function deleteSharedLog(): void {
  const file = sharedLogFile();
  if (file.exists) file.delete();
}
