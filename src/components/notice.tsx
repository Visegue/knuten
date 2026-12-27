import { StyleSheet, Text, View } from "react-native";

import { colors, fonts, spacing } from "@/theme/theme";
import { TextButton } from "./text-button";

type Props = {
  text: string;
  isProblem?: boolean;
  action?: { label: string; onPress: () => void };
};

export function Notice({ text, isProblem = false, action }: Props) {
  return (
    <View
      style={styles.notice}
      accessibilityRole={isProblem ? "alert" : undefined}
    >
      <Text style={styles.text}>{text}</Text>
      {action && <TextButton label={action.label} onPress={action.onPress} />}
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: spacing.sm,
    columnGap: spacing.md,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    marginBottom: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  text: {
    color: colors.ink,
    flexShrink: 1,
    fontFamily: fonts.medium,
    fontSize: 17,
    paddingVertical: spacing.sm,
  },
});
