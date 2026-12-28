export const colors = {
  background: "#ECEBE1",
  surface: "#F7F6F0",
  border: "#D3D2C4",
  ink: "#24302A",
  inkMuted: "#5C665F",
  onColor: "#FFFFFF",
  danger: "#9B2C1F",
  /** Spotify's own background colour, which sets the player apart. */
  player: "#191414",
  onPlayerMuted: "#C9C4C2",
} as const;

export const fonts = {
  regular: "FamiljenGrotesk_400Regular",
  medium: "FamiljenGrotesk_500Medium",
  bold: "FamiljenGrotesk_700Bold",
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 40,
} as const;

/** Smallest comfortable touch target. */
export const touchTarget = 48;
