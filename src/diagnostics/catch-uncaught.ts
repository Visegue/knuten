import { reportError } from "./report-error";

type ErrorHandler = (error: unknown, isFatal?: boolean) => void;
type RejectionTracking = {
  allRejections: boolean;
  onUnhandled: (id: number, rejection: unknown) => void;
  onHandled?: (id: number) => void;
};

/** What React Native and Hermes put on the global object, if they do. */
type Engine = {
  ErrorUtils?: {
    getGlobalHandler: () => ErrorHandler | undefined;
    setGlobalHandler: (handler: ErrorHandler) => void;
  };
  HermesInternal?: {
    /** Internal to Hermes, so it can disappear in any version. */
    enablePromiseRejectionTracker?: (tracking: RejectionTracking) => void;
  };
};

function catchErrors({ ErrorUtils }: Engine) {
  if (!ErrorUtils) return;
  const handle = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((error, isFatal) => {
    reportError(error, { area: "app", step: "uncaught" }, isFatal);
    // React Native shows the error, or closes the app if it is fatal.
    handle?.(error, isFatal);
  });
}

function catchRejections({ HermesInternal }: Engine) {
  if (!HermesInternal?.enablePromiseRejectionTracker) return;
  // Hermes has room for one tracker. In development, React Native already has
  // one, so it is called from this one. Finished builds have none.
  const usual: RejectionTracking | null = __DEV__
    ? require("react-native/Libraries/promiseRejectionTrackingOptions").default
    : null;
  HermesInternal.enablePromiseRejectionTracker({
    allRejections: true,
    onUnhandled: (id, rejection) => {
      reportError(rejection, { area: "app", step: "uncaught-promise" });
      usual?.onUnhandled(id, rejection);
    },
    onHandled: (id) => usual?.onHandled?.(id),
  });
}

/** Also saves the errors that nothing else takes care of. Call it once. */
export function catchUncaughtErrors(engine: Engine = globalThis as Engine) {
  for (const start of [catchErrors, catchRejections]) {
    try {
      start(engine);
    } catch (caught) {
      // The app works without this part of the log.
      reportError(caught, { area: "app", step: "uncaught" });
    }
  }
}
