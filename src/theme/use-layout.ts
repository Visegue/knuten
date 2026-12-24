import { useWindowDimensions } from "react-native";

/** Side-by-side panels need the width of a landscape tablet. */
const PANEL_MIN_WIDTH = 900;
/** The shorter side tells a tablet from a phone in either orientation. */
const TABLET_MIN_SIDE = 600;

export function useLayout() {
  const { width, height } = useWindowDimensions();
  return {
    isPanel: width >= PANEL_MIN_WIDTH && height >= TABLET_MIN_SIDE,
    isTablet: Math.min(width, height) >= TABLET_MIN_SIDE,
  };
}
