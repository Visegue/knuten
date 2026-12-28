import Slider from "@react-native-community/slider";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { colors, touchTarget } from "@/theme/theme";

/** A slider that only reports where it was let go. */
export function Adjuster({
  label,
  value,
  max,
  spokenStep,
  describe,
  follow,
  choose,
  canTap = false,
}: {
  label: string;
  value: number;
  max: number;
  /** How far VoiceOver goes at a time. */
  spokenStep: number;
  describe: (value: number) => string;
  /** Told where the finger is, and null when it has been lifted. */
  follow: (value: number | null) => void;
  choose: (value: number) => void;
  /** Whether a tap beside the thumb goes there on iOS too. */
  canTap?: boolean;
}) {
  const [dragged, setDragged] = useState<number | null>(null);
  const drag = (next: number | null) => {
    setDragged(next);
    follow(next);
  };
  return (
    // The slider itself says nothing useful to VoiceOver.
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: describe(value) }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={({ nativeEvent: { actionName } }) => {
        const step = actionName === "increment" ? spokenStep : -spokenStep;
        choose(Math.min(max, Math.max(0, value + step)));
      }}
      style={styles.adjuster}
    >
      <Slider
        testID={label}
        minimumValue={0}
        maximumValue={max}
        step={1}
        value={dragged ?? value}
        tapToSeek={canTap}
        onSlidingStart={drag}
        onValueChange={drag}
        onSlidingComplete={(next) => {
          drag(null);
          choose(next);
        }}
        minimumTrackTintColor={colors.onColor}
        maximumTrackTintColor={colors.onPlayerMuted}
        thumbTintColor={colors.onColor}
        style={styles.slider}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  adjuster: { flex: 1, justifyContent: "center", minHeight: touchTarget },
  slider: { height: touchTarget, width: "100%" },
});
