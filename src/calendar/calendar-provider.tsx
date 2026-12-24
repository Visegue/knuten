import {
  createContext,
  use,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { useNow } from "@/components/use-now";
import { addDays, toDayKey, type DayKey } from "@/domain/day";
import type { CalendarEvent } from "@/domain/event";
import type { FamilyMember } from "@/domain/family";
import type { CalendarSource } from "./calendar-source";

export const UPCOMING_DAYS = 6;
const REFRESH_INTERVAL = 5 * 60_000;

type CalendarState = {
  now: Date;
  today: DayKey;
  family: readonly FamilyMember[];
  events: readonly CalendarEvent[];
  status: "loading" | "ready" | "error";
  reload: () => void;
};

const CalendarContext = createContext<CalendarState | null>(null);

type Props = {
  source: CalendarSource;
  family: readonly FamilyMember[];
  children: ReactNode;
};

export function CalendarProvider({ source, family, children }: Props) {
  const now = useNow();
  const today = toDayKey(now);
  const [events, setEvents] = useState<readonly CalendarEvent[]>([]);
  const [status, setStatus] = useState<CalendarState["status"]>("loading");
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    let isCurrent = true;
    const load = async () => {
      try {
        const loaded = await source.loadEvents(
          today,
          addDays(today, UPCOMING_DAYS),
        );
        if (!isCurrent) return;
        setEvents(loaded);
        setStatus("ready");
      } catch {
        // Events from the last successful load stay on screen.
        if (isCurrent) setStatus("error");
      }
    };
    void load();
    const timer = setInterval(() => void load(), REFRESH_INTERVAL);
    return () => {
      isCurrent = false;
      clearInterval(timer);
    };
    // reloadCount is only a trigger: changing it loads the events again.
    // oxlint-disable-next-line react/exhaustive-effect-dependencies
  }, [source, today, reloadCount]);

  const value = useMemo(
    () => ({
      now,
      today,
      family,
      events,
      status,
      reload: () => setReloadCount((count) => count + 1),
    }),
    [now, today, family, events, status],
  );

  return <CalendarContext value={value}>{children}</CalendarContext>;
}

export function useCalendar(): CalendarState {
  const state = use(CalendarContext);
  if (!state) throw new Error("useCalendar requires a CalendarProvider");
  return state;
}
