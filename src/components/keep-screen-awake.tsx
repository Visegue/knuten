import { useKeepAwake } from "expo-keep-awake";

/** Render only while the screen should stay on. */
export function KeepScreenAwake() {
  useKeepAwake();
  return null;
}
