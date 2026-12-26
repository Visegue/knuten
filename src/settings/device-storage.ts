import { Directory, File, Paths } from "expo-file-system";
import * as SecureStore from "expo-secure-store";

const SETTINGS_KEY = "knuten.settings";

const fileName = (id: string) => `${id}.events.json`;
const calendarDirectory = () => new Directory(Paths.document, "calendars");
const calendarFile = (id: string) =>
  new File(calendarDirectory(), fileName(id));

/** Settings contain calendar links, so they are kept in the iOS Keychain. */
export async function readSettings(): Promise<string | null> {
  return SecureStore.getItemAsync(SETTINGS_KEY);
}

export async function writeSettings(value: string): Promise<void> {
  await SecureStore.setItemAsync(SETTINGS_KEY, value, {
    // Keeps the links out of backups and off other devices.
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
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
