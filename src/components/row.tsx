import { useRouter, type Href } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors, fonts, spacing, touchTarget } from "@/theme/theme";

type RowProps = {
  title: string;
  detail?: string;
  /** For a detail that is too long to stand beside the title. */
  isStacked?: boolean;
  color?: string;
  href: Href;
  /** Called before the page is left. */
  onLeave?: () => void;
};

/** Leads to the page where something can be changed. */
export function Row({
  title,
  detail,
  isStacked = false,
  color,
  href,
  onLeave,
}: RowProps) {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[`Ändra ${title}`, detail].filter(Boolean).join(", ")}
      onPress={() => {
        onLeave?.();
        router.push(href);
      }}
      style={styles.row}
    >
      {color && <View style={[styles.dot, { backgroundColor: color }]} />}
      <View style={[styles.texts, isStacked && styles.stacked]}>
        <Text style={[styles.rowTitle, !isStacked && styles.beside]}>
          {title}
        </Text>
        {detail && (
          <Text style={[styles.rowDetail, !isStacked && styles.right]}>
            {detail}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    alignItems: "center",
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    flexDirection: "row",
    gap: spacing.sm,
    minHeight: touchTarget + spacing.sm,
  },
  dot: { borderRadius: 10, height: 20, width: 20 },
  texts: {
    alignItems: "center",
    flex: 1,
    flexDirection: "row",
    gap: spacing.sm,
  },
  stacked: {
    alignItems: "flex-start",
    flexDirection: "column",
    gap: 0,
    paddingVertical: spacing.xs,
  },
  beside: { flex: 1 },
  rowTitle: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 19,
  },
  rowDetail: {
    color: colors.inkMuted,
    flexShrink: 1,
    fontFamily: fonts.regular,
    fontSize: 16,
  },
  right: { textAlign: "right" },
});
