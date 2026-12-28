import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { describeLength, formatLength } from "@/domain/format";
import { positionAt, type Playback } from "@/spotify/playback";
import { colors, fonts, spacing, touchTarget } from "@/theme/theme";
import { Adjuster } from "./adjuster";
import { LARGEST_TEXT, type Press } from "./player-parts";

const SECOND = 1000;
/** How far VoiceOver goes at a time, in seconds. */
const SPOKEN_STEP = 15;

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
  press,
}: {
  playback: Playback;
  press: Press;
}) {
  const position = usePosition(playback);
  const [dragged, setDragged] = useState<number | null>(null);
  const { duration, canSeek } = playback;
  if (position === null || !duration) return null;
  // The end itself would start the next track.
  const last = Math.max(1, Math.ceil(duration / SECOND) - 1);
  const played = Math.min(last, Math.floor(position / SECOND));
  const length = Math.floor(duration / SECOND);
  const describe = (seconds: number) =>
    `${describeLength(seconds)} av ${describeLength(length)}`;
  return (
    <View style={styles.time}>
      <Text
        accessibilityElementsHidden
        importantForAccessibility="no"
        maxFontSizeMultiplier={LARGEST_TEXT}
        style={styles.number}
      >
        {formatLength(dragged ?? played)}
      </Text>
      {canSeek ? (
        <Adjuster
          canTap
          label="Tid i låten"
          value={played}
          max={last}
          spokenStep={SPOKEN_STEP}
          describe={describe}
          follow={setDragged}
          choose={(seconds) =>
            press({ type: "seek", position: Math.round(seconds) * SECOND })
          }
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
    minWidth: 44,
  },
  length: { textAlign: "right" },
});
