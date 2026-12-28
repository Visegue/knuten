import {
  createContext,
  use,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { AppState } from "react-native";

import { useNow } from "@/components/use-now";
import { addDays, toDayKey, type DayKey } from "@/domain/day";
import type { CalendarEvent } from "@/domain/event";
import type { FamilyMember } from "@/domain/family";
import { reportError } from "@/diagnostics/report-error";
import type {
  CalendarFailure,
  CalendarSnapshot,
  CalendarSource,
} from "./calendar-source";

export const UPCOMING_DAYS = 6;
export const REFRESH_INTERVAL = 15 * 60_000;

type CalendarState = {
  now: Date;
  today: DayKey;
  family: readonly FamilyMember[];
  events: readonly CalendarEvent[];
  failures: readonly CalendarFailure[];
  /** Set while events from an earlier visit are shown and being updated. */
  savedAt: Date | null;
  isSample: boolean;
  isLoading: boolean;
  reload: () => void;
};

const CalendarContext = createContext<CalendarState | null>(null);

type Props = {
  source: CalendarSource;
  family: readonly FamilyMember[];
  isSample?: boolean;
  children: ReactNode;
};

export function CalendarProvider({
  source,
  family,
  isSample = false,
  children,
}: Props) {
  const now = useNow();
  const today = toDayKey(now);
  // Remembers the source, so events never outlive the settings they came from.
  const [loaded, setLoaded] = useState<{
    source: CalendarSource;
    snapshot: CalendarSnapshot;
  } | null>(null);
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    let isCurrent = true;
    let isUpdated = false;
    let latest: AbortController | null = null;
    const lastDay = addDays(today, UPCOMING_DAYS);
    const refresh = async () => {
      // A slow older fetch must not replace the result of a newer one.
      latest?.abort();
      const { signal } = (latest = new AbortController());
      const snapshot = await source.refresh(today, lastDay, signal);
      if (signal.aborted) return;
      isUpdated = true;
      setLoaded({ source, snapshot });
    };
    const start = async () => {
      const saved = await source.loadSaved(today, lastDay);
      if (!isCurrent) return;
      // Returning to the app can start a refresh before this is done.
      if (saved && !isUpdated) setLoaded({ source, snapshot: saved });
      if (!latest) await refresh();
    };
    const run = (load: () => Promise<void>) =>
      void load().catch((caught: unknown) =>
        reportError(caught, { area: "calendar", step: "load-calendars" }),
      );
    run(start);
    const timer = setInterval(() => run(refresh), REFRESH_INTERVAL);
    // Timers stand still while a phone has the app in the background.
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") run(refresh);
    });
    return () => {
      isCurrent = false;
      latest?.abort();
      clearInterval(timer);
      subscription.remove();
    };
    // reloadCount is only a trigger: changing it loads the events again.
    // oxlint-disable-next-line react/exhaustive-effect-dependencies
  }, [source, today, reloadCount]);

  const snapshot = loaded?.source === source ? loaded.snapshot : null;
  const value = useMemo(
    () => ({
      now,
      today,
      family,
      events: snapshot?.events ?? [],
      failures: snapshot?.failures ?? [],
      savedAt: snapshot?.savedAt ?? null,
      isSample,
      isLoading: snapshot === null,
      reload: () => setReloadCount((count) => count + 1),
    }),
    [now, today, family, snapshot, isSample],
  );

  return <CalendarContext value={value}>{children}</CalendarContext>;
}

export function useCalendar(): CalendarState {
  const state = use(CalendarContext);
  if (!state) throw new Error("useCalendar requires a CalendarProvider");
  return state;
}
