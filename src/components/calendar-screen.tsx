import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useCalendar } from "@/calendar/calendar-provider";
import { eventsOnDay, type CalendarEvent } from "@/domain/event";
import type { FamilyMember } from "@/domain/family";
import { colors, fonts, spacing, touchTarget } from "@/theme/theme";
import { useLayout } from "@/theme/use-layout";
import { DayEvents } from "./day-events";
import { UpcomingDays } from "./upcoming-days";

const TABLET_COLUMN_WIDTH = 76;
const PHONE_COLUMN_WIDTH = 18;

type Props = {
  header: ReactNode;
  events: readonly CalendarEvent[];
  threads: readonly FamilyMember[];
  /** Shown above today's threads. Receives the thread column width on tablets. */
  renderThreadHeads?: (columnWidth: number | undefined) => ReactNode;
};

/** Today beside the coming days on a wall panel, stacked on smaller screens. */
export function CalendarScreen({
  header,
  events,
  threads,
  renderThreadHeads,
}: Props) {
  const { now, today, family, status, reload } = useCalendar();
  const { isPanel, isTablet } = useLayout();
  const insets = useSafeAreaInsets();
  const columnWidth = isTablet ? TABLET_COLUMN_WIDTH : PHONE_COLUMN_WIDTH;

  const todayContent = (
    <>
      {header}
      {status === "error" && (
        <View style={styles.error} accessibilityRole="alert">
          <Text style={styles.errorText}>Kalendern kunde inte uppdateras.</Text>
          <Pressable
            accessibilityRole="button"
            onPress={reload}
            style={styles.retry}
          >
            <Text style={styles.retryText}>Försök igen</Text>
          </Pressable>
        </View>
      )}
      {renderThreadHeads?.(isTablet ? columnWidth : undefined)}
      {status === "loading" ? (
        <Text style={styles.loading}>Hämtar kalendern…</Text>
      ) : (
        <DayEvents
          day={today}
          now={now}
          events={eventsOnDay(events, today)}
          family={family}
          threads={threads}
          size={isTablet ? "large" : "small"}
          columnWidth={columnWidth}
          emptyText="Inget inplanerat idag"
        />
      )}
    </>
  );
  const upcoming = status !== "loading" && (
    <UpcomingDays events={events} threads={threads} />
  );

  const padding = {
    paddingBottom: insets.bottom + spacing.lg,
    paddingLeft: insets.left + (isTablet ? spacing.xl : spacing.md),
    paddingRight: insets.right + (isTablet ? spacing.xl : spacing.md),
    paddingTop: insets.top + spacing.lg,
  };

  if (!isPanel) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={padding}>
        {todayContent}
        <View style={styles.stackedUpcoming}>{upcoming}</View>
      </ScrollView>
    );
  }

  return (
    <View style={[styles.screen, styles.panels]}>
      <View style={styles.todayPanel}>
        <ScrollView contentContainerStyle={padding}>{todayContent}</ScrollView>
      </View>
      <View style={styles.upcomingPanel}>
        <ScrollView
          contentContainerStyle={[padding, { paddingLeft: spacing.lg }]}
        >
          {upcoming}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  panels: { flexDirection: "row" },
  todayPanel: { flex: 3 },
  upcomingPanel: { backgroundColor: colors.surface, flex: 2 },
  stackedUpcoming: { marginTop: spacing.xl },
  loading: {
    color: colors.inkMuted,
    fontFamily: fonts.regular,
    fontSize: 18,
    paddingVertical: spacing.md,
  },
  error: {
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: spacing.sm,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md,
    justifyContent: "space-between",
    marginBottom: spacing.md,
    paddingHorizontal: spacing.md,
  },
  errorText: { color: colors.ink, fontFamily: fonts.medium, fontSize: 17 },
  retry: { justifyContent: "center", minHeight: touchTarget },
  retryText: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 17,
    textDecorationLine: "underline",
  },
});
