import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useCalendar } from "@/calendar/calendar-provider";
import { CalendarScreen } from "@/components/calendar-screen";
import { MemberLink } from "@/components/member-link";
import { Player } from "@/components/player";
import { formatDate, formatTime, formatWeekday } from "@/domain/format";
import { useSpotify } from "@/spotify/spotify-provider";
import { colors, fonts, spacing, touchTarget } from "@/theme/theme";
import { useLayout } from "@/theme/use-layout";

export default function FamilyScreen() {
  const { now, today, events, family } = useCalendar();
  const { isTablet } = useLayout();
  const router = useRouter();
  const { account, playerSize } = useSpotify();

  return (
    <CalendarScreen
      events={events}
      threads={family}
      footer={account && <Player account={account} />}
      isCovered={account !== null && playerSize === "large" && !isTablet}
      header={
        <View style={styles.header}>
          <Text style={[styles.clock, isTablet && styles.clockLarge]}>
            {formatTime(now)}
          </Text>
          <View>
            <Text
              accessibilityRole="header"
              style={[styles.weekday, isTablet && styles.weekdayLarge]}
            >
              {formatWeekday(today)}
            </Text>
            <Text style={[styles.date, isTablet && styles.dateLarge]}>
              {formatDate(today)}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Inställningar"
            onPress={() => router.push("/settings")}
            style={styles.settings}
          >
            <View style={styles.settingsLine} />
            <View style={styles.settingsLine} />
            <View style={styles.settingsLine} />
          </Pressable>
        </View>
      }
      renderThreadHeads={(columnWidth) => (
        <View style={[styles.members, !columnWidth && styles.membersSpaced]}>
          {family.map((member) => (
            <MemberLink key={member.id} member={member} width={columnWidth} />
          ))}
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  header: {
    alignItems: "center",
    flexDirection: "row",
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  clock: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 60,
    fontVariant: ["tabular-nums"],
    letterSpacing: -2,
  },
  clockLarge: { fontSize: 112, letterSpacing: -4 },
  weekday: { color: colors.ink, fontFamily: fonts.bold, fontSize: 22 },
  weekdayLarge: { fontSize: 34 },
  date: { color: colors.inkMuted, fontFamily: fonts.regular, fontSize: 18 },
  dateLarge: { fontSize: 26 },
  settings: {
    alignItems: "center",
    gap: 6,
    height: touchTarget,
    justifyContent: "center",
    marginLeft: "auto",
    width: touchTarget,
  },
  settingsLine: { backgroundColor: colors.ink, height: 3, width: 24 },
  members: { flexDirection: "row", paddingBottom: spacing.sm },
  membersSpaced: { gap: spacing.lg },
});
