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

const initial: DevicesState = { devices: null, isLoading: true, error: null };

/** Fetches the playback devices each time the calling view is shown. */
export function useDevices() {
  const { fetchDevices } = useSpotify();
  const [state, setState] = useState(initial);

  const [loader] = useState(() => {
    let latest: AbortController | null = null;
    const load = async () => {
      latest?.abort();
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
      }
    };
    return {
      load,
      start: () => {
        if (!latest) void load();
      },
      stop: () => {
        latest?.abort();
        latest = null;
        setState(initial);
      },
    };
  });
  useWhileShown(loader);

  const refresh = useCallback(() => void loader.load(), [loader]);
  return { ...state, refresh };
}
