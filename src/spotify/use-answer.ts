import { useCallback, useMemo, useState } from "react";

import type { Step } from "@/diagnostics/log-entry";
import { reportError } from "@/diagnostics/report-error";
import { SpotifyError } from "./spotify-login";
import { useWhileShown } from "./use-while-shown";

export type AnswerState<Answer> = {
  /** Null until the first answer, and after a failure. */
  answer: Answer | null;
  isLoading: boolean;
  error: SpotifyError | null;
};

/** Asking too early is harmless, since the provider keeps track of the time. */
const LONGEST_TIMER = 60 * 60_000;

const initial = { answer: null, isLoading: true, error: null };

/**
 * Asks Spotify for something each time the calling view is shown, and forgets
 * it afterwards. Asks again when `fetchAnswer` changes, so keep it stable.
 */
export function useAnswer<Answer>(
  fetchAnswer: (signal: AbortSignal) => Promise<Answer>,
  step: Step,
) {
  const [state, setState] = useState<AnswerState<Answer>>(initial);

  const loader = useMemo(() => {
    let latest: AbortController | null = null;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      latest?.abort();
      clearTimeout(timer);
      const { signal } = (latest = new AbortController());
      setState(({ answer }) => ({ answer, isLoading: true, error: null }));
      try {
        const answer = await fetchAnswer(signal);
        if (signal.aborted) return;
        setState({ answer, isLoading: false, error: null });
      } catch (caught) {
        reportError(caught, { area: "player", step });
        if (signal.aborted) return;
        const error =
          caught instanceof SpotifyError ? caught : new SpotifyError("failed");
        setState({ answer: null, isLoading: false, error });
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
  }, [fetchAnswer, step]);
  useWhileShown(loader);

  const refresh = useCallback(() => void loader.load(), [loader]);
  return { ...state, refresh };
}
