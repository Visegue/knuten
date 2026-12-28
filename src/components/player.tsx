import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useCalendar } from "@/calendar/calendar-provider";

import { needsDevice, type PlaybackState } from "@/spotify/follow-playback";
import { SPOTIFY_HOME } from "@/spotify/playback";
import {
  useSpotify,
  type ConnectedAccount,
  type PlayerSize,
} from "@/spotify/spotify-provider";
import { usePlayback } from "@/spotify/use-playback";
import { colors, fonts, spacing, touchTarget } from "@/theme/theme";
import { useLayout } from "@/theme/use-layout";
import { AccountSwitcher } from "./account-switcher";
import { LargePlayer, type Tab } from "./large-player";
import { openLink, openSpotifyApp } from "./open-link";
import {
  Controls,
  LARGEST_TEXT,
  Message,
  NowPlaying,
  PlayerButton,
  SpotifyLogo,
  type Press,
} from "./player-parts";
import {
  describeProblem,
  describeRefusal,
  goneKind,
  isHandheld,
} from "./player-texts";
import { TextButton } from "./text-button";
import { TimeLine, TrackTime } from "./track-time";
import { useIdleTimer } from "./use-idle-timer";

/** Large gives the calendar its place back when nobody uses it. */
export const LARGE_TIME = 2 * 60_000;

function Contents({
  state,
  retry,
  press,
  account,
  isLarge,
  enlarge,
  choosePlaylist,
}: {
  state: PlaybackState;
  retry: () => void;
  press: Press;
  account: ConnectedAccount;
  isLarge: boolean;
  enlarge: () => void;
  choosePlaylist: () => void;
}) {
  const router = useRouter();
  const { now } = useCalendar();
  const { preferredDevice } = useSpotify();
  switch (state.status) {
    case "loading":
      return <Message text="Hämtar vad som spelas…" />;
    case "nothing": {
      const start = preferredDevice
        ? [{ label: "Spela", onPress: () => press({ type: "play" }) }]
        : [];
      return (
        <Message
          text={`Inget spelas på kontot ${account.name}.`}
          actions={[
            ...start,
            // Large already shows them.
            ...(isLarge
              ? []
              : [{ label: "Välj spellista", onPress: choosePlaylist }]),
            { label: "Öppna Spotify", onPress: () => openLink(SPOTIFY_HOME) },
          ]}
        />
      );
    }
    case "playback":
      return (
        <NowPlaying
          playback={state.playback}
          account={account}
          enlarge={isLarge ? undefined : enlarge}
        />
      );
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
          text={
            problem === "expired"
              ? `Inloggningen för ${account.name} har gått ut.`
              : describeProblem(
                  problem,
                  retryAt,
                  now,
                  "Det gick inte att hämta vad som spelas.",
                )
          }
          // Spotify has said when it may be asked again.
          actions={problem === "busy" ? [] : [action]}
        />
      );
    }
  }
}

/** Wakes Spotify when it is this phone or tablet that is missing. */
function OpenHere() {
  const [isMissing, setIsMissing] = useState(false);
  if (isMissing) {
    return (
      <Text
        accessibilityRole="alert"
        maxFontSizeMultiplier={LARGEST_TEXT}
        style={styles.noticeText}
      >
        Spotify-appen är inte installerad på den här enheten.
      </Text>
    );
  }
  return (
    <TextButton
      isOnDark
      label="Öppna Spotify här"
      maxFontSizeMultiplier={LARGEST_TEXT}
      onPress={async () => setIsMissing(!(await openSpotifyApp()))}
    />
  );
}

