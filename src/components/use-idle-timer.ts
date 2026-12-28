import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";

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
  const endsAt = useRef(0);
  const restart = useCallback(() => {
    clearTimeout(timer.current);
    if (!isRunning) return;
    endsAt.current = Date.now() + time;
    timer.current = setTimeout(action, time);
  }, [isRunning, time, action]);

  useEffect(() => {
    restart();
    // Timers stand still in the background, but the time there counts too.
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active" || !isRunning) return;
      clearTimeout(timer.current);
      const left = endsAt.current - Date.now();
      if (left <= 0) action();
      else timer.current = setTimeout(action, left);
    });
    return () => {
      subscription.remove();
      clearTimeout(timer.current);
    };
  }, [restart, isRunning, action]);
  return restart;
}
