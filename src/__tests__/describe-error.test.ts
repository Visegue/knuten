import { CalendarLinkError } from "@/calendar/calendar-link";
import { describeError } from "@/diagnostics/describe-error";
import { SpotifyError } from "@/spotify/spotify-login";

/** An error as Hermes makes it, where the stack starts with the message. */
function hermesError(message: string, ...lines: string[]): Error {
  const error = new TypeError(message);
  error.stack = [`TypeError: ${message}`, ...lines].join("\n");
  return error;
}

const DEV_SERVER = "http://192.168.1.20:8081/index.bundle?platform=ios";
const APP = "/private/var/containers/Bundle/Application/1F/main.jsbundle";

it("keeps function names and positions but no addresses or paths", () => {
  const error = hermesError(
    "undefined is not a function",
    `    at chooseArtwork (${DEV_SERVER}&dev=true:1204:31)`,
    `    at parsePlayback (address at ${APP}:1:123456)`,
    `    at SettingsScreen(./settings/index.tsx) (${DEV_SERVER}:12:3)`,
    "    at map (native)",
    "    at [Symbol.iterator] (native)",
    "    at Array.forEach (native)",
    `    at ?anon_0_update (address at ${APP}:1:99)`,
    `    at new SpotifyError (address at ${APP}:1:98)`,
    `    at anonymous (${APP}:1:97)`,
    "    ... skipping 12 frames",
    `    at get remaining (${APP}:1:96)`,
  );
  const description = describeError(error);
  expect(description).toEqual({
    type: "TypeError",
    message: "undefined is not a function",
    stack: [
      { name: "chooseArtwork", position: "1204:31" },
      { name: "parsePlayback", position: "1:123456" },
      { name: "SettingsScreen", position: "12:3" },
      { name: "map", position: null },
      { name: "anonymous", position: null },
      { name: "Array.forEach", position: null },
      { name: "?anon_0_update", position: "1:99" },
      { name: "SpotifyError", position: "1:98" },
      { name: "anonymous", position: "1:97" },
      { name: "get remaining", position: "1:96" },
    ],
  });
});

it("reads the stacks of the engine that runs the tests", () => {
  function findTheFamily() {
    return new RangeError("Tuva");
  }
  const { stack } = describeError(findTheFamily());
  expect(stack?.[0]?.name).toBe("findTheFamily");
  expect(stack?.[0]?.position).toMatch(/^\d+:\d+$/);
});

it.each([
  ["Cannot read property 'hemlig' of undefined", "of undefined"],
  ["Cannot read properties of undefined (reading 'hemlig')", "of undefined"],
  ["Property 'hemlig' doesn't exist", "doesn't exist"],
  ["hemlig.sort is not a function (it is undefined)", "is not a function"],
  ["JSON Parse error: Unexpected token: hemlig", "JSON"],
  ["Unexpected token 'h', \"hemlig\" is not valid JSON", "JSON"],
])("keeps a known message without names: %s", (message, kept) => {
  const description = describeError(new TypeError(message));
  expect(description.message).toContain(kept);
  expect(JSON.stringify(description)).not.toContain("hemlig");
});

it("leaves out other messages, codes and names", () => {
  const error = Object.assign(new Error("Simning med Tuva"), {
    name: "Tuva",
    code: "ERR_TUVA_1",
    reason: "Tuva",
  });
  expect(describeError(error)).toEqual({
    type: "Error",
    stack: expect.any(Array),
  });
  expect(JSON.stringify(describeError(error))).not.toContain('Tuva"');
  expect(describeError("Tuva")).toEqual({ type: "Error" });
  expect(describeError(null)).toEqual({ type: "Error" });
});

it("keeps codes from Expo and iOS without their text", () => {
  const error = Object.assign(
    new Error("Tuva\n→ Caused by: User interaction is not allowed."),
    { code: "ERR_KEY_CHAIN" },
  );
  expect(describeError(error)).toMatchObject({
    codes: ["ERR_KEY_CHAIN", "errSecInteractionNotAllowed"],
  });
});

describe("a message that looks like a stack", () => {
  const forged = "Simning\n    at Tuva (/hemlig/plats:1:2)\n    at Bo (native)";

  it("is not read as one", () => {
    const { stack } = describeError(
      hermesError(forged, `    at parseIcal (${APP}:1:5)`),
    );
    expect(stack).toEqual([{ name: "parseIcal", position: "1:5" }]);
  });

  it.each([
    ["the stack has another message", `TypeError: Annat\n    at Tuva (a:1:2)`],
    ["there is no message", `    at Tuva (/hemlig:1:2)`],
    ["the type is unknown", `Tuva: ${forged}\n    at parseIcal (${APP}:1:5)`],
    ["a line cannot be read", `TypeError: ${forged}\nTuva\n    at a (b:1:2)`],
    ["it is not a text", 7],
  ])("gives no stack when %s", (_, stack) => {
    const error = Object.assign(new TypeError(forged), { stack });
    expect(describeError(error)).toEqual({ type: "TypeError" });
  });

  it("is not read as one after the name has changed", () => {
    const error = hermesError(forged, `    at parseIcal (${APP}:1:5)`);
    error.name = "ParserError";
    expect(describeError(error)).toEqual({
      type: "ParserError",
      stack: [{ name: "parseIcal", position: "1:5" }],
    });
  });
});

it("describes the errors underneath, but not forever", () => {
  const error = new Error("Tuva", { cause: new TypeError("Bo") });
  (error.cause as Error).cause = error;
  const text = JSON.stringify(describeError(error));
  expect(text.match(/"type":"TypeError"/g)).toHaveLength(3);
  expect(text).not.toMatch(/Tuva|"Bo/);
});

it("describes Knuten's own errors with their facts", () => {
  expect(
    describeError(
      new CalendarLinkError("server-error", { status: 503, duration: 40 }),
    ),
  ).toMatchObject({
    type: "CalendarLinkError",
    problem: "server-error",
    message: "Calendar link problem: server-error",
    status: 503,
    duration: 40,
  });
  const origin = describeError(new TypeError("undefined is not a function"));
  expect(
    describeError(new SpotifyError("failed", { status: 200, origin })),
  ).toMatchObject({
    type: "SpotifyError",
    problem: "failed",
    status: 200,
    cause: { type: "TypeError", message: "undefined is not a function" },
  });
});
