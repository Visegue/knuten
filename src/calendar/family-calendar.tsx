import { useMemo, type ReactNode } from "react";

import { useSettings } from "@/settings/settings-provider";
import { CalendarProvider } from "./calendar-provider";
import { IcalCalendarSource } from "./ical-calendar-source";
import { sampleCalendarSource, sampleFamily } from "./sample-calendar-source";

/** The family's own calendars, or sample data until someone has been added. */
export function FamilyCalendar({ children }: { children: ReactNode }) {
  const { settings } = useSettings();
  const isSample = settings.members.length === 0;
  const source = useMemo(
    () => (isSample ? sampleCalendarSource : new IcalCalendarSource(settings)),
    [isSample, settings],
  );

  return (
    <CalendarProvider
      source={source}
      family={isSample ? sampleFamily : settings.members}
      isSample={isSample}
    >
      {children}
    </CalendarProvider>
  );
}
