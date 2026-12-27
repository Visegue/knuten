import { useRouter, type Href } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors, fonts, spacing, touchTarget } from "@/theme/theme";

type Props = {
  title: string;
  back: { label: string; href: Href };
  children: ReactNode;
};

export function SettingsPage({ title, back, children }: Props) {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      style={styles.screen}
      contentContainerStyle={{
        paddingBottom: insets.bottom + spacing.xl,
        paddingLeft: insets.left + spacing.md,
        paddingRight: insets.right + spacing.md,
        paddingTop: insets.top + spacing.lg,
      }}
    >
      <View style={styles.content}>
        <View>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.dismissTo(back.href)}
            style={styles.back}
          >
            <Text style={styles.backText}>‹ {back.label}</Text>
          </Pressable>
          <Text accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
        </View>
        {children}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  content: {
    alignSelf: "center",
    gap: spacing.lg,
    maxWidth: 640,
    width: "100%",
  },
  back: {
    alignSelf: "flex-start",
    justifyContent: "center",
    minHeight: touchTarget,
  },
  backText: { color: colors.ink, fontFamily: fonts.medium, fontSize: 18 },
  title: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 40,
    letterSpacing: -0.5,
  },
});
