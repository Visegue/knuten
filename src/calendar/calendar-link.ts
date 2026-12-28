import type { DayKey } from "@/domain/day";
import { describeError } from "@/diagnostics/describe-error";
import { KnutenError, type ErrorFacts } from "@/diagnostics/knuten-error";
import { parseIcal, readCalendarName } from "./parse-ical";

const TIMEOUT = 20_000;
/** Protects the panel from running out of memory on a wrong link. */
const MAX_BYTES = 15_000_000;

export type CalendarLinkProblem =
  | "not-a-link"
  | "not-secure"
  | "unreachable"
  | "server-error"
  | "denied"
  | "too-large"
  | "not-a-calendar";

/** The person can have mistyped the link, or the network can be gone. */
const expected: readonly CalendarLinkProblem[] = [
  "not-a-link",
  "not-secure",
  "unreachable",
];

/** Carries no link, so it is safe to log or show. */
export class CalendarLinkError extends KnutenError<CalendarLinkProblem> {
  readonly isExpected: boolean;

  constructor(problem: CalendarLinkProblem, facts?: ErrorFacts) {
    super(`Calendar link problem: ${problem}`, problem, facts);
    this.name = "CalendarLinkError";
    this.isExpected = expected.includes(problem);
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

/** Reads the body in parts, so an oversized one is never held in full. */
async function readBytes(
  response: Response,
  askedAt: number,
): Promise<Uint8Array> {
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    // The parts of a stream can only be read one after another.
    // oxlint-disable-next-line no-await-in-loop
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) {
      throw new CalendarLinkError("too-large", {
        status: response.status,
        duration: Date.now() - askedAt,
        size,
      });
    }
    parts.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

export async function fetchCalendar(
  link: string,
  signal?: AbortSignal,
): Promise<string> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort);
  if (signal?.aborted) abort();
  const timer = setTimeout(abort, TIMEOUT);
  const askedAt = Date.now();
  let bytes: Uint8Array;
  try {
    const response = await fetch(link, {
      credentials: "omit",
      // A redirect could send the calendar over an unencrypted connection.
      redirect: "error",
      signal: controller.signal,
    });
    if (!response.ok) {
      const { status } = response;
      const isDenied = [401, 403, 404, 410].includes(status);
      throw new CalendarLinkError(isDenied ? "denied" : "server-error", {
        status,
        duration: Date.now() - askedAt,
      });
    }
    bytes = await readBytes(response, askedAt);
  } catch (caught) {
    if (caught instanceof CalendarLinkError) throw caught;
    // The original error may contain the link, so it is not passed on.
    throw new CalendarLinkError("unreachable", {
      origin: describeError(caught),
    });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
    // Stops the download when the rest of the response is not wanted.
    abort();
  }
  const text = new TextDecoder().decode(bytes);
  if (!/^\uFEFF?\s*BEGIN:VCALENDAR/i.test(text.slice(0, 100))) {
    throw new CalendarLinkError("not-a-calendar", {
      status: 200,
      duration: Date.now() - askedAt,
      size: bytes.length,
    });
  }
  return text;
}

/** Checks that a link works before it is saved. */
export async function checkCalendarLink(
  input: string,
  today: DayKey,
): Promise<{ link: string; name: string | undefined }> {
  const link = normalizeCalendarLink(input);
  const ical = await fetchCalendar(link);
  try {
    parseIcal(ical, today, today);
  } catch (caught) {
    // The parser's own error can quote private event details.
    throw new CalendarLinkError("not-a-calendar", {
      origin: describeError(caught),
    });
  }
  return { link, name: readCalendarName(ical) };
}
