import Ionicons from "@expo/vector-icons/Ionicons";
import { Image as Artwork } from "expo-image";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";

import type { Command, Playback } from "@/spotify/playback";
import { PAGE_SIZE } from "@/spotify/playlists";
import type { ConnectedAccount } from "@/spotify/spotify-provider";
import { colors, fonts, spacing, touchTarget } from "@/theme/theme";
import { useLayout } from "@/theme/use-layout";
import { openLink } from "./open-link";
import { TextButton, type IconName } from "./text-button";

/** Lets text grow for those who need it without covering the calendar. */
export const LARGEST_TEXT = 1.8;

/** The whole logo, or only the icon where it does not fit. */
export function SpotifyLogo({ isIcon }: { isIcon: boolean }) {
  return (
    <Image
      accessibilityLabel="Spotify"
      source={
        isIcon
          ? require("../../assets/spotify-icon-white.png")
          : require("../../assets/spotify-logo-white.png")
      }
      style={isIcon ? styles.icon : styles.logo}
    />
  );
}

const undescribed: Record<Exclude<Playback["kind"], "described">, string> = {
  ad: "Reklam",
  unknown: "Spelar något som Spotify inte beskriver",
};

export type Press = (command: Command) => void;

export function PlayerButton({
  label,
  hint,
  icon,
  isEnabled = true,
  onPress,
}: {
  label: string;
  hint?: string;
  icon: IconName;
  isEnabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: !isEnabled }}
      disabled={!isEnabled}
      onPress={onPress}
      style={[styles.control, !isEnabled && styles.controlDisabled]}
    >
      <Ionicons name={icon} size={28} color={colors.onColor} />
    </Pressable>
  );
}

export function Controls({
  playback,
  press,
}: {
  playback: Playback;
  press: Press;
}) {
  const { isPlaying, canToggle, canSkipNext } = playback;
  const canGoBack = playback.canSkipPrevious || playback.canSeek;
  return (
    <View style={styles.controls}>
      <PlayerButton
        label="Bakåt"
        hint="Börjar om låten, eller går till den föregående när låten nyss har börjat"
        icon="play-skip-back"
        isEnabled={canGoBack}
        onPress={() => press({ type: "previous" })}
      />
      <PlayerButton
        label={isPlaying ? "Pausa" : "Spela"}
        icon={isPlaying ? "pause" : "play"}
        isEnabled={canToggle}
        onPress={() => press({ type: isPlaying ? "pause" : "play" })}
      />
      <PlayerButton
        label="Nästa låt"
        icon="play-skip-forward"
        isEnabled={canSkipNext}
        onPress={() => press({ type: "next" })}
      />
    </View>
  );
}

export function NowPlaying({
  playback,
  account,
  enlarge,
}: {
  playback: Playback;
  account: ConnectedAccount;
  /** Opens the large player. Missing when it is already open. */
  enlarge?: (() => void) | undefined;
}) {
  const { isTablet } = useLayout();
  const { kind, subtitle, artwork, contextLink, isPlaying, device } = playback;
  const title = kind === "described" ? playback.title : undescribed[kind];
  const activity = isPlaying ? "Spelas" : "Pausad";
  const where = device ? `${activity} på ${device.name}` : activity;
  const artworkStyle = isTablet ? styles.artworkLarge : styles.artwork;

  // The large player has room to scroll, so everything can be read there.
  const lines = enlarge ? 2 : undefined;

  const cover = artwork && (
    <Artwork
      // The old artwork would otherwise stay until the new one has loaded.
      key={artwork}
      source={artwork}
      // iOS would otherwise keep every artwork on the device.
      cachePolicy="none"
      contentFit="contain"
      style={[artworkStyle, !enlarge && styles.artworkInLarge]}
    />
  );
  const texts = (
    <>
      <Text
        maxFontSizeMultiplier={LARGEST_TEXT}
        numberOfLines={lines}
        style={[styles.title, isTablet && styles.titleLarge]}
      >
        {title}
      </Text>
      {subtitle && (
        <Text
          maxFontSizeMultiplier={LARGEST_TEXT}
          numberOfLines={lines}
          style={[styles.subtitle, isTablet && styles.subtitleLarge]}
        >
          {subtitle}
        </Text>
      )}
      <View style={[styles.source, !isTablet && styles.sourceWithIcon]}>
        {!isTablet && <SpotifyLogo isIcon />}
        <Text
          maxFontSizeMultiplier={LARGEST_TEXT}
          numberOfLines={lines}
          style={styles.details}
        >
          {account.name} · {where}
        </Text>
      </View>
    </>
  );
  const logo = isTablet && <SpotifyLogo isIcon={false} />;
  const description = [title, subtitle, `Konto ${account.name}`, where]
    .filter(Boolean)
    .join(". ");

  if (enlarge) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={description}
        accessibilityHint="Öppnar den stora spelaren"
        onPress={enlarge}
        style={styles.nowPlaying}
      >
        {cover}
        <View style={styles.texts}>{texts}</View>
        {logo}
      </Pressable>
    );
  }
  return (
    <View style={styles.nowPlaying}>
      {cover}
      <View style={styles.texts}>
        <View accessible accessibilityLabel={description} style={styles.group}>
          {texts}
        </View>
        {/* Not to the track, which would start over without its playlist. */}
        <TextButton
          isOnDark
          label="Öppna Spotify"
          maxFontSizeMultiplier={LARGEST_TEXT}
          onPress={() => openLink(contextLink)}
        />
      </View>
      {logo}
    </View>
  );
}

