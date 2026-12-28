import { useCallback, useEffect, useRef, useState } from "react";

import { SpotifyError } from "@/spotify/spotify-login";
import { useSpotify } from "@/spotify/spotify-provider";

/** Whether trying again is useless until somebody has logged in. */
export const needsNewLogin = (problem: unknown) =>
  problem instanceof SpotifyError &&
  ["expired", "wrong-app-id"].includes(problem.problem);

/** Finds out whether the login still works, each time the view is opened. */
export function useLoginCheck(id: string) {
  const { checkLogin } = useSpotify();
  const [problem, setProblem] = useState<unknown>(null);
  const isOpen = useRef(true);
  const check = useCallback(async () => {
    try {
      await checkLogin(id);
    } catch (caught) {
      if (isOpen.current) setProblem(caught);
    }
  }, [checkLogin, id]);

  useEffect(() => {
    isOpen.current = true;
    void check();
    return () => {
      isOpen.current = false;
    };
  }, [check]);

  const checkAgain = () => {
    setProblem(null);
    void check();
  };
  return { problem, checkAgain };
}
