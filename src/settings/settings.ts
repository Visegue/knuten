import type { FamilyMember } from "@/domain/family";

export type CalendarSettings = {
  id: string;
  name: string;
  /** Secret: anyone who has it can read the calendar. Never show or log it. */
  link: string;
  /** "everyone" also covers people added to the family later. */
  assignedTo: "everyone" | readonly string[];
};

export type Settings = {
  members: readonly FamilyMember[];
  calendars: readonly CalendarSettings[];
};

export const emptySettings: Settings = { members: [], calendars: [] };

/** Every colour is readable as text on the app background. */
export const memberColors = [
  { name: "Röd", value: "#A2402F" },
  { name: "Blå", value: "#2F6690" },
  { name: "Ockra", value: "#8A5A00" },
  { name: "Grön", value: "#3B6B4A" },
  { name: "Lila", value: "#6F4A8E" },
  { name: "Rosa", value: "#A83A6B" },
  { name: "Turkos", value: "#1F6E70" },
  { name: "Grå", value: "#4F5B66" },
] as const;

function upsert<Item extends { id: string }>(
  items: readonly Item[],
  item: Item,
): Item[] {
  return items.some(({ id }) => id === item.id)
    ? items.map((existing) => (existing.id === item.id ? item : existing))
    : [...items, item];
}

export const withMember = (
  settings: Settings,
  member: FamilyMember,
): Settings => ({ ...settings, members: upsert(settings.members, member) });

export const withCalendar = (
  settings: Settings,
  calendar: CalendarSettings,
): Settings => ({
  ...settings,
  calendars: [...settings.calendars, calendar],
});

/** Does nothing if the calendar has been removed in the meantime. */
export const replaceCalendar = (
  settings: Settings,
  calendarId: string,
  calendar: CalendarSettings,
): Settings => ({
  ...settings,
  calendars: settings.calendars.map((existing) =>
    existing.id === calendarId ? calendar : existing,
  ),
});

export const withoutCalendar = (
  settings: Settings,
  calendarId: string,
): Settings => ({
  ...settings,
  calendars: settings.calendars.filter(({ id }) => id !== calendarId),
});

/** Calendars that belong to this person and nobody else. */
export function calendarsOnlyFor(
  settings: Settings,
  memberId: string,
): CalendarSettings[] {
  return settings.calendars.filter(
    ({ assignedTo }) =>
      assignedTo !== "everyone" && assignedTo.every((id) => id === memberId),
  );
}

/** Also removes the person's own calendars, whose links would be left behind. */
export function withoutMember(settings: Settings, memberId: string): Settings {
  const orphaned = calendarsOnlyFor(settings, memberId);
  return {
    members: settings.members.filter(({ id }) => id !== memberId),
    calendars: settings.calendars
      .filter((calendar) => !orphaned.includes(calendar))
      .map((calendar) =>
        calendar.assignedTo === "everyone"
          ? calendar
          : {
              ...calendar,
              assignedTo: calendar.assignedTo.filter((id) => id !== memberId),
            },
      ),
  };
}

/** IDs only need to be unique on this device, not unguessable. */
export function createId(): string {
  const random = Math.random().toString(36).slice(2, 10);
  return `${Date.now().toString(36)}-${random}`;
}
