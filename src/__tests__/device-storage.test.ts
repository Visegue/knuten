import * as SecureStore from "expo-secure-store";

import {
  keepOnlyCalendars,
  readCalendar,
  writeCalendar,
  writeSettings,
  writeSpotify,
} from "@/settings/device-storage";

jest.mock("expo-secure-store", () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: "this device only",
  setItemAsync: jest.fn(),
}));

const mockFiles = new Map<string, string>();
let mockWriteError: Error | null = null;

// Follows expo-file-system 58, where write() and text() are asynchronous.
jest.mock("expo-file-system", () => {
  class File {
    readonly name: string;
    constructor(_directory: unknown, name: string) {
      this.name = name;
    }
    get exists() {
      return mockFiles.has(this.name);
    }
    create() {
      mockFiles.set(this.name, "");
    }
    delete() {
      mockFiles.delete(this.name);
    }
    async text() {
      return mockFiles.get(this.name);
    }
    async write(value: string) {
      await new Promise((resolve) => setTimeout(resolve, 5));
      if (mockWriteError) throw mockWriteError;
      mockFiles.set(this.name, value);
    }
  }
  class Directory {
    exists = true;
    create() {}
    list() {
      return [...mockFiles.keys()].map((name) => new File(this, name));
    }
  }
  return { File, Directory, Paths: { document: "" } };
});

beforeEach(() => {
  mockFiles.clear();
  mockWriteError = null;
});

it.each([
  ["calendar links", writeSettings],
  ["the Spotify login", writeSpotify],
])("keeps %s out of backups", async (_, write) => {
  await write("{}");
  expect(SecureStore.setItemAsync).toHaveBeenLastCalledWith(
    expect.any(String),
    "{}",
    { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY },
  );
});

it("has written the file when it is done", async () => {
  await writeCalendar("a", "innehåll");
  expect(await readCalendar("a")).toBe("innehåll");
});

it("reports that a file could not be written", async () => {
  mockWriteError = new Error("disk full");
  await expect(writeCalendar("a", "innehåll")).rejects.toThrow("disk full");
});

it("deletes other files, including those from older versions", async () => {
  await writeCalendar("a", "1");
  await writeCalendar("b", "2");
  mockFiles.set("a.json", "gammalt format");
  await keepOnlyCalendars(["a"]);
  expect([...mockFiles.keys()]).toEqual(["a.events.json"]);
});
