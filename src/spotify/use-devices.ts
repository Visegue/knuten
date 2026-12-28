import { useCallback, useState } from "react";

import { reportError } from "@/diagnostics/report-error";
import type { PlaybackDevice } from "./devices";
import { SpotifyError } from "./spotify-login";
import { useSpotify } from "./spotify-provider";
import { useWhileShown } from "./use-while-shown";

export type DevicesState = {
  /** Null until the first answer, and after a failure. */
  devices: PlaybackDevice[] | null;
  isLoading: boolean;
  error: SpotifyError | null;
};

/** Asking too early is harmless, since the provider keeps track of the time. */
const LONGEST_TIMER = 60 * 60_000;

const initial: DevicesState = { devices: null, isLoading: true, error: null };

/** Fetches the playback devices each time the calling view is shown. */
export function useDevices() {
  const { fetchDevices } = useSpotify();
  const [state, setState] = useState(initial);

  const [loader] = useState(() => {
    let latest: AbortController | null = null;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      latest?.abort();
      clearTimeout(timer);
      const { signal } = (latest = new AbortController());
      setState(({ devices }) => ({ devices, isLoading: true, error: null }));
      try {
        const devices = await fetchDevices(signal);
        if (signal.aborted) return;
        setState({ devices, isLoading: false, error: null });
      } catch (caught) {
        reportError(caught, { area: "player", step: "fetch-devices" });
        if (signal.aborted) return;
        const error =
          caught instanceof SpotifyError ? caught : new SpotifyError("failed");
        setState({ devices: null, isLoading: false, error });
        if (error.retryAt) {
          const delay = error.retryAt.getTime() - Date.now();
          timer = setTimeout(
            () => void load(),
            Math.min(Math.max(delay, 0), LONGEST_TIMER),
          );
        }
      }
    };
    return {
      load,
      start: () => {
        if (!latest) void load();
      },
      stop: () => {
        latest?.abort();
        clearTimeout(timer);
        latest = null;
        setState(initial);
      },
    };
  });
  useWhileShown(loader);

  const refresh = useCallback(() => void loader.load(), [loader]);
  return { ...state, refresh };
}
