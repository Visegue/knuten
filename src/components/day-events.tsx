import { StyleSheet, Text, View } from "react-native";

import type { DayKey } from "@/domain/day";
import { eventStatus, type CalendarEvent } from "@/domain/event";
import { describeMembers, type FamilyMember } from "@/domain/family";
import { formatEventTime } from "@/domain/format";
import { colors, fonts, spacing } from "@/theme/theme";
import { EventThread } from "./event-thread";

const sizes = {
  large: {
    title: 24,
    detail: 17,
    knot: 22,
    padding: spacing.md,
    minHeight: 84,
  },
  small: {
    title: 18,
    detail: 15,
    knot: 14,
    padding: spacing.sm,
    minHeight: 60,
  },
} as const;

const TITLE_LINE_HEIGHT = 1.25;

type Props = {
  day: DayKey;
  now: Date;
  /** Already filtered and sorted for the day. */
  events: readonly CalendarEvent[];
  family: readonly FamilyMember[];
  /** The people whose threads are drawn. */
  threads: readonly FamilyMember[];
  size: keyof typeof sizes;
  columnWidth: number;
  emptyText: string;
};

export function DayEvents({
  day,
  now,
  events,
  family,
  threads,
  size,
  columnWidth,
  emptyText,
}: Props) {
  const metrics = sizes[size];

  if (events.length === 0) {
    return (
      <Text style={[styles.empty, { fontSize: metrics.detail }]}>
        {emptyText}
      </Text>
    );
  }

  return (
    <View>
      {events.map((event) => {
        const status = eventStatus(event, now);
        const time = formatEventTime(event, day);
        const people = describeMembers(event.memberIds, family);
        const detail = [people, event.location].filter(Boolean).join(" · ");
        const isOngoing = status === "ongoing" && event.kind === "timed";
        const timeText = isOngoing ? `${time} · Pågår` : time;
        return (
          <View
            key={event.id}
            accessible
            accessibilityLabel={[event.title, timeText, detail]
              .filter(Boolean)
              .join(", ")}
            style={[styles.row, { minHeight: metrics.minHeight }]}
          >
            <EventThread
              threads={threads}
              memberIds={event.memberIds}
              columnWidth={columnWidth}
              knotSize={metrics.knot}
              knotCenter={
                metrics.padding + (metrics.title * TITLE_LINE_HEIGHT) / 2
              }
            />
            <View style={[styles.text, { paddingVertical: metrics.padding }]}>
              <Text
                style={[
                  styles.title,
                  {
                    fontSize: metrics.title,
                    lineHeight: metrics.title * TITLE_LINE_HEIGHT,
                  },
                  status === "past" && styles.past,
                ]}
              >
                {event.title}
              </Text>
              <Text style={[styles.detail, { fontSize: metrics.detail }]}>
                <Text style={[styles.time, isOngoing && styles.ongoing]}>
                  {timeText}
                </Text>
                {detail ? `  ${detail}` : ""}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row" },
  text: { flex: 1, gap: 2, paddingLeft: spacing.md },
  title: { color: colors.ink, fontFamily: fonts.bold },
  past: { color: colors.inkMuted, fontFamily: fonts.regular },
  detail: { color: colors.inkMuted, fontFamily: fonts.regular },
  time: { fontFamily: fonts.medium },
  ongoing: { color: colors.ink, fontFamily: fonts.bold },
  empty: {
    color: colors.inkMuted,
    fontFamily: fonts.regular,
    paddingVertical: spacing.md,
  },
});