/** Follows and controls the music for as long as it is shown. */
function OpenPlayer({
  size,
  change,
  retry,
  account,
}: {
  size: Exclude<PlayerSize, "hidden">;
  change: (size: PlayerSize) => void;
  retry: () => void;
  account: ConnectedAccount;
}) {
  const { isTablet } = useLayout();
  const isLarge = size === "large";
  const { preferredDevice } = useSpotify();
  const { press, dismiss, ...view } = usePlayback();
  const { state, refusal, unplaced } = view;
  const [chosenTab, setTab] = useState<Tab>("playlists");
  // A playlist without a playback device needs one first.
  const tab = unplaced ? "devices" : chosenTab;
  useEffect(() => {
    // Nobody waits for the choice any more.
    if (!isLarge && unplaced) dismiss();
  }, [isLarge, unplaced, dismiss]);
  const openTab = (next: Tab) => {
    if (next === tab) return;
    dismiss();
    setTab(next);
  };
  // Spotify only tells when something has been refused. Asked again when the
  // player is opened, since the account can have been upgraded.
  const [withoutPremium, setWithoutPremium] = useState<string | null>(null);
  const canControl = withoutPremium !== account.id;
  if (canControl && refusal?.problem === "no-premium") {
    setWithoutPremium(account.id);
  }
  const playback = state.status === "playback" ? state.playback : null;
  const current = playback?.device ?? null;
  const problem =
    current?.isControllable === false
      ? { problem: "not-controllable" as const, command: null }
      : refusal;
  const choose = (next: Tab) => {
    openTab(next);
    if (!isLarge) change("large");
  };

  const notice = problem && (
    <View style={styles.notice}>
      <Text
        accessibilityRole="alert"
        maxFontSizeMultiplier={LARGEST_TEXT}
        style={styles.noticeText}
      >
        {describeRefusal(problem, current?.name ?? null, preferredDevice)}
      </Text>
      {isHandheld(goneKind(problem, preferredDevice)) && <OpenHere />}
      {needsDevice(problem.problem) && !(isLarge && tab === "devices") && (
        <TextButton
          isOnDark
          label="Välj en annan enhet"
          maxFontSizeMultiplier={LARGEST_TEXT}
          onPress={() => choose("devices")}
        />
      )}
    </View>
  );
  const contents = (
    <Contents
      state={state}
      retry={retry}
      press={press}
      account={account}
      isLarge={isLarge}
      enlarge={() => change("large")}
      choosePlaylist={() => choose("playlists")}
    />
  );
  const controls = playback && <Controls playback={playback} press={press} />;
  const time = playback && (
    // A drag must not go on into the next track.
    <TrackTime
      // Local files share a link.
      key={`${playback.link} ${playback.title}`}
      playback={playback}
      canControl={canControl}
      press={press}
    />
  );
  const sizeButtons = (
    <View style={[styles.sizeButtons, isLarge && styles.sizeButtonsLarge]}>
      <PlayerButton
        label={isLarge ? "Mindre spelare" : "Större spelare"}
        icon={isLarge ? "chevron-down" : "chevron-up"}
        onPress={() => change(isLarge ? "mini" : "large")}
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

  if (isLarge) {
    return (
      <LargePlayer
        accountId={account.id}
        view={view}
        press={press}
        dismiss={dismiss}
        tab={tab}
        openTab={openTab}
        contents={contents}
        notice={notice}
        controls={
          <>
            {time}
            {controls}
          </>
        }
        accounts={<AccountSwitcher active={account} />}
        sizeButtons={sizeButtons}
      />
    );
  }
  return (
    <>
      {playback && <TimeLine playback={playback} />}
      {notice}
      <View style={styles.row}>
        {contents}
        {isTablet && controls}
        {isTablet && sizeButtons}
      </View>
      {/* A phone has no room for them beside the title. */}
      {!isTablet && (
        <View style={styles.row}>
          <View style={styles.phoneControls}>{controls}</View>
          {sizeButtons}
        </View>
      )}
    </>
  );
}

/** Shows and controls what the account plays, set apart from the calendar. */
export function Player({ account }: { account: ConnectedAccount }) {
  const router = useRouter();
  const { playerSize, setPlayerSize, protection, isLocked, touchPlayer } =
    useSpotify();
  const [attempt, setAttempt] = useState(0);
  const { isTablet } = useLayout();
  const insets = useSafeAreaInsets();
  const side = isTablet ? spacing.xl : spacing.md;
  const isLarge = playerSize === "large";
  const edges = {
    paddingBottom: insets.bottom + spacing.sm,
    paddingLeft: insets.left + side,
    paddingRight: insets.right + side,
    // Only a phone has nothing above it.
    paddingTop: spacing.sm + (isLarge && !isTablet ? insets.top : 0),
  };
  const change = useCallback(
    // The size is still used until the app closes if it could not be saved.
    (size: PlayerSize) => void setPlayerSize(size).catch(() => undefined),
    [setPlayerSize],
  );
  const shrink = useCallback(() => change("mini"), [change]);
  const touchedLarge = useIdleTimer(isLarge, LARGE_TIME, shrink);

  // Sees every touch on its way in, but leaves it to what was touched.
  const seeTouch = () => {
    touchedLarge();
    touchPlayer();
    return false;
  };

  if (playerSize === "hidden") {
    return (
      <View
        onStartShouldSetResponderCapture={seeTouch}
        style={[styles.hidden, edges]}
        testID="hidden-player"
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            isLocked ? "Visa spelaren. Koden behövs." : "Visa spelaren"
          }
          onPress={() => (isLocked ? router.push("/unlock") : change("mini"))}
          style={styles.showButton}
        >
          <SpotifyLogo isIcon />
          <Text
            maxFontSizeMultiplier={LARGEST_TEXT}
            style={styles.showButtonText}
          >
            Visa spelaren
          </Text>
          {isLocked && (
            <Ionicons name="lock-closed" size={18} color={colors.onColor} />
          )}
        </Pressable>
      </View>
    );
  }

  return (
    <View
      testID="player"
      onStartShouldSetResponderCapture={seeTouch}
      style={[styles.player, isLarge ? styles.large : styles.mini, edges]}
    >
      {protection === "unanswered" ? (
        <View style={styles.row}>
          <Message
            text="Använder barn den här enheten? Svara innan spelaren öppnas."
            actions={[
              {
                label: "Svara",
                onPress: () => router.push("/settings/spotify"),
              },
            ]}
          />
          <PlayerButton
            label="Dölj spelaren"
            icon="close"
            onPress={() => change("hidden")}
          />
        </View>
      ) : (
        <OpenPlayer
          // Trying again starts over.
          key={attempt}
          size={playerSize}
          change={change}
          account={account}
          retry={() => setAttempt(attempt + 1)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  hidden: {
    alignItems: "flex-end",
    borderTopColor: colors.border,
    borderTopWidth: 1,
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
  player: { backgroundColor: colors.player },
  mini: { justifyContent: "center", minHeight: 88 },
  // Shares the height equally with the calendar.
  large: { flex: 1 },
  row: {
    alignItems: "center",
    columnGap: spacing.sm + spacing.xs,
    flexDirection: "row",
  },
  phoneControls: { flex: 1 },
  notice: {
    alignItems: "center",
    columnGap: spacing.md,
    flexDirection: "row",
    flexWrap: "wrap",
    paddingBottom: spacing.sm,
  },
  noticeText: {
    color: colors.onColor,
    flexShrink: 1,
    fontFamily: fonts.medium,
    fontSize: 16,
  },
  sizeButtons: {
    alignItems: "center",
    columnGap: spacing.sm,
    flexDirection: "row",
  },
  sizeButtonsLarge: { alignSelf: "flex-end" },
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
});
