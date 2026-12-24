import { StyleSheet, View } from "react-native";

import type { FamilyMember } from "@/domain/family";
import { colors } from "@/theme/theme";

const THREAD_WIDTH = 3;
const TIE_HEIGHT = 4;

type Props = {
  threads: readonly FamilyMember[];
  memberIds: readonly string[];
  columnWidth: number;
  knotSize: number;
  /** Distance from the top of the row to the centre of the knots. */
  knotCenter: number;
};

/**
 * One coloured thread per person. A knot marks who takes part in the event,
 * and shared events tie their threads together.
 */
export function EventThread({
  threads,
  memberIds,
  columnWidth,
  knotSize,
  knotCenter,
}: Props) {
  const knots = threads.flatMap((member, index) =>
    memberIds.includes(member.id)
      ? [{ member, center: (index + 0.5) * columnWidth }]
      : [],
  );
  const first = knots.at(0);
  const last = knots.at(-1);

  return (
    <View
      style={{ width: threads.length * columnWidth }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    >
      {threads.map((member, index) => (
        <View
          key={member.id}
          style={[
            styles.thread,
            {
              backgroundColor: member.color,
              left: (index + 0.5) * columnWidth - THREAD_WIDTH / 2,
            },
          ]}
        />
      ))}
      {first && last && first !== last && (
        <View
          style={[
            styles.tie,
            {
              left: first.center,
              width: last.center - first.center,
              top: knotCenter - TIE_HEIGHT / 2,
            },
          ]}
        />
      )}
      {knots.map(({ member, center }) => (
        <View
          key={member.id}
          style={[
            styles.knot,
            {
              backgroundColor: member.color,
              borderRadius: knotSize / 2,
              height: knotSize,
              left: center - knotSize / 2,
              top: knotCenter - knotSize / 2,
              width: knotSize,
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  thread: {
    bottom: 0,
    opacity: 0.45,
    position: "absolute",
    top: 0,
    width: THREAD_WIDTH,
  },
  tie: {
    backgroundColor: colors.ink,
    height: TIE_HEIGHT,
    position: "absolute",
  },
  knot: {
    borderColor: colors.surface,
    borderWidth: 2,
    position: "absolute",
  },
});
