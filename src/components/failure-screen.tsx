import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors, fonts, spacing } from "@/theme/theme";
import { ErrorLogView } from "./error-log-view";
import { TextButton } from "./text-button";

type Props = { text: string; retry?: () => void };

/**
 * Says that something went wrong and leads to the log. It shows the log itself,
 * since the settings and the other pages may not work.
 */
export function FailureScreen({ text, retry }: Props) {
  const [showsLog, setShowsLog] = useState(false);
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.page,
        {
          paddingBottom: insets.bottom + spacing.xl,
          paddingLeft: insets.left + spacing.md,
          paddingRight: insets.right + spacing.md,
          paddingTop: insets.top + spacing.xl,
        },
      ]}
    >
      <View style={styles.content}>
        <Text accessibilityRole="alert" style={styles.text}>
          {text}
        </Text>
        <View style={styles.actions}>
          {retry && (
            <TextButton
              icon="refresh-outline"
              label="Försök igen"
              onPress={retry}
            />
          )}
          <TextButton
            icon="bug-outline"
            label={showsLog ? "Dölj felloggen" : "Visa felloggen"}
            onPress={() => setShowsLog(!showsLog)}
          />
        </View>
        {showsLog && <ErrorLogView />}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  page: { flexGrow: 1, justifyContent: "center" },
  content: {
    alignSelf: "center",
    gap: spacing.md,
    maxWidth: 640,
    width: "100%",
  },
  text: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 20,
    lineHeight: 27,
  },
  actions: { columnGap: spacing.lg, flexDirection: "row", flexWrap: "wrap" },
});
