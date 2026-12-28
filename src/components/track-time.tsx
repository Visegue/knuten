import { useEffect, useState } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { describeLength, formatLength } from "@/domain/format";
import { positionAt, type Playback } from "@/spotify/playback";
import { colors, fonts, spacing, touchTarget } from "@/theme/theme";
import { Adjuster } from "./adjuster";
import { LARGEST_TEXT, type Press } from "./player-parts";

const SECOND = 1000;
/** How far VoiceOver goes at a time, in seconds. */
const SPOKEN_STEP = 15;
/** Room for one character of the time. */
const DIGIT = 11;

/** Counts on between the answers, so that Spotify is not asked more often. */
function usePosition(playback: Playback): number | null {
  const [now, setNow] = useState(playback.readAt);
  const { isPlaying, position, duration } = playback;
  const isCounting = isPlaying && position !== null && duration !== null;
  useEffect(() => {
    if (!isCounting) return;
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      const played = positionAt(playback, Date.now()) ?? 0;
      if (duration !== null && played >= duration) return;
      // Changes when a whole second has been played.
      timer = setTimeout(
        () => {
          setNow(Date.now());
          wait();
        },
        SECOND - (played % SECOND),
      );
    };
    wait();
    return () => clearTimeout(timer);
  }, [playback, isCounting, duration]);
  return positionAt(playback, Math.max(now, playback.readAt));
}

function Line({ part }: { part: number }) {
  return (
    <View style={styles.line}>
      <View style={[styles.played, { width: `${part * 100}%` }]} />
    </View>
  );
}

/** Too slim to look like something to drag. Large has the numbers. */
export function TimeLine({ playback }: { playback: Playback }) {
  const position = usePosition(playback);
  const { duration } = playback;
  if (position === null || !duration) return null;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="time-line"
      style={styles.timeLine}
    >
      <Line part={position / duration} />
    </View>
  );
}

/** Shows how much has been played, and goes to another place in it. */
export function TrackTime({
  playback,
  canControl,
  press,
}: {
  playback: Playback;
  canControl: boolean;
  press: Press;
}) {
  const { fontScale } = useWindowDimensions();
  const position = usePosition(playback);
  const [dragged, setDragged] = useState<number | null>(null);
  const { duration, canSeek } = playback;
  if (position === null || !duration) return null;
  const length = Math.max(1, Math.floor(duration / SECOND));
  const played = Math.min(length, Math.floor(position / SECOND));
  // The end itself would start the next track.
  const last = Math.max(0, duration - SECOND);
  // The slider must not move when the time gets longer.
  const minWidth =
    formatLength(length).length * DIGIT * Math.min(fontScale, LARGEST_TEXT);
  const describe = (seconds: number) =>
    `${describeLength(seconds)} av ${describeLength(length)}`;
  const seek = (seconds: number) => {
    const position = Math.min(last, Math.max(0, seconds * SECOND));
    press({ type: "seek", position });
  };
  return (
    <View style={styles.time}>
      <Text
        accessibilityElementsHidden
        importantForAccessibility="no"
        maxFontSizeMultiplier={LARGEST_TEXT}
        style={[styles.number, { minWidth }]}
      >
        {formatLength(dragged ?? played)}
      </Text>
      {canSeek && canControl ? (
        <Adjuster
          canTap
          label="Tid i låten"
          value={played}
          max={length}
          describe={describe}
          follow={setDragged}
          choose={seek}
          change={(direction) => seek(played + direction * SPOKEN_STEP)}
        />
      ) : (
        <View
          accessible
          accessibilityLabel={`Tid i låten: ${describe(played)}`}
          style={styles.fixed}
        >
          <Line part={position / duration} />
        </View>
      )}
      <Text
        accessibilityElementsHidden
        importantForAccessibility="no"
        maxFontSizeMultiplier={LARGEST_TEXT}
        style={[styles.number, styles.length]}
      >
        {formatLength(length)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  line: {
    borderBottomColor: colors.onPlayerMuted,
    borderBottomWidth: 1,
    height: 3,
  },
  timeLine: { marginBottom: spacing.xs },
  played: { backgroundColor: colors.onColor, height: 3 },
  time: {
    alignItems: "center",
    columnGap: spacing.sm,
    flexDirection: "row",
  },
  fixed: { flex: 1, justifyContent: "center", minHeight: touchTarget },
  number: {
    color: colors.onColor,
    fontFamily: fonts.medium,
    fontSize: 16,
    fontVariant: ["tabular-nums"],
  },
  length: { textAlign: "right" },
});
