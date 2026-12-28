import { useSegments, type ErrorBoundaryProps } from "expo-router";
import { useEffect } from "react";

import { pageOf, reportError } from "@/diagnostics/report-error";
import { FailureScreen } from "./failure-screen";

/** Shown in place of a page that has crashed. */
export function CrashScreen({ error, retry }: ErrorBoundaryProps) {
  const page = pageOf(useSegments());

  useEffect(
    () => reportError(error, { area: "view", step: "render", page }),
    [error, page],
  );

  return (
    <FailureScreen
      text="Något gick fel, så sidan kan inte visas."
      retry={() => void retry()}
    />
  );
}