export function Message({
  text,
  isProblem = false,
  actions = [],
}: {
  text: string;
  isProblem?: boolean;
  actions?: { label: string; onPress: () => void }[];
}) {
  const { isTablet } = useLayout();
  return (
    <View style={styles.message}>
      <SpotifyLogo isIcon={!isTablet} />
      <View style={styles.messageTexts}>
        <Text
          accessibilityRole={isProblem ? "alert" : undefined}
          maxFontSizeMultiplier={LARGEST_TEXT}
          style={styles.subtitle}
        >
          {text}
        </Text>
        {actions.map(({ label, onPress }) => (
          <TextButton
            key={label}
            isOnDark
            label={label}
            maxFontSizeMultiplier={LARGEST_TEXT}
            onPress={onPress}
          />
        ))}
      </View>
    </View>
  );
}

/** Something said about a list in the large player. */
export function Explanation({
  text,
  isAlert = false,
}: {
  text: string;
  isAlert?: boolean;
}) {
  return (
    <Text
      accessibilityRole={isAlert ? "alert" : undefined}
      maxFontSizeMultiplier={LARGEST_TEXT}
      style={styles.subtitle}
    >
      {text}
    </Text>
  );
}

/** Leads between the pages of a list, which count from zero. */
export function Pages({
  page,
  hasMore,
  total,
  open,
}: {
  page: number;
  hasMore: boolean;
  /** How many things the whole list holds, if that is known. */
  total: number | null;
  open: (page: number) => void;
}) {
  const pages = total ? Math.ceil(total / PAGE_SIZE) : null;
  if (page === 0 && !hasMore) return null;
  return (
    <View style={styles.pages}>
      <PlayerButton
        label="Föregående sida"
        icon="chevron-back"
        isEnabled={page > 0}
        onPress={() => open(page - 1)}
      />
      <Text maxFontSizeMultiplier={LARGEST_TEXT} style={styles.page}>
        Sida {page + 1}
        {pages !== null && pages > page && ` av ${pages}`}
      </Text>
      <PlayerButton
        label="Nästa sida"
        icon="chevron-forward"
        isEnabled={hasMore}
        onPress={() => open(page + 1)}
      />
    </View>
  );
}

/** Ends a list with a way to Spotify and a way to fetch it again. */
export function ListActions({
  label,
  open,
  refresh,
}: {
  label: string;
  open: () => void;
  refresh: () => void;
}) {
  return (
    <View style={styles.listActions}>
      <TextButton
        isOnDark
        label={label}
        maxFontSizeMultiplier={LARGEST_TEXT}
        onPress={open}
      />
      <TextButton
        isOnDark
        label="Uppdatera"
        maxFontSizeMultiplier={LARGEST_TEXT}
        onPress={refresh}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  listActions: {
    alignItems: "center",
    columnGap: spacing.md,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  pages: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "center",
  },
  page: {
    color: colors.onColor,
    fontFamily: fonts.medium,
    fontSize: 16,
    fontVariant: ["tabular-nums"],
    minWidth: 120,
    textAlign: "center",
  },
  controls: {
    alignSelf: "center",
    columnGap: spacing.sm,
    flexDirection: "row",
  },
  control: {
    alignItems: "center",
    height: 56,
    justifyContent: "center",
    width: 56,
  },
  controlDisabled: { opacity: 0.35 },
  nowPlaying: {
    alignItems: "center",
    columnGap: spacing.sm + spacing.xs,
    flex: 1,
    flexDirection: "row",
    minHeight: touchTarget,
  },
  group: { gap: 2 },
  // Spotify asks for these corners on phones and on tablets.
  artwork: { borderRadius: 4, height: 64, width: 64 },
  artworkLarge: { borderRadius: 8, height: 80, width: 80 },
  artworkInLarge: { height: 128, width: 128 },
  texts: { flex: 1, gap: 2 },
  title: { color: colors.onColor, fontFamily: fonts.bold, fontSize: 17 },
  titleLarge: { fontSize: 22 },
  subtitle: { color: colors.onColor, fontFamily: fonts.regular, fontSize: 16 },
  subtitleLarge: { fontSize: 18 },
  source: {
    alignItems: "center",
    columnGap: spacing.sm + spacing.xs,
    flexDirection: "row",
  },
  // With the gap between the texts, this is half the height of the icon.
  sourceWithIcon: { marginTop: 10 },
  details: {
    color: colors.onPlayerMuted,
    flexShrink: 1,
    fontFamily: fonts.regular,
    fontSize: 15,
  },
  // Spotify's smallest sizes are 70 for the logo and 21 for the icon. Nothing
  // may come closer than half the height of the icon.
  logo: { height: 26, marginHorizontal: spacing.sm, width: 95 },
  icon: { height: 24, width: 24 },
  message: {
    alignItems: "center",
    columnGap: spacing.md,
    flex: 1,
    flexDirection: "row",
  },
  messageTexts: {
    alignItems: "center",
    columnGap: spacing.md,
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
  },
});
