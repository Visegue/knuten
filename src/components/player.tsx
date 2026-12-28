import { Image as Artwork } from "expo-image";
import { useRouter } from "expo-router";
import { useState } from "react";
import {
  Image,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useCalendar } from "@/calendar/calendar-provider";
import { formatMoment } from "@/domain/format";
import { SPOTIFY_HOME, type Playback } from "@/spotify/playback";
import type { SpotifyProblem } from "@/spotify/spotify-login";
import { useSpotify, type ConnectedAccount } from "@/spotify/spotify-provider";
import { usePlayback, type PlaybackState } from "@/spotify/use-playback";
import { colors, fonts, spacing, touchTarget } from "@/theme/theme";
import { useLayout } from "@/theme/use-layout";
import { TextButton } from "./text-button";

/** Lets text grow for those who need it without covering the calendar. */
const LARGEST_TEXT = 1.8;

const openInSpotify = (link: string) =>
  void Linking.openURL(link).catch(() => undefined);

/** The whole logo, or only the icon where it does not fit. */
function SpotifyLogo({ isIcon }: { isIcon: boolean }) {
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

function NowPlaying({
  playback,
  account,
}: {
  playback: Playback;
  account: ConnectedAccount;
}) {
  const { isTablet } = useLayout();
  const { kind, subtitle, artwork, link, isPlaying, device } = playback;
  const title = kind === "described" ? playback.title : undescribed[kind];
  const activity = isPlaying ? "Spelas" : "Pausad";
  const where = device ? `${activity} på ${device}` : activity;
  const artworkStyle = isTablet ? styles.artworkLarge : styles.artwork;

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={[title, subtitle, `Konto ${account.name}`, where]
        .filter(Boolean)
        .join(". ")}
      accessibilityHint="Öppnar Spotify"
      onPress={() => openInSpotify(link)}
      style={styles.nowPlaying}
    >
      {artwork && (
        <Artwork
          // The old artwork would otherwise stay until the new one has loaded.
          key={artwork}
          source={artwork}
          // iOS would otherwise keep every artwork on the device.
          cachePolicy="none"
          contentFit="contain"
          style={artworkStyle}
        />
      )}
      <View style={styles.texts}>
        <Text
          maxFontSizeMultiplier={LARGEST_TEXT}
          numberOfLines={2}
          style={[styles.title, isTablet && styles.titleLarge]}
        >
          {title}
        </Text>
        {subtitle && (
          <Text
            maxFontSizeMultiplier={LARGEST_TEXT}
            numberOfLines={2}
            style={[styles.subtitle, isTablet && styles.subtitleLarge]}
          >
            {subtitle}
          </Text>
        )}
        <View style={[styles.source, !isTablet && styles.sourceWithIcon]}>
          {!isTablet && <SpotifyLogo isIcon />}
          <Text
            maxFontSizeMultiplier={LARGEST_TEXT}
            numberOfLines={2}
            style={styles.details}
          >
            {account.name} · {where}
          </Text>
        </View>
      </View>
      {isTablet && <SpotifyLogo isIcon={false} />}
    </Pressable>
  );
}

function Message({
  text,
  isProblem = false,
  action,
}: {
  text: string;
  isProblem?: boolean;
  action?: { label: string; onPress: () => void };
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
        {action && (
          <TextButton
            isOnDark
            label={action.label}
            maxFontSizeMultiplier={LARGEST_TEXT}
            onPress={action.onPress}
          />
        )}
      </View>
    </View>
  );
}

function describeProblem(
  problem: SpotifyProblem,
  retryAt: Date | null,
  now: Date,
): string {
  switch (problem) {
    case "expired":
      return "Inloggningen har gått ut.";
    case "wrong-app-id":
      return "Spotify känner inte igen app-id:t.";
    case "not-listed":
      return "Spotify nekade kontot. Kontrollera att det finns i appens användarlista.";
    case "unreachable":
      return "Spotify gick inte att nå. Kontrollera internetanslutningen.";
    case "busy":
      return retryAt
        ? `Spotify tar inte emot fler anrop just nu. Försöker igen ${formatMoment(retryAt, now)}.`
        : "Spotify tar inte emot fler anrop just nu.";
    case "server-error":
      return "Spotify har problem just nu.";
    default:
      return "Det gick inte att hämta vad som spelas.";
  }
}

