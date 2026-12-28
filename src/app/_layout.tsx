import {
  FamiljenGrotesk_400Regular,
  FamiljenGrotesk_500Medium,
  FamiljenGrotesk_700Bold,
  useFonts,
} from "@expo-google-fonts/familjen-grotesk";
import { Stack, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { Platform } from "react-native";

import { FamilyCalendar } from "@/calendar/family-calendar";
import { CrashScreen } from "@/components/crash-screen";
import { KeepScreenAwake } from "@/components/keep-screen-awake";
import { SettingsUnreadable } from "@/components/settings-unreadable";
import { catchUncaughtErrors } from "@/diagnostics/catch-uncaught";
import { reportError, setCurrentPage } from "@/diagnostics/report-error";
import { SettingsProvider } from "@/settings/settings-provider";
import { SpotifyProvider } from "@/spotify/spotify-provider";
import { colors } from "@/theme/theme";
import { useLayout } from "@/theme/use-layout";

catchUncaughtErrors();
void SplashScreen.preventAutoHideAsync();

/** Replaces a page that crashes. The others still work. */
export const unstable_settings = { screenErrorBoundary: CrashScreen };
/** Replaces everything if a part that all pages share crashes. */
export { CrashScreen as ErrorBoundary };

export default function RootLayout() {
  const { isTablet } = useLayout();
  const [fontsLoaded, fontError] = useFonts({
    FamiljenGrotesk_400Regular,
    FamiljenGrotesk_500Medium,
    FamiljenGrotesk_700Bold,
  });
  const isReady = fontsLoaded || fontError !== null;
  const segments = useSegments();

  useEffect(() => setCurrentPage(segments), [segments]);
  useEffect(() => {
    if (fontError) reportError(fontError, { area: "app", step: "load-fonts" });
  }, [fontError]);

  useEffect(() => {
    if (isReady) void SplashScreen.hideAsync();
  }, [isReady]);

  if (!isReady) return null;

  return (
    <SettingsProvider onLoadError={<SettingsUnreadable />}>
      <FamilyCalendar>
        {isTablet && Platform.OS !== "web" && <KeepScreenAwake />}
        <StatusBar style="dark" />
        <SpotifyProvider>
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: colors.background },
            }}
          />
        </SpotifyProvider>
      </FamilyCalendar>
    </SettingsProvider>
  );
}
