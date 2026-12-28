import { toDayKey } from "@/domain/day";
import { describeError, isMistake } from "./describe-error";
import { KnutenError } from "./knuten-error";
import {
  isLogEntry,
  type Installation,
  type LogEntry,
  type Place,
} from "./log-entry";

/** The largest the saved log may be, in bytes. */
export const MAX_SIZE = 1_000_000;
/** A repeated error is only written this often. */
export const REPEAT_INTERVAL = 60_000;
/** Many different errors at once are written together. */
const BURST_INTERVAL = 1000;

/** Where the log is kept. Any of these may throw. */
export type LogStorage = {
  read: () => string | null;
  write: (value: string) => void;
};

type Options = {
  storage: LogStorage;
  installation: Installation;
  startedAt: number;
};

export type ErrorLog = ReturnType<typeof createErrorLog>;

/** Every report compares keys, and a full log has thousands of entries. */
const keys = new WeakMap<LogEntry, string>();

/** Two errors with the same key are the same row in the log. */
export function keyOf(entry: LogEntry): string {
  let key = keys.get(entry);
  if (key === undefined) {
    const { area, step, page, calendar, day, error } = entry;
    const { version, system, isDevelopment } = entry;
    key = JSON.stringify([
      [area, step, page, calendar?.position, calendar?.total, day],
      [version, system, isDevelopment],
      // How long it took and how much arrived differ from time to time.
      { ...error, duration: undefined, size: undefined },
    ]);
    keys.set(entry, key);
  }
  return key;
}

/** The number of bytes in UTF-8, counted high for rare characters. */
function sizeOf(text: string): number {
  let size = 0;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code < 0x80) size += 1;
    else size += code < 0x800 ? 2 : 3;
  }
  return size;
}

/** The newest entries that fit, as text. */
function serialize(entries: readonly LogEntry[]): {
  kept: LogEntry[];
  text: string;
} {
  const kept: LogEntry[] = [];
  const texts: string[] = [];
  let size = 2;
  for (const entry of entries) {
    const text = JSON.stringify(entry);
    size += sizeOf(text) + 1;
    if (size > MAX_SIZE) break;
    kept.push(entry);
    texts.push(text);
  }
  return { kept, text: `[${texts.join(",")}]` };
}

/**
 * Keeps unexpected errors on the device. Reporting never throws and never
 * changes what the caller does, whatever happens to the storage.
 */
export function createErrorLog({ storage, installation, startedAt }: Options) {
  /** The newest first. Null until the saved log has been read. */
  let entries: readonly LogEntry[] | null = null;
  let writtenAt = -Infinity;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let writesAt = Infinity;
  const listeners = new Set<() => void>();
  /** An error can pass several places that report it. */
  const reported = new WeakSet<object>();

  const load = (): readonly LogEntry[] => {
    if (entries) return entries;
    try {
      const saved: unknown = JSON.parse(storage.read() ?? "[]");
      entries = Array.isArray(saved)
        ? saved.filter(isLogEntry).sort((a, b) => b.last - a.last)
        : [];
    } catch {
      // A log that cannot be read is replaced by a new one.
      entries = [];
    }
    return entries;
  };

  const show = (next: readonly LogEntry[]) => {
    entries = next;
    listeners.forEach((listener) => listener());
  };

  const write = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    writesAt = Infinity;
    writtenAt = Date.now();
    const { kept, text } = serialize(load());
    if (kept.length < load().length) show(kept);
    storage.write(text);
  };

  const writeQuietly = () => {
    try {
      write();
    } catch {
      // The log still works until the app closes.
    }
  };

  const writeAfter = (interval: number) => {
    // The clock can have been set back since the last time.
    const at = Math.min(writtenAt, Date.now()) + interval;
    if (at <= Date.now()) {
      writeQuietly();
    } else if (at < writesAt) {
      if (timer) clearTimeout(timer);
      writesAt = at;
      timer = setTimeout(writeQuietly, at - Date.now());
    }
  };

  const add = (caught: unknown, place: Place, isFatal: boolean) => {
    const error = describeError(caught);
    const isExpected = caught instanceof KnutenError && caught.isExpected;
    if (isExpected && !(error.cause && isMistake(error.cause))) return;

    const now = Date.now();
    const entry: LogEntry = {
      ...installation,
      ...place,
      error,
      day: toDayKey(new Date(now)),
      first: now,
      last: now,
      count: 1,
      uptime: now - startedAt,
    };
    const key = keyOf(entry);
    const others = load().filter((other) => keyOf(other) !== key);
    const earlier = load().find((other) => keyOf(other) === key);
    show([
      earlier
        ? { ...entry, first: earlier.first, count: earlier.count + 1 }
        : entry,
      ...others,
    ]);
    // The app may close right after a fatal error.
    if (isFatal) writeQuietly();
    else writeAfter(earlier ? REPEAT_INTERVAL : BURST_INTERVAL);
  };

  return {
    /** Saves the error, unless it is expected or has already been reported. */
    report(caught: unknown, place: Place, isFatal = false): void {
      try {
        if (typeof caught === "object" && caught !== null) {
          if (reported.has(caught)) {
            // It may still be waiting to be written.
            if (isFatal) writeQuietly();
            return;
          }
          reported.add(caught);
        }
        add(caught, place, isFatal);
      } catch {
        // A problem with the log must not become a problem for the family.
      }
    },
    /** The newest first. */
    getEntries: load,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    /** Throws if the saved log could not be emptied. */
    clear(): void {
      const before = load();
      show([]);
      try {
        write();
      } catch (caught) {
        show(before);
        throw caught;
      }
    },
  };
}
