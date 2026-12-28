import { reportError } from "@/diagnostics/report-error";
import type { Command, Playback } from "./playback";
import { SpotifyError, type SpotifyProblem } from "./spotify-login";

/** Spotify does not say how often it may be asked, so this is a careful guess. */
export const PLAYING_INTERVAL = 10_000;
export const IDLE_INTERVAL = 30_000;
const LONGEST_RETRY = 60_000;
/** Long waits are cut up, because timers cannot be set further than 24 days. */
const LONGEST_TIMER = 60 * 60_000;
/** Spotify needs a moment before its answers show what a command did. */
const SETTLING = [300, 700, 1500] as const;
/** How long a refused command is explained. */
const NOTICE_TIME = 10_000;

export type PlaybackState =
  | { status: "loading" }
  | { status: "nothing" }
  | { status: "playback"; playback: Playback }
  | { status: "problem"; problem: SpotifyProblem; retryAt: Date | null };

/** Why a command did nothing. */
export type Refusal = {
  problem: SpotifyProblem;
  /** Null when no command was needed to find out. */
  command: Command | null;
};

type PlaylistCommand = Extract<Command, { type: "playlist" }>;

export type PlayerView = {
  state: PlaybackState;
  /** About the last command, for a short while. */
  refusal: Refusal | null;
  /** A playlist that waits for somebody to choose where to play it. */
  unplaced: PlaylistCommand | null;
};

export const loading: PlayerView = {
  state: { status: "loading" },
  refusal: null,
  unplaced: null,
};

/** Asking again does not help until somebody has done something about these. */
const needsAction: readonly SpotifyProblem[] = [
  "expired",
  "wrong-app-id",
  "not-listed",
];

/** Somebody has to choose a playback device before anything can play. */
export const needsDevice = (problem: SpotifyProblem) =>
  problem === "no-device" || problem === "device-gone";

function nextUpdate(playback: Playback | null): number {
  if (!playback?.isPlaying) return IDLE_INTERVAL;
  const { remaining } = playback;
  // Show the next track soon after this one ends.
  return remaining
    ? Math.min(remaining + 2000, PLAYING_INTERVAL)
    : PLAYING_INTERVAL;
}

const stateOf = (playback: Playback | null): PlaybackState =>
  playback ? { status: "playback", playback } : { status: "nothing" };

const isToggle = ({ type }: Command) => type === "play" || type === "pause";
const isSkip = ({ type }: Command) => type === "next" || type === "previous";
/** Only the last one of these matters when several are waiting. */
const isReplacedBy = (command: Command, other: Command) =>
  isToggle(command) ? isToggle(other) : command.type === other.type;

/** Speakers round the volume to steps of their own. */
const VOLUME_MARGIN = 4;

type Expected = {
  isPlaying?: boolean | undefined;
  device?: string | null;
  volume?: number | undefined;
  /** The volume before it was changed. */
  volumeBefore?: number | null | undefined;
  /** The playlist that should play. */
  context?: string | undefined;
  /** Set when tracks have been skipped, with what played before. */
  otherThan?: Playback | undefined;
  skips?: number;
};

/** What a command should lead to, before Spotify has answered. */
function foresee(playback: Playback, command: Command): Playback {
  const { device } = playback;
  switch (command.type) {
    case "play":
    case "pause":
      return {
        ...playback,
        isPlaying: command.type === "play",
        canToggle: true,
      };
    case "start":
    case "move":
      return {
        ...playback,
        isPlaying: playback.isPlaying || command.type === "start",
        device: { ...command.device, isActive: true },
      };
    case "playlist":
      return {
        ...playback,
        isPlaying: true,
        context: command.uri,
        device: command.device ? { ...command.device, isActive: true } : device,
      };
    case "volume":
      return {
        ...playback,
        device: device && { ...device, volume: command.percent },
      };
    default:
      return playback;
  }
}

type Source = {
  fetchPlayback: (signal: AbortSignal) => Promise<Playback | null>;
  sendCommand: (command: Command) => Promise<void>;
};

/**
 * Follows what an account plays and passes commands on, one at a time. A
 * command shows at once what it should lead to. Spotify's answers replace that
 * as soon as they agree, or when they have had time to.
 */
