import { reportError } from "@/diagnostics/report-error";
import { isLikedSongs } from "./liked-songs";
import {
  goBack,
  isSameTrack,
  positionAt,
  type Command,
  type Playback,
  type PlaylistCommand,
} from "./playback";
import { SpotifyError, type SpotifyProblem } from "./spotify-login";

/** Spotify does not say how often it may be asked, so this is a careful guess. */
export const PLAYING_INTERVAL = 10_000;
export const IDLE_INTERVAL = 30_000;
const LONGEST_RETRY = 60_000;
/** Long waits are cut up, because timers cannot be set further than 24 days. */
const LONGEST_TIMER = 60 * 60_000;
/** Spotify needs a moment before its answers show what a command did. */
const SETTLING = [300, 700, 1500] as const;
/** Some speakers need longer before a playlist starts. */
const STARTING = 4000;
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
export const needsAction: readonly SpotifyProblem[] = [
  "expired",
  "wrong-app-id",
  "not-listed",
  "not-permitted",
];

/** Somebody has to choose a playback device before anything can play. */
export const needsDevice = (problem: SpotifyProblem) =>
  problem === "no-device" || problem === "device-gone";

function nextUpdate(playback: Playback | null): number {
  if (!playback?.isPlaying) return IDLE_INTERVAL;
  const { position, duration } = playback;
  const remaining =
    position === null || duration === null ? 0 : duration - position;
  // Show the next track soon after this one ends.
  return remaining > 0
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

/**
 * Spotify's own count can be behind after going to another place, but hardly
 * ahead. In milliseconds.
 */
const MOST_BEHIND = 3000;
const MOST_AHEAD = 500;

type LikedStart = {
  uri: string;
  at: number;
  /** The source before it, which can be the one of the liked songs already. */
  before: string | null;
  /** When the track before it ends by itself, if it plays. */
  endsAt: number | null;
  /** Whether something else was pressed around it, which can change the track. */
  isMixed: boolean;
};

type Expected = {
  isPlaying?: boolean | undefined;
  device?: string | null;
  volume?: number | undefined;
  /** What should play. */
  playlist?: PlaylistCommand | undefined;
  /** What was chosen just before it, which can still show in the answers. */
  replaced?: PlaylistCommand[];
  /** The last start of the liked songs, also when something was pressed after. */
  likedStart?: LikedStart | undefined;
  /** What is shown after going to another place in it. */
  sought?: Playback | undefined;
  /** The earliest place gone to since the last answer that agreed. */
  earliest?: number | undefined;
  /** Set when tracks have been skipped, with what was heard before. */
  otherThan?: Playback | undefined;
  skips?: number;
};

/** Counts up to now, so that a pause after this is not counted as played. */
function countUp(playback: Playback): Playback {
  const now = Date.now();
  return { ...playback, position: positionAt(playback, now), readAt: now };
}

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
    case "playlist": {
      const { track } = command;
      return {
        ...playback,
        ...(track && {
          kind: "described",
          title: track.title,
          subtitle: track.subtitle,
          // The old one belongs to another track.
          artwork: isSameTrack(track, playback) ? playback.artwork : null,
          link: track.link,
          duration: track.duration,
        }),
        isPlaying: true,
        context: command.uri,
        position: 0,
        canSkipPrevious: !!track && track.position > 0,
        device: command.device ? { ...command.device, isActive: true } : device,
      };
    }
    case "volume":
      return {
        ...playback,
        device: device && { ...device, volume: command.percent },
      };
    case "seek":
      return { ...playback, position: command.position };
    case "next":
      // Another track starts, and then there is one to go back to.
      return { ...playback, position: 0, canSkipPrevious: true };
    case "previous":
      return { ...playback, position: 0 };
  }
}

const hasChanged = (playback: Playback, before: Playback): boolean =>
  playback.link !== before.link ||
  playback.title !== before.title ||
  // The same track has started over.
  (playback.position ?? 0) < (before.position ?? 0);

const mixed = (start: LikedStart | undefined): LikedStart | undefined =>
  start && { ...start, isMixed: true };

/** Whether this is what a command starts, as far as the answer tells. */
const isStarted = (
  { uri, track }: PlaylistCommand,
  playback: Playback,
): boolean => (track ? isSameTrack(track, playback) : uri === playback.context);

type Source = {
  fetchPlayback: (signal: AbortSignal) => Promise<Playback | null>;
  /** Throws if the account no longer has it. */
  checkPlaylist: (command: PlaylistCommand) => Promise<void>;
  sendCommand: (command: Command) => Promise<void>;
};

/**
 * Follows what an account plays and passes commands on, one at a time. A
 * command shows at once what it should lead to. Spotify's answers replace that
 * as soon as they agree, or when they have had time to.
 */
