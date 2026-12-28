import {
  FamiljenGrotesk_400Regular,
  FamiljenGrotesk_500Medium,
  FamiljenGrotesk_700Bold,
  useFonts,
} from "@expo-google-fonts/familjen-grotesk";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { Platform, StyleSheet, Text } from "react-native";

import { FamilyCalendar } from "@/calendar/family-calendar";
import { KeepScreenAwake } from "@/components/keep-screen-awake";
import { SettingsProvider } from "@/settings/settings-provider";
import { SpotifyProvider } from "@/spotify/spotify-provider";
import { colors, fonts, spacing } from "@/theme/theme";
import { useLayout } from "@/theme/use-layout";

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const { isTablet } = useLayout();
  const [fontsLoaded, fontError] = useFonts({
    FamiljenGrotesk_400Regular,
    FamiljenGrotesk_500Medium,
    FamiljenGrotesk_700Bold,
  });
  const isReady = fontsLoaded || fontError !== null;

  useEffect(() => {
    if (isReady) void SplashScreen.hideAsync();
  }, [isReady]);

  if (!isReady) return null;

  return (
    <SettingsProvider
      onLoadError={
        <Text style={styles.error}>
          Inställningarna gick inte att läsa. Lås upp enheten och starta om
          appen.
        </Text>
      }
    >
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

const styles = StyleSheet.create({
  error: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 20,
    margin: "auto",
    maxWidth: 480,
    padding: spacing.lg,
  },
});
