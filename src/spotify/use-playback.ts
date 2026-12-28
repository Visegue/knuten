import { useState } from "react";

import { createFollower, loading } from "./follow-playback";
import { useSpotify } from "./spotify-provider";
import { useWhileShown } from "./use-while-shown";

/**
 * Follows and controls what the account plays while the calling view is shown.
 * Nothing is fetched or remembered otherwise.
 */
export function usePlayback() {
  const { fetchPlayback, sendCommand } = useSpotify();
  const [view, setView] = useState(loading);
  const [follower] = useState(() =>
    createFollower({ fetchPlayback, sendCommand }, setView),
  );
  useWhileShown(follower);

  return { ...view, press: follower.press, dismiss: follower.dismiss };
}
