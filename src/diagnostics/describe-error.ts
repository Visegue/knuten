import { KnutenError } from "./knuten-error";
import { recognizeMessage } from "./known-messages";

/** A function in the stack, and where in the app's code it was. */
export type Frame = { name: string; position: string | null };

/**
 * What the log keeps about an error. Everything is chosen from known lists or
 * has a fixed form, because Knuten cannot tell a private text from a harmless
 * one. Never add free text from another library or service.
 */
export type ErrorDescription = {
  type: string;
  /** Knuten's own code, such as "server-error". */
  problem?: string;
  /** Codes from Expo and iOS. */
  codes?: string[];
  message?: string;
  status?: number;
  duration?: number;
  size?: number;
  stack?: Frame[];
  cause?: ErrorDescription;
};

const knownTypes: readonly string[] = [
  "AbortError",
  "AggregateError",
  "CalendarLinkError",
  "CodedError",
  "EvalError",
  "FetchError",
  "ParserError",
  "RangeError",
  "ReferenceError",
  "SpotifyError",
  "SyntaxError",
  "TypeError",
  "URIError",
];

const LONGEST_NAME = 100;
const MOST_FRAMES = 200;
const MOST_CAUSES = 5;

/** Expo makes its codes from the names of its own error classes. */
const EXPO_CODE = /^ERR(_[A-Z]+){1,8}$/;

/** What expo-secure-store says for each answer from the iOS Keychain. */
const keychainCodes: readonly (readonly [text: string, code: string])[] = [
  ["Function or operation not implemented.", "errSecUnimplemented"],
  ["I/O error.", "errSecIO"],
  ["File already open with write permission.", "errSecOpWr"],
  [
    "One or more parameters passed to a function were not valid.",
    "errSecParam",
  ],
  ["Failed to allocate memory.", "errSecAllocate"],
  ["User canceled the operation.", "errSecUserCanceled"],
  ["Bad parameter or invalid state for operation.", "errSecBadReq"],
  ["No keychain is available.", "errSecNotAvailable"],
  ["The specified item already exists in the keychain.", "errSecDuplicateItem"],
  [
    "The specified item could not be found in the keychain.",
    "errSecItemNotFound",
  ],
  ["User interaction is not allowed.", "errSecInteractionNotAllowed"],
  ["Unable to decode the provided data.", "errSecDecode"],
  ["Authentication failed.", "errSecAuthFailed"],
];

const isText = (value: unknown): value is string => typeof value === "string";

function findCodes({ code, message }: { code?: unknown; message?: unknown }) {
  const codes = isText(code) && EXPO_CODE.test(code) ? [code] : [];
  if (codes.length > 0 && isText(message)) {
    const keychain = keychainCodes.find(([text]) => message.includes(text));
    if (keychain) codes.push(keychain[1]);
  }
  return codes;
}

/**
 * A line of the stack in Hermes, or in V8, which runs the tests and the web. In
 * development, Expo Router adds the file to the name of a page, such as
 * `SettingsScreen(./settings/index.tsx)`. Anything else that is not a plain
 * name is left out.
 */
const FRAME =
  /^\s+at (?:(?:async |new )*((?:[gs]et )?[\w$.?<>#-]+)(?:\([^()]*\))?(?: \[as [\w$.<>-]+\])? )?\(?(?:native|\S.* \(native|<anonymous>|index \d+|(?:address at )?\S.*?:(\d+:\d+))\)?$/;
const SKIPPED = /^\s+\.\.\. skipping \d+ frames$/;

/**
 * Reads the function names and positions. The stack starts with the message,
 * which can have several lines that look like a stack. If it cannot be told
 * apart with certainty, there is no stack.
 */
function readStack(
  { name, message, stack }: Error,
  constructorName: string,
): Frame[] | undefined {
  if (!isText(stack) || !isText(message)) return undefined;
  // The name can have been changed after the stack was made.
  const headers = [name, constructorName, "Error"].map((title) =>
    message ? `${title}: ${message}` : title,
  );
  const header = headers.find(
    (text) => stack === text || stack.startsWith(`${text}\n`),
  );
  if (header === undefined) return undefined;

  const frames: Frame[] = [];
  const lines = stack.slice(header.length).split("\n").filter(Boolean);
  for (const line of lines) {
    if (SKIPPED.test(line)) continue;
    const frame = FRAME.exec(line);
    if (!frame) return undefined;
    frames.push({
      name: (frame[1] ?? "anonymous").slice(0, LONGEST_NAME),
      position: frame[2] ?? null,
    });
  }
  return frames.length > 0 ? frames.slice(0, MOST_FRAMES) : undefined;
}

/** Picks out what is safe to save about anything that has been thrown. */
export function describeError(caught: unknown, depth = 0): ErrorDescription {
  if (!(caught instanceof Error)) return { type: "Error" };
  const constructorName = String(caught.constructor?.name ?? "");
  const type =
    [caught.name, constructorName].find((name) => knownTypes.includes(name)) ??
    "Error";
  const isOwn = caught instanceof KnutenError;
  const { status, duration, size, origin } = isOwn ? caught.facts : {};
  const codes = findCodes(caught);
  const cause =
    origin ??
    (caught.cause !== undefined && depth < MOST_CAUSES
      ? describeError(caught.cause, depth + 1)
      : undefined);
  const description: ErrorDescription = {
    type,
    problem: isOwn ? caught.problem : undefined,
    codes: codes.length > 0 ? codes : undefined,
    message: isOwn ? caught.message : recognizeMessage(caught.message),
    status,
    duration,
    size,
    stack: readStack(caught, constructorName),
    cause,
  };
  // Without the empty fields, two equal errors are also equal as text.
  return JSON.parse(JSON.stringify(description)) as ErrorDescription;
}

/** Whether the app itself did something wrong, whatever it was doing. */
export const isMistake = ({ type, message }: ErrorDescription): boolean =>
  message !== undefined &&
  ["TypeError", "ReferenceError", "RangeError"].includes(type);
