import type { Href } from "expo-router";
import { useEffect, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { useSpotify } from "@/spotify/spotify-provider";
import { CodeForm } from "./code-form";
import { SettingsPage } from "./settings-page";

/**
 * A page about the accounts, which shows nothing until somebody has written the
 * code. It is asked for each time the Spotify settings are opened, also when
 * the player is unlocked, but not again on the pages in them.
 */
export function SpotifyPage({
  title,
  back,
  children,
}: {
  title: string;
  back: { label: string; href: Href };
  children: ReactNode;
}) {
  const { areSettingsOpen, openSettings, touchSettings, enterSettings } =
    useSpotify();
  useEffect(() => enterSettings(), [enterSettings]);
  return (
    <View
      onStartShouldSetResponderCapture={() => {
        touchSettings();
        return false;
      }}
      style={styles.page}
      testID="spotify-settings"
    >
      {/* The title can be a name, which belongs to what the code protects. */}
      <SettingsPage title={areSettingsOpen ? title : "Spotify"} back={back}>
        {areSettingsOpen ? children : <CodeForm onRight={openSettings} />}
      </SettingsPage>
    </View>
  );
}

const styles = StyleSheet.create({ page: { flex: 1 } });
