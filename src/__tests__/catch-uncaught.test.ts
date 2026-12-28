import { catchUncaughtErrors } from "@/diagnostics/catch-uncaught";
import { errorLog } from "@/diagnostics/report-error";

jest.mock("@/settings/device-storage", () =>
  jest.requireActual("@/settings/device-storage.web"),
);
const mockUsual = { onUnhandled: jest.fn(), onHandled: jest.fn() };
jest.mock("react-native/Libraries/promiseRejectionTrackingOptions", () => ({
  default: mockUsual,
}));

const usualHandler = jest.fn();
let handler: (error: unknown, isFatal?: boolean) => void;
const ErrorUtils = {
  getGlobalHandler: () => usualHandler,
  setGlobalHandler: (next: typeof handler) => {
    handler = next;
  },
};
type Tracking = {
  allRejections: boolean;
  onUnhandled: (id: number, rejection: unknown) => void;
  onHandled: (id: number) => void;
};

beforeEach(() => {
  jest.clearAllMocks();
  errorLog.clear();
});

it("saves an uncaught error and passes it on to React Native", () => {
  catchUncaughtErrors({ ErrorUtils });
  const error = new TypeError("undefined is not a function");
  handler(error, true);
  expect(errorLog.getEntries()).toMatchObject([
    { area: "app", step: "uncaught", error: { type: "TypeError" } },
  ]);
  expect(usualHandler).toHaveBeenCalledWith(error, true);
});

it.each([true, false])(
  "saves an unhandled rejection, in development: %s",
  (isDevelopment) => {
    const enable = jest.fn();
    const mode = jest.replaceProperty(
      globalThis as unknown as { __DEV__: boolean },
      "__DEV__",
      isDevelopment,
    );
    catchUncaughtErrors({
      HermesInternal: { enablePromiseRejectionTracker: enable },
    });
    mode.restore();
    const tracking = enable.mock.calls[0][0] as Tracking;
    const error = new TypeError("Tuva");
    expect(tracking.allRejections).toBe(true);
    tracking.onUnhandled(7, error);
    tracking.onHandled(7);
    expect(errorLog.getEntries()).toMatchObject([
      { step: "uncaught-promise", error: { type: "TypeError" } },
    ]);
    // Only development builds have a tracker of their own to keep.
    const calls = isDevelopment ? [[7, error]] : [];
    expect(mockUsual.onUnhandled.mock.calls).toEqual(calls);
    expect(mockUsual.onHandled).toHaveBeenCalledTimes(calls.length);
  },
);

it("starts without what is missing in the engine", () => {
  expect(() => catchUncaughtErrors({})).not.toThrow();
  expect(() => catchUncaughtErrors({ HermesInternal: {} })).not.toThrow();
  const enablePromiseRejectionTracker = () => {
    throw new Error("removed");
  };
  expect(() =>
    catchUncaughtErrors({ HermesInternal: { enablePromiseRejectionTracker } }),
  ).not.toThrow();
});
