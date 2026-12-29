import type { ErrorDescription, Frame } from "./describe-error";

/** The parts of the app, with the names shown in the log. */
export const areas = {
  app: "Appen",
  calendar: "Kalendern",
  player: "Spelaren",
  "spotify-login": "Spotify-inloggningen",
  settings: "Inställningarna",
  storage: "Lagringen",
  view: "En vy",
} as const;
export type Area = keyof typeof areas;

/** What the app was doing, with the names shown in the log. */
export const steps = {
  "clear-log": "rensa felloggen",
  "check-calendar-link": "kontrollera en kalenderadress",
  "check-login": "kontrollera inloggningen",
  connect: "koppla ett konto",
  "control-playback": "styra musiken",
  copy: "kopiera",
  "delete-calendars": "radera sparade händelser",
  "fetch-calendar": "hämta en kalender",
  "fetch-devices": "hämta uppspelningsenheter",
  "fetch-playback": "hämta vad som spelas",
  "fetch-playlists": "hämta spellistor",
  "fetch-tracks": "hämta låtar",
  "load-calendars": "visa kalendrarna",
  "load-fonts": "läsa in typsnitt",
  "open-link": "öppna en länk",
  "read-calendar": "läsa sparade händelser",
  "read-event": "läsa en händelse",
  "read-settings": "läsa inställningarna",
  "read-spotify": "läsa Spotify-kopplingen",
  render: "visa sidan",
  "save-settings": "ändra inställningarna",
  "share-log": "dela felloggen",
  uncaught: "fel som inget tog hand om",
  "uncaught-promise": "asynkront fel som inget tog hand om",
  "write-calendar": "spara händelser",
  "write-settings": "spara inställningarna",
  "write-spotify": "spara Spotify-kopplingen",
} as const;
export type Step = keyof typeof steps;

/** The routes of the app. The log never holds the address of a page. */
export const pages = [
  "/",
  "/member/[id]",
  "/settings",
  "/settings/calendar/[id]",
  "/settings/member/[id]",
  "/settings/spotify",
  "/settings/spotify/account/[id]",
  "/settings/spotify/add",
  "/settings/spotify/guide",
  "/settings/spotify/terms",
  "/settings/troubleshooting",
  "/unlock",
] as const;

/** Which calendar it was, by its place in the settings and not by its name. */
export type CalendarPlace = { position: number; total: number };

export type Place = {
  area: Area;
  step: Step;
  calendar?: CalendarPlace;
  page?: string;
};

export type Installation = {
  /** The version of Knuten. */
  version: string;
  /** Such as "iOS 26.2". */
  system: string;
  isDevelopment: boolean;
};

export type LogEntry = Place &
  Installation & {
    error: ErrorDescription;
    /** The day of the first time. Repeats are counted per day. */
    day: string;
    /** Times are in milliseconds since 1970. */
    first: number;
    last: number;
    count: number;
    /** How long the app had been running the last time, in milliseconds. */
    uptime: number;
  };

type Fields = Record<string, unknown>;
const isFields = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isOptional = (value: unknown, type: "string" | "number") =>
  value === undefined || typeof value === type;

const isFrame = (value: unknown): value is Frame =>
  isFields(value) &&
  typeof value.name === "string" &&
  (value.position === null || typeof value.position === "string");

function isDescription(value: unknown): value is ErrorDescription {
  if (!isFields(value)) return false;
  const { type, problem, codes, message, stack, cause } = value;
  return (
    typeof type === "string" &&
    [problem, message].every((text) => isOptional(text, "string")) &&
    [value.status, value.duration, value.size].every((number) =>
      isOptional(number, "number"),
    ) &&
    (codes === undefined ||
      (Array.isArray(codes) &&
        codes.every((code) => typeof code === "string"))) &&
    (stack === undefined || (Array.isArray(stack) && stack.every(isFrame))) &&
    (cause === undefined || isDescription(cause))
  );
}

/** Checks something read from the device, which can be damaged. */
export function isLogEntry(value: unknown): value is LogEntry {
  if (!isFields(value)) return false;
  const { calendar } = value;
  return (
    Object.keys(areas).includes(String(value.area)) &&
    Object.keys(steps).includes(String(value.step)) &&
    isOptional(value.page, "string") &&
    [value.day, value.version, value.system].every(
      (text) => typeof text === "string",
    ) &&
    typeof value.isDevelopment === "boolean" &&
    [value.first, value.last, value.count, value.uptime].every(
      (number) =>
        typeof number === "number" && !Number.isNaN(new Date(number).getTime()),
    ) &&
    (calendar === undefined ||
      (isFields(calendar) &&
        typeof calendar.position === "number" &&
        typeof calendar.total === "number")) &&
    isDescription(value.error)
  );
}
