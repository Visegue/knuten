import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { keepSavedCalendars } from "@/calendar/saved-calendar";
import { reporting } from "@/diagnostics/report-error";
import { readSettings, writeSettings } from "./device-storage";
import { createQueue } from "./in-order";
import { emptySettings, type Settings } from "./settings";

type SettingsState = {
  settings: Settings;
  /**
   * Applies a change to the latest settings and saves them on the device.
   * Rejects if they could not be saved, or if the change itself throws.
   */
  save: (change: (current: Settings) => Settings) => Promise<void>;
};

const SettingsContext = createContext<SettingsState | null>(null);

const removeUnusedCopies = (settings: Settings) =>
  reporting({ area: "storage", step: "delete-calendars" }, () =>
    keepSavedCalendars(settings.calendars.map(({ id }) => id)),
  ).catch(() => undefined);

async function loadSettings(): Promise<Settings> {
  const saved = await reporting(
    { area: "storage", step: "read-settings" },
    readSettings,
  );
  return reporting({ area: "settings", step: "read-settings" }, async () =>
    saved ? (JSON.parse(saved) as Settings) : emptySettings,
  );
}

type Props = { children: ReactNode; onLoadError: ReactNode };

/** Renders nothing until the saved settings have been read. */
export function SettingsProvider({ children, onLoadError }: Props) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [hasFailed, setHasFailed] = useState(false);

  const [inOrder] = useState(createQueue);

  useEffect(() => {
    const load = async () => {
      try {
        const loaded = await loadSettings();
        setSettings(loaded);
        await removeUnusedCopies(loaded);
      } catch {
        // Starting with empty settings would overwrite the family's own.
        setHasFailed(true);
      }
    };
    void load();
  }, []);

  const save = useCallback(
    (change: (current: Settings) => Settings) =>
      reporting({ area: "settings", step: "save-settings" }, () =>
        inOrder(async () => {
          const next = change(await loadSettings());
          await reporting({ area: "storage", step: "write-settings" }, () =>
            writeSettings(JSON.stringify(next)),
          );
          setSettings(next);
          await removeUnusedCopies(next);
        }),
      ),
    [inOrder],
  );

  const value = useMemo(
    () => (settings ? { settings, save } : null),
    [settings, save],
  );

  if (hasFailed) return onLoadError;
  if (!value) return null;
  return <SettingsContext value={value}>{children}</SettingsContext>;
}

export function useSettings(): SettingsState {
  const state = use(SettingsContext);
  if (!state) throw new Error("useSettings requires a SettingsProvider");
  return state;
}
