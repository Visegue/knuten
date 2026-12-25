import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  keepOnlyCalendars,
  readSettings,
  writeSettings,
} from "./device-storage";
import { emptySettings, type Settings } from "./settings";

type SettingsState = {
  settings: Settings;
  /** Rejects if the settings could not be saved on the device. */
  save: (settings: Settings) => Promise<void>;
};

const SettingsContext = createContext<SettingsState | null>(null);

const removeUnusedCopies = (settings: Settings) =>
  keepOnlyCalendars(settings.calendars.map(({ id }) => id)).catch(
    () => undefined,
  );

type Props = { children: ReactNode; onLoadError: ReactNode };

/** Renders nothing until the saved settings have been read. */
export function SettingsProvider({ children, onLoadError }: Props) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [hasFailed, setHasFailed] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const saved = await readSettings();
        const loaded = saved ? (JSON.parse(saved) as Settings) : emptySettings;
        setSettings(loaded);
        await removeUnusedCopies(loaded);
      } catch {
        // Starting with empty settings would overwrite the family's own.
        setHasFailed(true);
      }
    };
    void load();
  }, []);

  const save = useCallback(async (next: Settings) => {
    await writeSettings(JSON.stringify(next));
    setSettings(next);
    await removeUnusedCopies(next);
  }, []);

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
