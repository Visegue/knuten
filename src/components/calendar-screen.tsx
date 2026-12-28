import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { REFRESH_INTERVAL, useCalendar } from "@/calendar/calendar-provider";
import { eventsOnDay, type CalendarEvent } from "@/domain/event";
import type { FamilyMember } from "@/domain/family";
import { formatMoment } from "@/domain/format";
import { colors, fonts, spacing } from "@/theme/theme";
import { useLayout } from "@/theme/use-layout";
import { DayEvents } from "./day-events";
import { Notice } from "./notice";
import { UpcomingDays } from "./upcoming-days";

const TABLET_COLUMN_WIDTH = 76;
const PHONE_COLUMN_WIDTH = 18;

type Props = {
  header: ReactNode;
  events: readonly CalendarEvent[];
  threads: readonly FamilyMember[];
  /** Shown above today's threads. Receives the thread column width on tablets. */
  renderThreadHeads?: (columnWidth: number | undefined) => ReactNode;
  /** Stays below the calendar, which scrolls above it. */
  footer?: ReactNode;
  /** Set when the footer needs the whole screen. The calendar keeps its place. */
  isCovered?: boolean;
};

/** Today beside the coming days on a wall panel, stacked on smaller screens. */
export function CalendarScreen({
  header,
  events,
  threads,
  renderThreadHeads,
  footer,
  isCovered = false,
}: Props) {
  const { now, today, family, failures, savedAt, isSample, isLoading, reload } =
    useCalendar();
  const router = useRouter();
  const { isPanel, isTablet } = useLayout();
  const insets = useSafeAreaInsets();
  const columnWidth = isTablet ? TABLET_COLUMN_WIDTH : PHONE_COLUMN_WIDTH;

  const todayContent = (
    <>
      {header}
      {isSample && (
        <Notice
          text="Det här är exempeldata."
          action={{
            label: "Lägg till er familj",
            onPress: () => router.push("/settings"),
          }}
        />
      )}
      {savedAt && now.getTime() - savedAt.getTime() > REFRESH_INTERVAL && (
        <Notice
          text={`Uppdaterar… Visar händelser hämtade ${formatMoment(savedAt, now)}.`}
        />
      )}
      {failures.length > 0 && (
        <Notice
          isProblem
          text={failures
            .map(({ calendarName, showingFrom }) =>
              showingFrom
                ? `${calendarName} kunde inte uppdateras. Visar händelser hämtade ${formatMoment(showingFrom, now)}.`
                : `${calendarName} kunde inte hämtas.`,
            )
            .join("\n")}
          action={{ label: "Försök igen", onPress: reload }}
        />
      )}
      {renderThreadHeads?.(isTablet ? columnWidth : undefined)}
      {isLoading ? (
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
  const upcoming = !isLoading && (
    <UpcomingDays events={events} threads={threads} />
  );

  const padding = {
    // A footer covers the bottom inset itself.
    paddingBottom: (footer ? 0 : insets.bottom) + spacing.lg,
    paddingLeft: insets.left + (isTablet ? spacing.xl : spacing.md),
    paddingRight: insets.right + (isTablet ? spacing.xl : spacing.md),
    paddingTop: insets.top + spacing.lg,
  };

  return (
    <View style={styles.screen}>
      {isPanel ? (
        <View style={[styles.panels, isCovered && styles.covered]}>
          <View style={styles.todayPanel}>
            <ScrollView contentContainerStyle={padding}>
              {todayContent}
            </ScrollView>
          </View>
          <View style={styles.upcomingPanel}>
            <ScrollView
              contentContainerStyle={[padding, { paddingLeft: spacing.lg }]}
            >
              {upcoming}
            </ScrollView>
          </View>
        </View>
      ) : (
        <ScrollView
          style={[styles.stacked, isCovered && styles.covered]}
          contentContainerStyle={padding}
        >
          {todayContent}
          <View style={styles.stackedUpcoming}>{upcoming}</View>
        </ScrollView>
      )}
      {footer}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  panels: { flex: 1, flexDirection: "row" },
  stacked: { flex: 1 },
  covered: { display: "none" },
  todayPanel: { flex: 3 },
  upcomingPanel: { backgroundColor: colors.surface, flex: 2 },
  stackedUpcoming: { marginTop: spacing.xl },
  loading: {
    color: colors.inkMuted,
    fontFamily: fonts.regular,
    fontSize: 18,
    paddingVertical: spacing.md,
  },
});
