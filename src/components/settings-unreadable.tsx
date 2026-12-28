import { FailureScreen } from "./failure-screen";

/** Shown in place of the app when it cannot know the family's settings. */
export function SettingsUnreadable() {
  return (
    <FailureScreen text="Inställningarna gick inte att läsa. Lås upp enheten och starta om appen." />
  );
}
