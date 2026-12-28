import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { AppState } from "react-native";

import { createFollower, loading } from "./follow-playback";
import { useSpotify } from "./spotify-provider";

/**
 * Follows and controls what the account plays while the calling view is shown.
 * Nothing is fetched or remembered while another page is open or the app is in
 * the background.
 */
export function usePlayback() {
  const { fetchPlayback, sendCommand } = useSpotify();
  const [view, setView] = useState(loading);
  const [follower] = useState(() =>
    createFollower({ fetchPlayback, sendCommand }, setView),
  );

  const follow = useCallback(() => {
    if (AppState.currentState !== "background") follower.start();
    const subscription = AppState.addEventListener("change", (appState) => {
      if (appState === "background") follower.stop();
      // The app also becomes active after a glance at the Control Centre.
      if (appState === "active") follower.start();
    });
    return () => {
      subscription.remove();
      follower.stop();
    };
  }, [follower]);
  useFocusEffect(follow);

  return { ...view, press: follower.press };
}
