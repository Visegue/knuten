const TIMEOUT = 20_000;
/** Protects the panel from running out of memory on a wrong link. */
const MAX_LENGTH = 15_000_000;

export type CalendarLinkProblem =
  "not-a-link" | "not-secure" | "unreachable" | "denied" | "not-a-calendar";

/** Carries no link, so it is safe to log or show. */
export class CalendarLinkError extends Error {
  constructor(readonly problem: CalendarLinkProblem) {
    super(`Calendar link problem: ${problem}`);
    this.name = "CalendarLinkError";
  }
}

/** Returns an HTTPS link, or throws if the input cannot be used safely. */
export function normalizeCalendarLink(input: string): string {
  const link = input.trim().replace(/^webcals?:\/\//i, "https://");
  if (/^http:\/\//i.test(link)) throw new CalendarLinkError("not-secure");
  if (!/^https:\/\/[^\s/?#@]+\.[^\s/?#@]+\/\S+$/i.test(link)) {
    throw new CalendarLinkError("not-a-link");
  }
  return link;
}

export async function fetchCalendar(link: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT);
  let response: Response;
  let text: string;
  try {
    response = await fetch(link, {
      cache: "no-store",
      signal: controller.signal,
    });
    text = response.ok ? await response.text() : "";
  } catch {
    // The original error may contain the link, so it is not passed on.
    throw new CalendarLinkError("unreachable");
  } finally {
    clearTimeout(timer);
  }
  if ([401, 403, 404, 410].includes(response.status)) {
    throw new CalendarLinkError("denied");
  }
  if (!response.ok) throw new CalendarLinkError("unreachable");
  if (
    text.length > MAX_LENGTH ||
    !/^\uFEFF?\s*BEGIN:VCALENDAR/i.test(text.slice(0, 100))
  ) {
    throw new CalendarLinkError("not-a-calendar");
  }
  return text;
}
