import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { AppState } from "react-native";

import { reportError } from "@/diagnostics/report-error";
import type { Playback } from "./playback";
import { SpotifyError, type SpotifyProblem } from "./spotify-login";
import { useSpotify } from "./spotify-provider";

/** Spotify does not say how often it may be asked, so this is a careful guess. */
export const PLAYING_INTERVAL = 10_000;
export const IDLE_INTERVAL = 30_000;
const LONGEST_RETRY = 60_000;
/** Long waits are cut up, because timers cannot be set further than 24 days. */
const LONGEST_TIMER = 60 * 60_000;

export type PlaybackState =
  | { status: "loading" }
  | { status: "nothing" }
  | { status: "playback"; playback: Playback }
  | { status: "problem"; problem: SpotifyProblem; retryAt: Date | null };

const loading: PlaybackState = { status: "loading" };

/** Asking again does not help until somebody has done something about these. */
const needsAction: readonly SpotifyProblem[] = [
  "expired",
  "wrong-app-id",
  "not-listed",
];

function nextUpdate(playback: Playback | null): number {
  if (!playback?.isPlaying) return IDLE_INTERVAL;
  const { remaining } = playback;
  // Show the next track soon after this one ends.
  return remaining
    ? Math.min(remaining + 2000, PLAYING_INTERVAL)
    : PLAYING_INTERVAL;
}

/**
 * Follows what the account plays while the calling view is shown. Nothing is
 * fetched or remembered while another page is open or the app is in the
 * background.
 */
export function usePlayback(): PlaybackState {
  const { fetchPlayback } = useSpotify();
  const [state, setState] = useState(loading);

  const follow = useCallback(() => {
    let latest: AbortController | null = null;
    let timer: ReturnType<typeof setTimeout>;
    let failures = 0;

    const update = async () => {
      const { signal } = (latest = new AbortController());
      let delay: number;
      try {
        const playback = await fetchPlayback(signal);
        if (signal.aborted) return;
        failures = 0;
        setState(
          playback ? { status: "playback", playback } : { status: "nothing" },
        );
        delay = nextUpdate(playback);
      } catch (caught) {
        // Also when nobody waits for the answer any more.
        reportError(caught, { area: "player", step: "fetch-playback" });
        if (signal.aborted) return;
        failures += 1;
        const { problem, retryAt = null } =
          caught instanceof SpotifyError ? caught : new SpotifyError("failed");
        delay = Math.max(
          Math.min(PLAYING_INTERVAL * 2 ** (failures - 1), LONGEST_RETRY),
          retryAt ? retryAt.getTime() - Date.now() : 0,
        );
        // One short interruption is not worth replacing the music with an error.
        const isBrief =
          failures === 1 &&
          delay <= PLAYING_INTERVAL &&
          !needsAction.includes(problem);
        setState((current) =>
          isBrief && current.status === "playback"
            ? current
            : { status: "problem", problem, retryAt },
        );
        if (needsAction.includes(problem)) return;
      }
      timer = setTimeout(() => void update(), Math.min(delay, LONGEST_TIMER));
    };
    const stop = () => {
      latest?.abort();
      latest = null;
      clearTimeout(timer);
      setState(loading);
    };

    if (AppState.currentState !== "background") void update();
    const subscription = AppState.addEventListener("change", (appState) => {
      if (appState === "background") stop();
      // The app also becomes active after a glance at the Control Centre.
      if (appState === "active" && !latest) {
        failures = 0;
        void update();
      }
    });
    return () => {
      subscription.remove();
      stop();
    };
  }, [fetchPlayback]);
  useFocusEffect(follow);

  return state;
}
