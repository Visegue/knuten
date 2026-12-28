import Constants from "expo-constants";
import { Platform } from "react-native";

import { readErrorLog, writeErrorLog } from "@/settings/device-storage";
import { createErrorLog } from "./error-log";
import { pages, type Place } from "./log-entry";

const systems: Partial<Record<typeof Platform.OS, string>> = {
  android: "Android",
  ios: "iOS",
};

export const errorLog = createErrorLog({
  // Looked up each time, so that tests can replace them.
  storage: {
    read: () => readErrorLog(),
    write: (value) => writeErrorLog(value),
  },
  installation: {
    version: Constants.expoConfig?.version ?? "okänd",
    system: [systems[Platform.OS] ?? "Webbläsare", Platform.Version]
      .filter(Boolean)
      .join(" "),
    isDevelopment: __DEV__,
  },
  startedAt: Date.now(),
});

let currentPage: string | undefined;

/** The route from its parts, without the IDs that its address holds. */
export function pageOf(segments: readonly string[]): string | undefined {
  const page = `/${segments.join("/")}`;
  return pages.find((known) => known === page);
}

export function setCurrentPage(segments: readonly string[]): void {
  currentPage = pageOf(segments);
}

/**
 * Saves an unexpected error in the log on the device. Expected errors, such as
 * a lost network, are left out. Never throws.
 */
export function reportError(
  caught: unknown,
  place: Place,
  isFatal = false,
): void {
  errorLog.report(caught, { page: currentPage, ...place }, isFatal);
}

/** Reports what goes wrong and passes it on. */
export async function reporting<Result>(
  place: Place,
  action: () => Promise<Result>,
): Promise<Result> {
  try {
    return await action();
  } catch (caught) {
    reportError(caught, place);
    throw caught;
  }
}
