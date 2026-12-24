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
import { Platform } from "react-native";

import { CalendarProvider } from "@/calendar/calendar-provider";
import {
  SampleCalendarSource,
  sampleFamily,
} from "@/calendar/sample-calendar-source";
import { KeepScreenAwake } from "@/components/keep-screen-awake";
import { colors } from "@/theme/theme";
import { useLayout } from "@/theme/use-layout";

void SplashScreen.preventAutoHideAsync();

const calendarSource = new SampleCalendarSource();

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
    <CalendarProvider source={calendarSource} family={sampleFamily}>
      {isTablet && Platform.OS !== "web" && <KeepScreenAwake />}
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      />
    </CalendarProvider>
  );
}
