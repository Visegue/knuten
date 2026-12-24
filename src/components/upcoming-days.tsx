import { StyleSheet, Text, View } from "react-native";

import { UPCOMING_DAYS, useCalendar } from "@/calendar/calendar-provider";
import { addDays, dayRange } from "@/domain/day";
import { eventsOnDay, type CalendarEvent } from "@/domain/event";
import type { FamilyMember } from "@/domain/family";
import { formatDate, formatRelativeDay } from "@/domain/format";
import { colors, fonts, spacing } from "@/theme/theme";
import { DayEvents } from "./day-events";

type Props = {
  events: readonly CalendarEvent[];
  threads: readonly FamilyMember[];
};

export function UpcomingDays({ events, threads }: Props) {
  const { now, today, family } = useCalendar();

  return (
    <View style={styles.days}>
      {dayRange(addDays(today, 1), UPCOMING_DAYS).map((day) => (
        <View key={day}>
          <View style={styles.heading}>
            <Text accessibilityRole="header" style={styles.weekday}>
              {formatRelativeDay(day, today)}
            </Text>
            <Text style={styles.date}>{formatDate(day)}</Text>
          </View>
          <DayEvents
            day={day}
            now={now}
            events={eventsOnDay(events, day)}
            family={family}
            threads={threads}
            size="small"
            columnWidth={18}
            emptyText="Inget inplanerat"
          />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  days: { gap: spacing.lg },
  heading: {
    alignItems: "baseline",
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    paddingBottom: spacing.xs,
  },
  weekday: { color: colors.ink, fontFamily: fonts.bold, fontSize: 20 },
  date: { color: colors.inkMuted, fontFamily: fonts.regular, fontSize: 16 },
});
