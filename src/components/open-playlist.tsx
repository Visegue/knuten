import { useRouter } from "expo-router";
import { useCallback, useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useCalendar } from "@/calendar/calendar-provider";
import { describeLength, formatLength } from "@/domain/format";
import type { PlayerView } from "@/spotify/follow-playback";
import { isLikedSongs } from "@/spotify/liked-songs";
import { isSameTrack } from "@/spotify/playback";
import type { ListedPlaylist, Track, TrackPage } from "@/spotify/playlists";
import { useSpotify } from "@/spotify/spotify-provider";
import { useAnswer } from "@/spotify/use-answer";
import { colors, fonts, spacing } from "@/theme/theme";
import { openLink } from "./open-link";
import {
  Explanation,
  LARGEST_TEXT,
  ListActions,
  Pages,
  type Press,
} from "./player-parts";
import { describeProblem } from "./player-texts";
import { TextButton } from "./text-button";

function TrackRow({
  track,
  status,
  start,
}: {
  track: Track;
  /** What happens to it, or null if nothing does. */
  status: string | null;
  /** Missing when it cannot be started now. */
  start: (() => void) | undefined;
}) {
  const { title, subtitle, duration, isPlayable } = track;
  const seconds = duration === null ? null : Math.floor(duration / 1000);
  const remark = [status, !isPlayable && "Går inte att spela"]
    .filter(Boolean)
    .join(" · ");
  const details = [subtitle, remark].filter(Boolean).join(" · ");
  const description = [
    title,
    subtitle,
    seconds !== null && describeLength(seconds),
    remark,
  ];
  const dimmed = !isPlayable && styles.unplayable;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={description.filter(Boolean).join(". ")}
      accessibilityHint={start && "Startar listan från den här låten"}
      accessibilityState={{ disabled: !start, selected: status !== null }}
      disabled={!start}
      onPress={start}
      style={styles.track}
    >
      <View style={styles.texts}>
        <Text
          maxFontSizeMultiplier={LARGEST_TEXT}
          style={[styles.title, dimmed]}
        >
          {title}
        </Text>
        {details !== "" && (
          <Text maxFontSizeMultiplier={LARGEST_TEXT} style={styles.details}>
            {details}
          </Text>
        )}
      </View>
      {seconds !== null && (
        <Text
          maxFontSizeMultiplier={LARGEST_TEXT}
          style={[styles.length, dimmed]}
        >
          {formatLength(seconds)}
        </Text>
      )}
    </Pressable>
  );
}

/** Why a page has no tracks to show. */
function describeNothing(
  { isEmpty }: TrackPage,
  page: number,
  uri: string,
): string {
  if (!isEmpty) return "Spotify beskriver inte låtarna på den här sidan.";
  if (page > 0) return "Det finns inga fler låtar.";
  return isLikedSongs(uri)
    ? "Kontot har inga gillade låtar. Gilla en låt i Spotify och tryck sedan på Uppdatera."
    : "Spellistan är tom. Lägg till låtar i Spotify och tryck sedan på Uppdatera.";
}

/** Shows what a playlist or the liked songs hold, one page at a time, and starts it anywhere. */
export function OpenPlaylist({
  playlist,
  page,
  openPage,
  close,
  view: { state, refusal },
  press,
}: {
  playlist: ListedPlaylist;
  /** Counts from zero. */
  page: number;
  openPage: (page: number) => void;
  /** Leads back to the playlists. */
  close: () => void;
  view: PlayerView;
  press: Press;
}) {
  const { now } = useCalendar();
  const router = useRouter();
  const { account, fetchTracks } = useSpotify();
  const { uri, name, position, link } = playlist;
  const fetchPage = useCallback(
    (signal: AbortSignal) => fetchTracks(uri, page, signal),
    [fetchTracks, uri, page],
  );
  const { answer, isLoading, error, refresh } = useAnswer(
    fetchPage,
    "fetch-tracks",
  );

  const { problem, command } = refusal ?? {};
  const isGone =
    problem === "playlist-gone" &&
    command?.type === "playlist" &&
    command.uri === uri;
  useEffect(() => {
    if (isGone) close();
  }, [isGone, close]);

  const playback = state.status === "playback" ? state.playback : null;
  const canStart = playback !== null || state.status === "nothing";
  const start = (track?: Track) =>
    press({ type: "playlist", uri, name, position, ...(track && { track }) });

  return (
    <View style={styles.list}>
      <TextButton
        isOnDark
        label="Tillbaka"
        icon="chevron-back"
        maxFontSizeMultiplier={LARGEST_TEXT}
        onPress={close}
      />
      <Text
        accessibilityRole="header"
        maxFontSizeMultiplier={LARGEST_TEXT}
        style={styles.name}
      >
        {name}
      </Text>
      <View style={styles.actions}>
        <TextButton
          isOnDark
          label="Spela hela listan"
          icon="play"
          isEnabled={canStart}
          maxFontSizeMultiplier={LARGEST_TEXT}
          onPress={() => start()}
        />
        <TextButton
          isOnDark
          label="Öppna i Spotify"
          icon="open-outline"
          maxFontSizeMultiplier={LARGEST_TEXT}
          onPress={() => openLink(link)}
        />
      </View>
      {isLoading && !answer && <Explanation text="Hämtar låtar…" />}
      {error && (
        <Explanation
          isAlert
          text={describeProblem(
            error.problem,
            error.retryAt,
            now,
            "Det gick inte att hämta låtarna.",
          )}
        />
      )}
      {error?.problem === "not-permitted" && account && (
        <TextButton
          isOnDark
          label="Logga in igen"
          maxFontSizeMultiplier={LARGEST_TEXT}
          onPress={() =>
            router.push({
              pathname: "/settings/spotify/account/[id]",
              params: { id: account.id },
            })
          }
        />
      )}
      {answer?.tracks.length === 0 && (
        <Explanation text={describeNothing(answer, page, uri)} />
      )}
      {answer?.tracks.map((track) => {
        const isCurrent = playback !== null && isSameTrack(track, playback);
        const activity = playback?.isPlaying ? "Spelas nu" : "Pausad";
        return (
          <TrackRow
            key={track.position}
            track={track}
            status={isCurrent ? activity : null}
            start={
              canStart && track.isPlayable ? () => start(track) : undefined
            }
          />
        );
      })}
      <Pages
        page={page}
        hasMore={answer?.hasMore === true}
        total={answer?.total ?? null}
        open={openPage}
      />
      {/* Spotify wants every set of its content to end with a way there. */}
      <ListActions
        label="Se allt i Spotify"
        open={() => openLink(link)}
        refresh={refresh}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  name: { color: colors.onColor, fontFamily: fonts.bold, fontSize: 22 },
  actions: {
    alignItems: "center",
    columnGap: spacing.lg,
    flexDirection: "row",
    flexWrap: "wrap",
  },
  track: {
    alignItems: "center",
    columnGap: spacing.md,
    flexDirection: "row",
    minHeight: 56,
    paddingVertical: spacing.xs,
  },
  unplayable: { opacity: 0.6 },
  texts: { flex: 1, gap: 2 },
  title: { color: colors.onColor, fontFamily: fonts.bold, fontSize: 17 },
  details: {
    color: colors.onPlayerMuted,
    fontFamily: fonts.regular,
    fontSize: 15,
  },
  length: {
    color: colors.onPlayerMuted,
    fontFamily: fonts.regular,
    fontSize: 15,
    fontVariant: ["tabular-nums"],
  },
});
