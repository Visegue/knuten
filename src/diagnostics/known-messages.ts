/**
 * Messages from the JavaScript engine, Hermes in the app and V8 in the tests
 * and on the web, and from Knuten itself. Names from the code or the data are
 * replaced, because a property can be named after anything.
 */
const engineMessages: readonly (readonly [form: RegExp, saved: string])[] = [
  [/^undefined is not a function$/, "undefined is not a function"],
  [/^null is not a function$/, "null is not a function"],
  [/^.+ is not a function$/, "… is not a function"],
  [
    /^.+ is not a function \(it is undefined\)$/,
    "… is not a function (it is undefined)",
  ],
  [/^.+ is not a function\. .+$/, "… is not a function"],
  [/^.+ is not a constructor$/, "… is not a constructor"],
  [/^.+ is not iterable$/, "… is not iterable"],
  [
    /^Cannot read propert(?:y '.*' of|ies of) undefined(?: \(reading '.*'\))?$/,
    "Cannot read property '…' of undefined",
  ],
  [
    /^Cannot read propert(?:y '.*' of|ies of) null(?: \(reading '.*'\))?$/,
    "Cannot read property '…' of null",
  ],
  [
    /^Cannot set propert(?:y '.*' of|ies of) undefined(?: \(setting '.*'\))?$/,
    "Cannot set property '…' of undefined",
  ],
  [
    /^Cannot set propert(?:y '.*' of|ies of) null(?: \(setting '.*'\))?$/,
    "Cannot set property '…' of null",
  ],
  [/^Property '.*' doesn't exist$/, "Property '…' doesn't exist"],
  [/^.+ is not defined$/, "Property '…' doesn't exist"],
  [/^Cannot assign to read[- ]only property/, "Cannot assign to '…'"],
  [
    /^Cannot convert undefined (?:value|or null) to object$/,
    "Cannot convert undefined value to object",
  ],
  [/^Cannot convert null value to object$/, "Cannot convert null to object"],
  [/^Object is not a function$/, "Object is not a function"],
  [/^Maximum call stack size exceeded/, "Maximum call stack size exceeded"],
  [/^Invalid array length/, "Invalid array length"],
  [/^Invalid string length/, "Invalid string length"],
  [/^String length exceeds limit/, "String length exceeds limit"],
  [/^(?:Invalid time value|Date value out of bounds)/, "Invalid time value"],
  [/^JSON Parse error: Unexpected end of input/, "JSON: unexpected end"],
  [/^Unexpected end of JSON input/, "JSON: unexpected end"],
  [/^JSON Parse error: /, "JSON: unexpected content"],
  [/^Unexpected (?:token|non-whitespace)[^]*JSON/, "JSON: unexpected content"],
  [/^Expected [^]* in JSON/, "JSON: unexpected content"],
];

/** Fixed texts that Knuten throws itself. */
const ownMessages: readonly string[] = [
  "Rule matches no date",
  "useCalendar requires a CalendarProvider",
  "useSettings requires a SettingsProvider",
  "useSpotify requires a SpotifyProvider",
];

/** The saved form of a known message, or undefined for any other text. */
export function recognizeMessage(message: unknown): string | undefined {
  if (typeof message !== "string") return undefined;
  if (ownMessages.includes(message)) return message;
  return engineMessages.find(([form]) => form.test(message))?.[1];
}
