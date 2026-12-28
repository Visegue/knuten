import { useRouter, type Href } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors, fonts, spacing, touchTarget } from "@/theme/theme";

type RowProps = { title: string; detail?: string; color?: string; href: Href };

/** Leads to the page where something can be changed. */
export function Row({ title, detail, color, href }: RowProps) {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[`Ändra ${title}`, detail].filter(Boolean).join(", ")}
      onPress={() => router.push(href)}
      style={styles.row}
    >
      {color && <View style={[styles.dot, { backgroundColor: color }]} />}
      <Text style={styles.rowTitle}>{title}</Text>
      {detail && <Text style={styles.rowDetail}>{detail}</Text>}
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
  rowTitle: {
    color: colors.ink,
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 19,
  },
  rowDetail: {
    color: colors.inkMuted,
    flexShrink: 1,
    fontFamily: fonts.regular,
    fontSize: 16,
    textAlign: "right",
  },
});
