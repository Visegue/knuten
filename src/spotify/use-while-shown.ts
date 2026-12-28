import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { AppState } from "react-native";

/**
 * Runs while the calling view is shown, and stops while another page is open
 * or the app is in the background. Starting again must be harmless.
 */
export function useWhileShown({
  start,
  stop,
}: {
  start: () => void;
  stop: () => void;
}) {
  const follow = useCallback(() => {
    if (AppState.currentState !== "background") start();
    const subscription = AppState.addEventListener("change", (appState) => {
      if (appState === "background") stop();
      // The app also becomes active after a glance at the Control Centre.
      if (appState === "active") start();
    });
    return () => {
      subscription.remove();
      stop();
    };
  }, [start, stop]);
  useFocusEffect(follow);
}
