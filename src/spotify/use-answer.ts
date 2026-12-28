import { useCallback, useMemo, useState } from "react";

import type { Step } from "@/diagnostics/log-entry";
import { reportError } from "@/diagnostics/report-error";
import { needsAction } from "./follow-playback";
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
 * it afterwards. Starts over when `fetchAnswer` changes, so keep it stable.
 * Asks again every `interval` milliseconds if there is one.
 */
export function useAnswer<Answer>(
  fetchAnswer: (signal: AbortSignal) => Promise<Answer>,
  step: Step,
  interval?: number,
) {
  const [shown, setShown] = useState<{
    owner: unknown;
    state: AnswerState<Answer>;
  }>({ owner: null, state: initial });

  const loader = useMemo(() => {
    const setState = (state: AnswerState<Answer>) =>
      setShown({ owner: fetchAnswer, state });
    let latest: AbortController | null = null;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = (delay: number, action: () => void) => {
      timer = setTimeout(action, Math.min(Math.max(delay, 0), LONGEST_TIMER));
    };
    /** `isQuiet` when nobody has asked, so what is shown stays if it fails. */
    const load = async (isQuiet = false) => {
      latest?.abort();
      clearTimeout(timer);
      const { signal } = (latest = new AbortController());
      // Stopping has already removed an answer to another question.
      setShown(({ state: { answer } }) => ({
        owner: fetchAnswer,
        state: { answer, isLoading: true, error: null },
      }));
      try {
        const answer = await fetchAnswer(signal);
        if (signal.aborted) return;
        setState({ answer, isLoading: false, error: null });
        if (interval) schedule(interval, () => void load(true));
      } catch (caught) {
        reportError(caught, { area: "player", step });
        if (signal.aborted) return;
        const error =
          caught instanceof SpotifyError ? caught : new SpotifyError("failed");
        setShown(({ state: { answer } }) => ({
          owner: fetchAnswer,
          state:
            isQuiet && answer
              ? { answer, isLoading: false, error: null }
              : { answer: null, isLoading: false, error },
        }));
        if (needsAction.includes(error.problem)) return;
        const { retryAt } = error;
        const delay = retryAt ? retryAt.getTime() - Date.now() : interval;
        if (delay !== undefined) schedule(delay, () => void load(isQuiet));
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
  }, [fetchAnswer, step, interval]);
  useWhileShown(loader);

  const refresh = useCallback(() => void loader.load(), [loader]);
  // What is left from another page or account must never be seen.
  const state = shown.owner === fetchAnswer ? shown.state : initial;
  return { ...state, refresh };
}
