import { Pressable, StyleSheet, Text } from "react-native";

import { colors, fonts, touchTarget } from "@/theme/theme";

type Props = {
  label: string;
  onPress: () => void;
  isDestructive?: boolean;
};

export function TextButton({ label, onPress, isDestructive }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={styles.button}
    >
      <Text style={[styles.label, isDestructive && styles.destructive]}>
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
});
