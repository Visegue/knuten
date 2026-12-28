import { Pressable, StyleSheet, Text } from "react-native";

import { colors, fonts, touchTarget } from "@/theme/theme";

type Props = {
  label: string;
  onPress: () => void;
  isDestructive?: boolean;
  isOnDark?: boolean;
  maxFontSizeMultiplier?: number;
};

export function TextButton({
  label,
  onPress,
  isDestructive,
  isOnDark,
  maxFontSizeMultiplier,
}: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={styles.button}
    >
      <Text
        maxFontSizeMultiplier={maxFontSizeMultiplier}
        style={[
          styles.label,
          isDestructive && styles.destructive,
          isOnDark && styles.onDark,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignSelf: "flex-start",
    justifyContent: "center",
    minHeight: touchTarget,
  },
  label: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 17,
    textDecorationLine: "underline",
  },
  destructive: { color: colors.danger },
  onDark: { color: colors.onColor },
});