function Contents({
  state,
  retry,
  account,
}: {
  state: PlaybackState;
  retry: () => void;
  account: ConnectedAccount;
}) {
  const router = useRouter();
  const { now } = useCalendar();
  switch (state.status) {
    case "loading":
      return <Message text="Hämtar vad som spelas…" />;
    case "nothing":
      return (
        <Message
          text={`Inget spelas på kontot ${account.name}.`}
          action={{
            label: "Öppna Spotify",
            onPress: () => openInSpotify(SPOTIFY_HOME),
          }}
        />
      );
    case "playback":
      return <NowPlaying playback={state.playback} account={account} />;
    case "problem": {
      const { problem, retryAt } = state;
      const needsLogin = problem === "expired" || problem === "wrong-app-id";
      const action = needsLogin
        ? {
            label: "Logga in igen",
            onPress: () => router.push("/settings/spotify"),
          }
        : { label: "Försök igen", onPress: retry };
      return (
        <Message
          isProblem
          text={describeProblem(problem, retryAt, now)}
          // Spotify has said when it may be asked again.
          action={problem === "busy" ? undefined : action}
        />
      );
    }
  }
}

/** Follows the music for as long as it is shown. */
function MiniPlayer(props: { retry: () => void; account: ConnectedAccount }) {
  return <Contents state={usePlayback()} {...props} />;
}

/** Shows what the account plays, set apart from the calendar above it. */
export function Player({ account }: { account: ConnectedAccount }) {
  const { playerSize, setPlayerSize } = useSpotify();
  const [attempt, setAttempt] = useState(0);
  const { isTablet } = useLayout();
  const insets = useSafeAreaInsets();
  const side = isTablet ? spacing.xl : spacing.md;
  const edges = {
    paddingBottom: insets.bottom + spacing.sm,
    paddingLeft: insets.left + side,
    paddingRight: insets.right + side,
  };
  // The size is still used until the app closes if it could not be saved.
  const change = (size: typeof playerSize) =>
    void setPlayerSize(size).catch(() => undefined);

  if (playerSize === "hidden") {
    return (
      <View style={[styles.hidden, edges]}>
        <Pressable
          accessibilityRole="button"
          onPress={() => change("mini")}
          style={styles.showButton}
        >
          <SpotifyLogo isIcon />
          <Text
            maxFontSizeMultiplier={LARGEST_TEXT}
            style={styles.showButtonText}
          >
            Visa spelaren
          </Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={[styles.mini, edges]}>
      <MiniPlayer
        // Trying again starts over.
        key={attempt}
        account={account}
        retry={() => setAttempt(attempt + 1)}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Dölj spelaren"
        onPress={() => change("hidden")}
        style={styles.hideButton}
      >
        <Text
          maxFontSizeMultiplier={LARGEST_TEXT}
          style={styles.hideButtonText}
        >
          Dölj
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  hidden: {
    alignItems: "flex-end",
    borderTopColor: colors.border,
    borderTopWidth: 1,
    paddingTop: spacing.sm,
  },
  showButton: {
    alignItems: "center",
    backgroundColor: colors.player,
    borderRadius: touchTarget / 2,
    flexDirection: "row",
    gap: spacing.sm + spacing.xs,
    minHeight: touchTarget,
    paddingHorizontal: spacing.md,
  },
  showButtonText: {
    color: colors.onColor,
    fontFamily: fonts.medium,
    fontSize: 16,
  },
  mini: {
    alignItems: "center",
    backgroundColor: colors.player,
    columnGap: spacing.sm + spacing.xs,
    flexDirection: "row",
    minHeight: 88,
    paddingTop: spacing.sm,
  },
  hideButton: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: touchTarget,
    minWidth: touchTarget,
  },
  hideButtonText: {
    color: colors.onColor,
    fontFamily: fonts.bold,
    fontSize: 17,
    textDecorationLine: "underline",
  },
  nowPlaying: {
    alignItems: "center",
    columnGap: spacing.sm + spacing.xs,
    flex: 1,
    flexDirection: "row",
    minHeight: touchTarget,
  },
  // Spotify asks for these corners on phones and on tablets.
  artwork: { borderRadius: 4, height: 64, width: 64 },
  artworkLarge: { borderRadius: 8, height: 80, width: 80 },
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