export function createFollower(
  { fetchPlayback, sendCommand }: Source,
  show: (view: PlayerView) => void,
) {
  let view = loading;
  /** What Spotify last said, whatever is shown. */
  let known: Playback | null = null;
  /** Null when stopped. Aborted when its answer is not wanted any more. */
  let latest: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout>;
  let noticeTimer: ReturnType<typeof setTimeout>;
  let failures = 0;

  /** Commands that have not been sent yet. */
  let waiting: Command[] = [];
  let isSending = false;
  /** What the answers should show once Spotify has caught up. */
  let expected: Expected = {};
  /** The last command since then, if it was to play or pause. */
  let sent: Command["type"] | null = null;
  /** Whether Spotify has accepted a command that may not show yet. */
  let isSettling = false;
  /** Counts starts, so that a command from before a stop changes nothing. */
  let run = 0;

  const update = (change: Partial<PlayerView>) => {
    view = { ...view, ...change };
    show(view);
  };

  const schedule = (delay: number, action: () => void) => {
    clearTimeout(timer);
    timer = setTimeout(action, Math.min(delay, LONGEST_TIMER));
  };

  const hasCaughtUp = (playback: Playback | null): boolean => {
    const { isPlaying, otherThan, device, volume, volumeBefore, context } =
      expected;
    if (!playback) return isPlaying === false;
    if (isPlaying !== undefined && isPlaying !== playback.isPlaying) {
      return false;
    }
    if (device !== undefined && device !== playback.device?.id) return false;
    if (volume !== undefined) {
      const actual = playback.device?.volume;
      if (typeof actual !== "number") return false;
      if (Math.abs(actual - volume) > VOLUME_MARGIN) return false;
      // A small step is within the margin before it has been taken.
      if (actual === volumeBefore && actual !== volume) return false;
    }
    if (context !== undefined && context !== playback.context) return false;
    if (!otherThan) return true;
    return (
      playback.link !== otherThan.link ||
      playback.title !== otherThan.title ||
      // The same track has started over.
      (playback.position ?? 0) < (otherThan.position ?? 0)
    );
  };

  /** `attempt` counts the answers since a command, which can be outdated. */
  const read = async (attempt: number = SETTLING.length): Promise<void> => {
    latest?.abort();
    const { signal } = (latest = new AbortController());
    let delay: number;
    try {
      const playback = await fetchPlayback(signal);
      if (signal.aborted) return;
      failures = 0;
      known = playback;
      // Choosing a device should move this music, not replace it.
      if (playback?.isPlaying && view.unplaced) update({ unplaced: null });
      const nextDelay = SETTLING[attempt];
      const isDone = nextDelay === undefined || hasCaughtUp(playback);
      if (isDone) update({ state: stateOf(playback) });
      // After several skips, another track can be one on the way to the last.
      if (nextDelay !== undefined && (!isDone || (expected.skips ?? 0) > 1)) {
        schedule(nextDelay, () => void read(attempt + 1));
        return;
      }
      expected = {};
      sent = null;
      isSettling = false;
      delay = nextUpdate(playback);
    } catch (caught) {
      // Also when nobody waits for the answer any more.
      reportError(caught, { area: "player", step: "fetch-playback" });
      if (signal.aborted) return;
      const { problem, retryAt = null } =
        caught instanceof SpotifyError ? caught : new SpotifyError("failed");
      const nextDelay = SETTLING[attempt];
      // Until an answer arrives, what is shown is only what was asked for.
      const pause = retryAt ? retryAt.getTime() - Date.now() : 0;
      if (
        nextDelay &&
        pause <= PLAYING_INTERVAL &&
        !needsAction.includes(problem)
      ) {
        schedule(Math.max(nextDelay, pause), () => void read(attempt + 1));
        return;
      }
      failures += 1;
      delay = Math.max(
        Math.min(PLAYING_INTERVAL * 2 ** (failures - 1), LONGEST_RETRY),
        pause,
      );
      // One short interruption is not worth replacing the music with an error.
      const isBrief =
        failures === 1 &&
        delay <= PLAYING_INTERVAL &&
        !needsAction.includes(problem);
      if (!isBrief || view.state.status !== "playback") {
        update({
          state: { status: "problem", problem, retryAt },
          refusal: null,
        });
      }
      if (needsAction.includes(problem)) return;
    }
    schedule(delay, () => void read());
  };

  const explain = (refusal: Refusal) => {
    clearTimeout(noticeTimer);
    update({ refusal });
    noticeTimer = setTimeout(() => update({ refusal: null }), NOTICE_TIME);
  };

  /** False if the answer is not wanted any more or shows a problem. */
  const readForRecovery = async (): Promise<boolean> => {
    const reading = read();
    const mine = latest;
    await reading;
    // Somebody may have pressed something else or left the page.
    return (
      latest === mine &&
      !mine?.signal.aborted &&
      view.state.status !== "problem"
    );
  };

  /** Shows what is really playing after a command that failed. */
  const recover = async (caught: unknown, command: Command) => {
    const wanted = expected;
    const hasDropped = waiting.some((other) => !isToggle(other));
    waiting = [];
    expected = {};
    sent = null;
    const { problem } =
      caught instanceof SpotifyError ? caught : new SpotifyError("failed");
    // Pressing play is refused when the music already plays.
    const canBeDone = problem === "refused" && isToggle(command) && !hasDropped;
    const isUncertain = canBeDone && isSettling;
    update({ state: stateOf(known) });

    if (!(await readForRecovery())) return;
    const judge = () => {
      const isDone =
        canBeDone && wanted.isPlaying === (known?.isPlaying ?? false);
      if (isDone) return;
      explain({ problem, command });
      // With a chosen device, that can be the reason too.
      const isDeviceProblem =
        problem === "refused" || problem === "not-controllable";
      const canMove =
        command.type === "playlist" &&
        !known?.isPlaying &&
        (needsDevice(problem) || (command.device && isDeviceProblem));
      if (canMove) {
        update({ unplaced: command });
      }
    };
    const isLost = failures > 0;
    if (!isUncertain || isLost) judge();
    if (isLost) return;
    // An earlier command may not show in the first answer.
    schedule(SETTLING[2], async () => {
      if ((await readForRecovery()) && isUncertain) judge();
    });
  };

  /** What fails does not stop a playlist that somebody chose after it. */
  const trySending = async (command: Command) => {
    try {
      await sendCommand(command);
    } catch (caught) {
      const isReplaced = waiting.some(({ type }) => type === "playlist");
      if (!isReplaced) throw caught;
      reportError(caught, { area: "player", step: "control-playback" });
    }
  };

  const sendAll = async () => {
    if (isSending) return;
    isSending = true;
    const current = run;
    let next: Command | undefined;
    try {
      while ((next = waiting.shift())) {
        // Spotify does not promise to keep the order of commands sent together.
        // oxlint-disable-next-line no-await-in-loop
        if (next.type !== sent) await trySending(next);
        if (run !== current) return;
        if (isToggle(next)) sent = next.type;
        // Skipping can start the music, and so can Spotify when it moves.
        else if (next.type !== "volume") sent = null;
        isSettling = true;
      }
      isSending = false;
      schedule(SETTLING[0], () => void read(1));
    } catch (caught) {
      reportError(caught, { area: "player", step: "control-playback" });
      if (run !== current) return;
      isSending = false;
      if (next) await recover(caught, next);
    }
  };

  return {
    start() {
      if (latest) return;
      failures = 0;
      void read();
    },
    /** Forgets the music, so that nothing outdated is shown at the next start. */
    stop() {
      run += 1;
      latest?.abort();
      latest = null;
      clearTimeout(timer);
      clearTimeout(noticeTimer);
      known = null;
      waiting = [];
      isSending = false;
      expected = {};
      sent = null;
      isSettling = false;
      view = loading;
      show(view);
    },
    /** Gives up a playlist that waits for a playback device. */
    dismiss() {
      update({ unplaced: null });
    },
    press(command: Command) {
      const { state } = view;
      const playback = state.status === "playback" ? state.playback : null;
      const isStart = ["play", "start", "playlist"].includes(command.type);
      const canStart = state.status === "nothing" && isStart;
      if (!latest || (!playback && !canStart)) return;
      // An answer from before the command would show the wrong thing.
      latest.abort();
      clearTimeout(timer);
      clearTimeout(noticeTimer);
      waiting = waiting.filter(
        (other) => isSkip(other) || !isReplacedBy(command, other),
      );
      waiting.push(command);
      if (isStart || command.type === "pause") {
        expected = { ...expected, isPlaying: isStart };
      }
      if (command.type === "move" || command.type === "start") {
        const { id } = command.device;
        // The volume belonged to the other device.
        expected = {
          ...expected,
          device: id,
          volume: undefined,
          volumeBefore: undefined,
        };
      } else if (command.type === "playlist") {
        const { uri, device } = command;
        expected = {
          isPlaying: true,
          context: uri,
          device: device?.id ?? undefined,
          otherThan: playback ?? undefined,
          // A skip before it can show another track on the way.
          skips: expected.skips && expected.skips + 1,
        };
      } else if (command.type === "volume") {
        const { volumeBefore = playback?.device?.volume } = expected;
        expected = { ...expected, volume: command.percent, volumeBefore };
      } else if (isSkip(command)) {
        // Skipping can also start music that is paused.
        expected = {
          ...expected,
          isPlaying: undefined,
          context: undefined,
          otherThan: playback ?? undefined,
          // A playlist that has not started yet is a step on the way too.
          skips: (expected.skips ?? (expected.context ? 1 : 0)) + 1,
        };
      }
      update({
        // What will start is not known yet.
        state: playback
          ? stateOf(foresee(playback, command))
          : { status: "loading" },
        refusal: null,
        unplaced: null,
      });
      void sendAll();
    },
  };
}
