import { addDays, startOfDay, type DayKey } from "@/domain/day";
import { isOnDay, type CalendarEvent } from "@/domain/event";
import type { FamilyMember } from "@/domain/family";
import type { CalendarSource } from "./calendar-source";

/** Invented people. Never put real family data in this repository. */
export const sampleFamily: readonly FamilyMember[] = [
  { id: "maja", name: "Maja", color: "#A2402F" },
  { id: "olle", name: "Olle", color: "#2F6690" },
  { id: "tuva", name: "Tuva", color: "#8A5A00" },
  { id: "sixten", name: "Sixten", color: "#3B6B4A" },
];

const everyone = sampleFamily.map((member) => member.id);

type SampleEvent = {
  /** 0 is Sunday, as in Date.getDay(). */
  weekdays: readonly number[];
  title: string;
  memberIds: readonly string[];
  location?: string;
  /** Decimal hours; an end above 24 is on the next day. Omit for all-day. */
  hours?: readonly [start: number, end: number];
};

const week: readonly SampleEvent[] = [
  {
    weekdays: [1, 2, 3, 4, 5],
    title: "Lämna på förskolan",
    memberIds: ["olle", "sixten"],
    hours: [7.75, 8.25],
  },
  {
    weekdays: [1, 3],
    title: "Fotbollsträning",
    memberIds: ["tuva"],
    location: "Björkvallen",
    hours: [17, 18.5],
  },
  {
    weekdays: [1, 4],
    title: "Tvättstugan",
    memberIds: ["maja"],
    hours: [19, 21],
  },
  {
    weekdays: [2],
    title: "Tandläkare",
    memberIds: ["maja", "tuva"],
    location: "Folktandvården",
    hours: [14.5, 15.25],
  },
  {
    weekdays: [2, 4],
    title: "Körövning",
    memberIds: ["olle"],
    hours: [18.5, 20.5],
  },
  {
    weekdays: [3],
    title: "Biblioteksböcker ska med",
    memberIds: ["tuva"],
  },
  {
    weekdays: [4],
    title: "Simskola",
    memberIds: ["maja", "sixten"],
    location: "Badhuset",
    hours: [16.5, 17.25],
  },
  {
    weekdays: [4, 5],
    title: "Middag med mormor",
    memberIds: everyone,
    hours: [17.75, 19.5],
  },
  {
    weekdays: [5],
    title: "Nattskift",
    memberIds: ["maja"],
    hours: [21, 30],
  },
  {
    weekdays: [6],
    title: "Kalas hos Alva",
    memberIds: ["tuva"],
    hours: [13, 15],
  },
  {
    weekdays: [6],
    title: "Filmkväll",
    memberIds: everyone,
    hours: [18.5, 20.5],
  },
  {
    weekdays: [0],
    title: "Skogspromenad",
    memberIds: everyone,
    hours: [10.5, 12.5],
  },
  {
    weekdays: [0],
    title: "Planera veckan",
    memberIds: ["maja", "olle"],
    hours: [19.5, 20],
  },
];

function atHour(day: DayKey, hour: number): Date {
  const date = startOfDay(day);
  date.setMinutes(hour * 60);
  return date;
}

function createEvent(
  sample: SampleEvent,
  day: DayKey,
  index: number,
): CalendarEvent {
  const details = {
    id: `${day}-${index}`,
    title: sample.title,
    memberIds: sample.memberIds,
    location: sample.location,
  };
  if (!sample.hours) {
    return { ...details, kind: "all-day", firstDay: day, lastDay: day };
  }
  const [start, end] = sample.hours;
  return {
    ...details,
    kind: "timed",
    start: atHour(day, start),
    end: atHour(day, end),
  };
}

function sampleEvents(firstDay: DayKey, lastDay: DayKey): CalendarEvent[] {
  const events: CalendarEvent[] = [];
  // Start a day early to include events that run past midnight.
  for (let day = addDays(firstDay, -1); day <= lastDay; day = addDays(day, 1)) {
    const weekday = startOfDay(day).getDay();
    week.forEach((sample, index) => {
      if (!sample.weekdays.includes(weekday)) return;
      const event = createEvent(sample, day, index);
      if (day >= firstDay || isOnDay(event, firstDay)) events.push(event);
    });
  }
  return events;
}

export const sampleCalendarSource: CalendarSource = {
  loadSaved: async () => null,
  refresh: async (firstDay, lastDay) => ({
    events: sampleEvents(firstDay, lastDay),
    failures: [],
  }),
};
