/** A calendar day in the device's time zone, formatted as YYYY-MM-DD. */
export type DayKey = string;

export function toDayKey(date: Date): DayKey {
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Local midnight at the start of the day. */
export function startOfDay(day: DayKey): Date {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date);
}

/** Calendar arithmetic, so days with a daylight-saving change stay correct. */
export function addDays(day: DayKey, amount: number): DayKey {
  const date = startOfDay(day);
  date.setDate(date.getDate() + amount);
  return toDayKey(date);
}

/** Whole days from one day to another, negative when the second is earlier. */
export function daysBetween(from: DayKey, to: DayKey): number {
  // Days in UTC always have 24 hours.
  return (Date.parse(to) - Date.parse(from)) / 86_400_000;
}

export function dayRange(from: DayKey, count: number): DayKey[] {
  return Array.from({ length: count }, (_, index) => addDays(from, index));
}
