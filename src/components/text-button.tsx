import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, Text } from "react-native";

import { colors, fonts, spacing, touchTarget } from "@/theme/theme";

export type IconName = keyof typeof Ionicons.glyphMap;

type Props = {
  label: string;
  /** Shown before the text, which says the same thing. */
  icon?: IconName;
  onPress: () => void;
  isDestructive?: boolean;
  isOnDark?: boolean;
  maxFontSizeMultiplier?: number;
};

export function TextButton({
  label,
  icon,
  onPress,
  isDestructive,
  isOnDark,
  maxFontSizeMultiplier,
}: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.button}
    >
      {icon && (
        <Ionicons
          name={icon}
          size={22}
          color={isDestructive ? colors.danger : colors.ink}
        />
      )}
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
    alignItems: "center",
    alignSelf: "flex-start",
    flexDirection: "row",
    gap: spacing.sm,
    minHeight: touchTarget,
    minWidth: touchTarget,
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
