import Ionicons from "@expo/vector-icons/Ionicons";
import { Image as Artwork } from "expo-image";
import { useCallback, useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useCalendar } from "@/calendar/calendar-provider";
import type { PlayerView } from "@/spotify/follow-playback";
import { SPOTIFY_HOME } from "@/spotify/playback";
import {
  PAGE_SIZE,
  type ListedPlaylist,
  type Playlist,
} from "@/spotify/playlists";
import { useSpotify } from "@/spotify/spotify-provider";
import { useAnswer } from "@/spotify/use-answer";
import { colors, fonts, spacing } from "@/theme/theme";
import { useLayout } from "@/theme/use-layout";
import { openLink } from "./open-link";
import {
  Explanation,
  LARGEST_TEXT,
  ListActions,
  Pages,
  PlayerButton,
  type Press,
} from "./player-parts";
import { describeProblem } from "./player-texts";

function PlaylistRow({
  playlist,
  status,
  open,
  start,
}: {
  playlist: Playlist;
  /** What happens to it, or null if nothing does. */
  status: string | null;
  open: () => void;
  /** Missing when nothing can be started now. */
  start: (() => void) | undefined;
}) {
  const { isTablet } = useLayout();
  const { name, owner, artwork, link } = playlist;
  const details = [owner, status].filter(Boolean);
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[name, ...details].join(". ")}
        accessibilityHint="Visar låtarna"
        accessibilityState={{ selected: status !== null }}
        onPress={open}
        style={styles.playlist}
      >
        {artwork ? (
          <Artwork
            source={artwork}
            // iOS would otherwise keep every artwork on the device.
            cachePolicy="none"
            contentFit="contain"
            style={[styles.artwork, isTablet && styles.artworkOnTablet]}
          />
        ) : (
          <View style={[styles.artwork, styles.noArtwork]}>
            <Ionicons name="musical-notes" size={26} color={colors.onColor} />
          </View>
        )}
        <View style={styles.texts}>
          <Text
            maxFontSizeMultiplier={LARGEST_TEXT}
            numberOfLines={2}
            style={styles.name}
          >
            {name}
          </Text>
          {details.length > 0 && (
            <Text
              maxFontSizeMultiplier={LARGEST_TEXT}
              numberOfLines={2}
              style={styles.details}
            >
              {details.join(" · ")}
            </Text>
          )}
        </View>
      </Pressable>
      <PlayerButton
        label={`Spela ${name}`}
        icon="play"
        isEnabled={start !== undefined}
        onPress={() => start?.()}
      />
      <PlayerButton
        label={`Öppna ${name} i Spotify`}
        icon="open-outline"
        onPress={() => openLink(link)}
      />
    </View>
  );
}

/** Lists the account's playlists, one page at a time. */
export function PlaylistList({
  view: { state, refusal },
  press,
  page,
  openPage,
  open,
}: {
  view: PlayerView;
  press: Press;
  /** Counts from zero. */
  page: number;
  openPage: (page: number) => void;
  /** Shows what a playlist holds. */
  open: (playlist: ListedPlaylist) => void;
}) {
  const { now } = useCalendar();
  const { fetchPlaylists } = useSpotify();
  const fetchPage = useCallback(
    (signal: AbortSignal) => fetchPlaylists(page, signal),
    [fetchPlaylists, page],
  );
  const { answer, isLoading, error, refresh } = useAnswer(
    fetchPage,
    "fetch-playlists",
  );

  // What is gone should not be offered again.
  const isGone = refusal?.problem === "playlist-gone";
  useEffect(() => {
    if (isGone) refresh();
  }, [isGone, refresh]);

  const playback = state.status === "playback" ? state.playback : null;
  const canStart = playback !== null || state.status === "nothing";
  const isEmpty = answer?.playlists.length === 0 && !answer.hasMore;

  return (
    <View style={styles.list}>
      {isLoading && !answer && <Explanation text="Hämtar spellistor…" />}
      {error && (
        <Explanation
          isAlert
          text={describeProblem(
            error.problem,
            error.retryAt,
            now,
            "Det gick inte att hämta spellistorna.",
          )}
        />
      )}
      {isEmpty && page === 0 && (
        <Explanation text="Kontot har inga spellistor. Skapa eller spara en i Spotify och tryck sedan på Uppdatera." />
      )}
      {isEmpty && page > 0 && (
        <Explanation text="Det finns inga fler spellistor." />
      )}
      {answer?.playlists.map((playlist, index) => {
        const { uri, name } = playlist;
        const position = page * PAGE_SIZE + index;
        const isCurrent = playback?.context === uri;
        const activity = playback?.isPlaying ? "Spelas nu" : "Pausad";
        return (
          <PlaylistRow
            // Nothing stops Spotify from sending one twice.
            key={`${uri} ${index}`}
            playlist={playlist}
            status={isCurrent ? activity : null}
            open={() => open({ ...playlist, position })}
            start={
              canStart
                ? () => press({ type: "playlist", uri, name, position })
                : undefined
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
        open={() => openLink(SPOTIFY_HOME)}
        refresh={refresh}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  row: { alignItems: "center", flexDirection: "row" },
  playlist: {
    alignItems: "center",
    columnGap: spacing.sm + spacing.xs,
    flex: 1,
    flexDirection: "row",
    minHeight: 64,
  },
  // Spotify asks for these corners on phones and on tablets.
  artwork: { borderRadius: 4, height: 56, width: 56 },
  artworkOnTablet: { borderRadius: 8 },
  noArtwork: {
    alignItems: "center",
    borderColor: colors.onPlayerMuted,
    borderWidth: 1,
    justifyContent: "center",
  },
  texts: { flex: 1, gap: 2 },
  name: { color: colors.onColor, fontFamily: fonts.bold, fontSize: 17 },
  details: {
    color: colors.onPlayerMuted,
    fontFamily: fonts.regular,
    fontSize: 15,
  },
});
