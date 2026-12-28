import * as Clipboard from "expo-clipboard";
import { useEffect, useState } from "react";
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { colors, fonts, spacing, touchTarget } from "@/theme/theme";

const CONFIRMATION_TIME = 3000;

type Props = { label: string; value: string };

/** A value to paste into another app or page. */
export function CopyField({ label, value }: Props) {
  const [isCopied, setIsCopied] = useState(false);

  // Another field may be copied next, so the confirmation must not stay.
  useEffect(() => {
    if (!isCopied) return;
    const timer = setTimeout(() => setIsCopied(false), CONFIRMATION_TIME);
    return () => clearTimeout(timer);
  }, [isCopied]);

  const copy = async () => {
    await Clipboard.setStringAsync(value);
    setIsCopied(true);
    AccessibilityInfo.announceForAccessibility(`${label} kopierat`);
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Kopiera ${label}: ${value}`}
      onPress={() => void copy()}
      style={styles.field}
    >
      <View style={styles.texts}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.value}>{value}</Text>
      </View>
      <Text style={styles.action}>{isCopied ? "Kopierat" : "Kopiera"}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  field: {
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: spacing.sm,
    flexDirection: "row",
    gap: spacing.md,
    minHeight: touchTarget,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  texts: { flex: 1 },
  label: { color: colors.inkMuted, fontFamily: fonts.regular, fontSize: 16 },
  value: { color: colors.ink, fontFamily: fonts.medium, fontSize: 18 },
  action: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 17,
    textDecorationLine: "underline",
  },
});
