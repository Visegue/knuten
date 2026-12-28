import { Linking } from "react-native";

import { reportError } from "@/diagnostics/report-error";

/** Opens another app or page. If that fails, the person sees that it did. */
export function openLink(link: string): void {
  Linking.openURL(link).catch((caught: unknown) =>
    reportError(caught, { area: "app", step: "open-link" }),
  );
}

/** Resolves to false if the Spotify app is not installed on this device. */
export const openSpotifyApp = (): Promise<boolean> =>
  Linking.openURL("spotify:").then(
    () => true,
    () => false,
  );
