import { useCallback, useEffect, useRef } from "react";

/**
 * Runs the action once nobody has touched something for a while. Returns what
 * to call at each touch. The action must be stable between renders.
 */
export function useIdleTimer(
  isRunning: boolean,
  time: number,
  action: () => void,
) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const restart = useCallback(() => {
    clearTimeout(timer.current);
    if (isRunning) timer.current = setTimeout(action, time);
  }, [isRunning, time, action]);
  useEffect(() => {
    restart();
    return () => clearTimeout(timer.current);
  }, [restart]);
  return restart;
}
