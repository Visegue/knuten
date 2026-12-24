import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useCalendar } from "@/calendar/calendar-provider";
import { CalendarScreen } from "@/components/calendar-screen";
import { eventsForMember } from "@/domain/event";
import { formatDate, formatWeekday } from "@/domain/format";
import { colors, fonts, spacing, touchTarget } from "@/theme/theme";

export default function MemberScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { today, events, family } = useCalendar();
  const member = family.find((candidate) => candidate.id === id);

  if (!member) return <Redirect href="/" />;

  return (
    <CalendarScreen
      events={eventsForMember(events, member.id)}
      threads={[member]}
      header={
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.dismissTo("/")}
            style={styles.back}
          >
            <Text style={styles.backText}>‹ Hela familjen</Text>
          </Pressable>
          <Text
            accessibilityRole="header"
            style={[styles.name, { color: member.color }]}
          >
            {member.name}
          </Text>
          <Text style={styles.date}>
            {formatWeekday(today)} {formatDate(today)}
          </Text>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  header: { marginBottom: spacing.lg },
  back: {
    alignSelf: "flex-start",
    justifyContent: "center",
    minHeight: touchTarget,
  },
  backText: { color: colors.ink, fontFamily: fonts.medium, fontSize: 18 },
  name: { fontFamily: fonts.bold, fontSize: 64, letterSpacing: -1.5 },
  date: { color: colors.inkMuted, fontFamily: fonts.regular, fontSize: 20 },
});