export function createFollower(
  { fetchPlayback, checkPlaylist, sendCommand }: Source,
  show: (view: PlayerView) => void,
) {
  let view = loading;
  /** What Spotify last said, whatever is shown. */
  let known: Playback | null = null;
  /** The last answer with something in it, which can still be shown. */
  let heard: Playback | null = null;
  /**
   * Spotify names another source than the one that was sent when it plays the
   * liked songs. Found out when they start, and kept in memory only.
   */
  let likedSource: { source: string; uri: string } | null = null;
  /** Playlists started from here, which are never the liked songs. */
  const ordinary = new Set<string>();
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

  const startLiked = (
    uri: string,
    last: PlaylistCommand | undefined,
    isMixed: boolean,
  ): LikedStart => {
    // Pressing several times is still one start.
    if (last?.uri === uri && expected.likedStart) return expected.likedStart;
    const { position, duration, readAt, isPlaying } = known ?? {};
    const isTimed = isPlaying && position != null && duration != null;
    return {
      uri,
      at: Date.now(),
      before: heard?.context ?? null,
      endsAt: isTimed ? (readAt ?? 0) + duration - position : null,
      isMixed,
    };
  };

  /** Finds out which source Spotify names for the liked songs. */
  const learnLikedSource = (
    { isPlaying, context, position }: Playback,
    attempt: number,
  ) => {
    const { likedStart } = expected;
    if (!likedStart || !isPlaying || !context || ordinary.has(context)) return;
    const { uri, at, before, endsAt, isMixed } = likedStart;
    // The first answers can be outdated, so what is known counts for more.
    const isKnown = likedSource && likedSource.source !== context;
    if (isKnown && attempt < SETTLING.length) return;
    const now = Date.now();
    // The liked songs can have played before too, and then the track is new.
    const isNew = position !== null && position <= now - at + MOST_AHEAD;
    const isRestart = isNew && !isMixed && (endsAt === null || now < endsAt);
    // Something that has played for longer was started by somebody else.
    const canBeOther = isNew || position === null || expected.sought;
    if (context !== uri && (context === before ? isRestart : canBeOther)) {
      likedSource = { source: context, uri };
    }
  };

  /** Names the liked songs as Knuten does, once their source is known. */
  const recognise = (playback: Playback, attempt: number): Playback => {
    learnLikedSource(playback, attempt);
    return playback.context !== null && playback.context === likedSource?.source
      ? { ...playback, context: likedSource.uri }
      : playback;
  };

  const hasCaughtUp = (playback: Playback | null): boolean => {
    const { isPlaying, otherThan, device, volume, playlist, sought } = expected;
    if (!playback) return isPlaying === false;
    if (isPlaying !== undefined && isPlaying !== playback.isPlaying) {
      return false;
    }
    if (device !== undefined && device !== playback.device?.id) return false;
    // A device can round it, and then this goes on until the last answer. One
    // that is close can also be from an earlier of several small steps.
    if (volume !== undefined && volume !== playback.device?.volume) {
      return false;
    }
    // The source of the liked songs is known by now, or it is uncertain.
    if (playlist && playlist.uri !== playback.context) return false;
    // Another track from the same list can be one that was chosen before.
    if (playlist?.track && !isSameTrack(playlist.track, playback)) return false;
    // Without a skip before it, another track has already taken over.
    if (sought && (otherThan || sought.link === playback.link)) {
      const actual = positionAt(playback, Date.now()) ?? 0;
      const wanted = positionAt(sought, Date.now()) ?? 0;
      if (actual < wanted - MOST_BEHIND) return false;
      if (actual > wanted + MOST_AHEAD) return false;
    }
    return !otherThan || hasChanged(playback, otherThan);
  };

  /** Whether Spotify accepted a playlist, and then nothing came of it. */
  const isMissing = (playback: Playback | null): boolean => {
    const { playlist, replaced = [], isPlaying, otherThan } = expected;
    if (!playlist || !isPlaying) return false;
    if (!playback?.isPlaying) return true;
    // The liked songs can have played before too, and cannot be told from it.
    const { likedStart } = expected;
    const isUncertain =
      isLikedSongs(playlist.uri) &&
      likedStart?.isMixed &&
      likedStart.before === playback.context &&
      !ordinary.has(playback.context ?? "");
    if (isUncertain) return false;
    const { uri, track } = playlist;
    if (
      !isStarted(playlist, playback) &&
      replaced.some((other) => isStarted(other, playback))
    ) {
      return true;
    }
    if (!otherThan || hasChanged(playback, otherThan)) return false;
    // The same track can have started over without showing it.
    const isOther = track !== undefined && !isSameTrack(track, otherThan);
    return uri !== playback.context || isOther;
  };

  /**
   * What an outdated answer can show, before a skip. It can be behind what
   * Knuten has counted, but not behind the last answer or a place gone to.
   */
  const beforeSkip = (): Playback | undefined =>
    heard
      ? { ...heard, position: expected.earliest ?? heard.position }
      : undefined;

  /** `attempt` counts the answers since a command, which can be outdated. */
  const read = async (attempt: number = SETTLING.length): Promise<void> => {
    latest?.abort();
    const { signal } = (latest = new AbortController());
    let delay: number;
    try {
      const answer = await fetchPlayback(signal);
      if (signal.aborted) return;
      const playback = answer && recognise(answer, attempt);
      failures = 0;
      known = playback;
      heard = playback ?? heard;
      // Choosing a device should move this music, not replace it.
      if (playback?.isPlaying && view.unplaced) update({ unplaced: null });
      const isWaiting = isMissing(playback);
      if (isWaiting && attempt === SETTLING.length) {
        schedule(STARTING, () => void read(attempt + 1));
        return;
      }
      const nextDelay = SETTLING[attempt];
      const isDone = nextDelay === undefined || hasCaughtUp(playback);
      if (isDone) update({ state: stateOf(playback) });
      // After several skips, another track can be one on the way to the last.
      if (nextDelay !== undefined && (!isDone || (expected.skips ?? 0) > 1)) {
        schedule(nextDelay, () => void read(attempt + 1));
        return;
      }
      const { playlist } = expected;
      expected = {};
      sent = null;
      isSettling = false;
      // It can still be on its way.
      delay = isWaiting ? PLAYING_INTERVAL : nextUpdate(playback);
      if (isWaiting && playlist) {
        const error = new SpotifyError("refused");
        reportError(error, { area: "player", step: "control-playback" });
        explain({ problem: error.problem, command: playlist });
      }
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

  /** False if the playlist is gone and there is more to do. */
  const canStart = async (command: PlaylistCommand): Promise<boolean> => {
    const current = run;
    try {
      await checkPlaylist(command);
      return true;
    } catch (caught) {
      if (run !== current) return false;
      const isReplaced = waiting.some(({ type }) => type === "playlist");
      if (waiting.length === 0) throw caught;
      reportError(caught, { area: "player", step: "control-playback" });
      if (isReplaced) return false;
      // What was pressed meanwhile is about the music that goes on.
      if (expected.playlist) {
        expected = { ...expected, playlist: undefined, otherThan: undefined };
      }
      explain({ problem: "playlist-gone", command });
      return false;
    }
  };

  const sendAll = async () => {
    if (isSending) return;
    isSending = true;
    const current = run;
    let next: Command | undefined;
    try {
      while ((next = waiting.shift())) {
        // oxlint-disable-next-line no-await-in-loop
        if (next.type === "playlist" && !(await canStart(next))) {
          if (run !== current) return;
          continue;
        }
        // Nobody waits for it any more.
        if (run !== current) return;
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
    /**
     * Forgets the music, so that nothing outdated is shown at the next start.
     * What Knuten has learned about the sources is kept in memory, and a
     * playlist goes on waiting, since the way to its device can be to open
     * Spotify there.
     */
    stop() {
      run += 1;
      latest?.abort();
      latest = null;
      clearTimeout(timer);
      clearTimeout(noticeTimer);
      known = null;
      heard = null;
      waiting = [];
      isSending = false;
      expected = {};
      sent = null;
      isSettling = false;
      view = { ...loading, unplaced: view.unplaced };
      show(view);
    },
    /** Gives up a playlist that waits for a playback device. */
    dismiss() {
      update({ unplaced: null });
    },
    press(pressed: Command) {
      const { state } = view;
      const playback =
        state.status === "playback" ? countUp(state.playback) : null;
      const command =
        pressed.type === "previous" && playback
          ? goBack(playback, Date.now())
          : pressed;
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
        };
      } else if (command.type === "playlist") {
        const { device, uri } = command;
        const isLiked = isLikedSongs(uri);
        if (!isLiked) ordinary.add(uri);
        // It was a playlist of its own after all.
        if (uri === likedSource?.source) likedSource = null;
        const { replaced = [], playlist: last } = expected;
        const steps = expected.skips ?? (expected.playlist ? 1 : 0);
        expected = {
          isPlaying: true,
          playlist: command,
          replaced: last ? [...replaced, last] : replaced,
          likedStart: isLiked
            ? startLiked(uri, last, steps > 0)
            : mixed(expected.likedStart),
          device: device?.id ?? undefined,
          otherThan: beforeSkip(),
          earliest: expected.earliest,
          // What was pressed before it can show another track on the way.
          skips: steps > 0 ? steps + 1 : undefined,
        };
      } else if (command.type === "volume") {
        expected = { ...expected, volume: command.percent };
      } else if (isSkip(command)) {
        const { replaced = [], playlist: last } = expected;
        // Skipping can also start music that is paused.
        expected = {
          ...expected,
          isPlaying: undefined,
          playlist: undefined,
          replaced: last ? [...replaced, last] : replaced,
          likedStart: mixed(expected.likedStart),
          sought: undefined,
          otherThan: beforeSkip(),
          // A playlist that has not started yet is a step on the way too.
          skips: (expected.skips ?? (expected.playlist ? 1 : 0)) + 1,
        };
      }
      const foreseen = playback && foresee(playback, command);
      if (command.type === "seek" && foreseen) {
        const { earliest = heard?.position ?? 0 } = expected;
        expected = {
          ...expected,
          sought: foreseen,
          earliest: Math.min(earliest, command.position),
        };
      }
      update({
        // What will start is not known yet.
        state: foreseen ? stateOf(foreseen) : { status: "loading" },
        refusal: null,
        unplaced: null,
      });
      void sendAll();
    },
  };
}
