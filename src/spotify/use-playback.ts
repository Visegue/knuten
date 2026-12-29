import { useMemo, useState } from "react";

import { createFollower, loading } from "./follow-playback";
import { useSpotify } from "./spotify-provider";
import { useWhileShown } from "./use-while-shown";

/**
 * Follows and controls what the active account plays while the calling view is
 * shown. Nothing is fetched otherwise, and nothing is remembered for longer than
 * the player is there.
 */
export function usePlayback() {
  const { fetchPlayback, checkPlaylist, sendCommand } = useSpotify();
  const [shown, setShown] = useState<{
    owner: object | null;
    view: typeof loading;
  }>({ owner: null, view: loading });
  // These change with the active account, which gets a follower of its own.
  const follower = useMemo(() => {
    const created: ReturnType<typeof createFollower> = createFollower(
      { fetchPlayback, checkPlaylist, sendCommand },
      (view) => setShown({ owner: created, view }),
    );
    return created;
  }, [fetchPlayback, checkPlaylist, sendCommand]);
  useWhileShown(follower);

  // What is left from another account must never be seen, not even at once.
  const view = shown.owner === follower ? shown.view : loading;
  return { ...view, press: follower.press, dismiss: follower.dismiss };
}
