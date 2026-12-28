import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import { colors, fonts, spacing } from "@/theme/theme";

export function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.heading}>
        {title}
      </Text>
      {children}
    </View>
  );
}

export function Paragraph({ children }: { children: ReactNode }) {
  return <Text style={styles.paragraph}>{children}</Text>;
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  heading: { color: colors.ink, fontFamily: fonts.bold, fontSize: 22 },
  paragraph: {
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 17,
    lineHeight: 25,
  },
});
