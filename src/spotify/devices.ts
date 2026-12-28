import { asFields, asList, asText } from "./fields";
import { getPersonal } from "./spotify-login";

/** Something the sound can come from, as Spotify describes it. */
export type PlaybackDevice = {
  /** Spotify can change it, and leaves it out for some devices. */
  id: string | null;
  name: string;
  /** Spotify's own word in lower case, such as "speaker". It may be new. */
  kind: string;
  isActive: boolean;
  /** False for one that Spotify lets nobody control. */
  isControllable: boolean;
  /** In percent. Null if it cannot be changed. */
  volume: number | null;
};

/** What is saved about the one that the panel prefers. */
export type PreferredDevice = Pick<PlaybackDevice, "name" | "kind"> & {
  id: string;
};

/** Reads one device, wherever Spotify describes it. */
export function parseDevice(value: unknown): PlaybackDevice {
  const device = asFields(value);
  const id = asText(device.id);
  const isControllable = device.is_restricted !== true;
  const { volume_percent: volume } = device;
  const hasVolume = isControllable && device.supports_volume !== false;
  return {
    id,
    name: asText(device.name) ?? "Enhet utan namn",
    kind: (asText(device.type) ?? "").toLowerCase(),
    isActive: device.is_active === true,
    isControllable,
    volume: hasVolume && typeof volume === "number" ? volume : null,
  };
}

/** Spotify may leave out devices that its own app shows. */
export async function requestDevices(
  accessToken: string,
  signal?: AbortSignal,
): Promise<PlaybackDevice[]> {
  const body = await getPersonal("me/player/devices", accessToken, signal);
  return asList(body?.devices).map(parseDevice);
}

/** Finds a saved device. Its ID may have changed since it was saved. */
export const findDevice = (
  devices: readonly PlaybackDevice[],
  { id, name, kind }: PreferredDevice,
): PlaybackDevice | undefined =>
  devices.find((device) => device.id === id) ??
  devices.find((device) => device.name === name && device.kind === kind);
