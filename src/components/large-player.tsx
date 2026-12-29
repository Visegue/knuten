import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ScrollViewInstance,
} from "react-native";

import type { PlayerView } from "@/spotify/follow-playback";
import type { ListedPlaylist } from "@/spotify/playlists";
import { colors, fonts, spacing, touchTarget } from "@/theme/theme";
import { useLayout } from "@/theme/use-layout";
import { AdjusterScrollView } from "./adjuster";
import { DeviceList } from "./device-list";
import { OpenPlaylist } from "./open-playlist";
import { LARGEST_TEXT, type Press } from "./player-parts";
import { PlaylistList } from "./playlist-list";
import { Volume } from "./volume";

/** What the large player shows beside the music. */
export type Tab = "playlists" | "devices";
const tabs: { id: Tab; label: string }[] = [
  { id: "playlists", label: "Spellistor" },
  { id: "devices", label: "Enheter" },
];

function Tabs({ tab, open }: { tab: Tab; open: (tab: Tab) => void }) {
  return (
    <View accessibilityRole="tablist" style={styles.tabs}>
      {tabs.map(({ id, label }) => (
        <Pressable
          key={id}
          accessibilityRole="tab"
          accessibilityLabel={label}
          accessibilityState={{ selected: id === tab }}
          aria-selected={id === tab}
          onPress={() => open(id)}
          style={[styles.tab, id === tab && styles.tabSelected]}
        >
          <Text
            maxFontSizeMultiplier={LARGEST_TEXT}
            style={[styles.tabText, id === tab && styles.tabTextSelected]}
          >
            {label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Where somebody is among the playlists. Pages count from zero. */
type Place = {
  page: number;
  /** The playlist whose tracks are shown, if one is. */
  opened: { playlist: ListedPlaylist; page: number } | null;
};
const firstPlace: Place = { page: 0, opened: null };

/** The music beside one of the lists, or above it on a phone. */
export function LargePlayer({
  accountId,
  view,
  press,
  dismiss,
  tab,
  openTab,
  contents,
  notice,
  controls,
  accounts,
  sizeButtons,
}: {
  accountId: string;
  view: PlayerView;
  press: Press;
  dismiss: () => void;
  tab: Tab;
  openTab: (tab: Tab) => void;
  contents: ReactNode;
  notice: ReactNode;
  controls: ReactNode;
  accounts: ReactNode;
  sizeButtons: ReactNode;
}) {
  const { isTablet } = useLayout();
  const { state } = view;
  // Here and not in the list, which is replaced while a device is chosen.
  const [{ owner, place }, setPlaces] = useState({
    owner: accountId,
    place: firstPlace,
  });
  // Nothing may be left from another account, not even when it is shown again.
  if (owner !== accountId) {
    setPlaces({ owner: accountId, place: firstPlace });
  }
  const { page, opened } = owner === accountId ? place : firstPlace;
  const go = (change: Partial<Place>) =>
    setPlaces({ owner: accountId, place: { page, opened, ...change } });

  const phoneScroll = useRef<ScrollViewInstance>(null);
  const listTop = useRef(0);
  const openedUri = opened?.playlist.uri;
  const lastUri = useRef(openedUri);
  useEffect(() => {
    if (lastUri.current === openedUri) return;
    lastUri.current = openedUri;
    // The new list would otherwise be shown from somewhere in the middle.
    phoneScroll.current?.scrollTo({ y: listTop.current, animated: false });
  }, [openedUri]);

  const device = state.status === "playback" ? state.playback.device : null;
  const music = (
    <>
      <View style={styles.contents}>{contents}</View>
      {notice}
      {controls}
      {device?.isControllable && (
        <Volume device={device} refusal={view.refusal} press={press} />
      )}
      {accounts}
    </>
  );
  const tabButtons = <Tabs tab={tab} open={openTab} />;
  const list =
    tab === "devices" ? (
      <DeviceList view={view} press={press} dismiss={dismiss} />
    ) : opened ? (
      <OpenPlaylist
        playlist={opened.playlist}
        page={opened.page}
        openPage={(next) => go({ opened: { ...opened, page: next } })}
        close={() => go({ opened: null })}
        view={view}
        press={press}
      />
    ) : (
      <PlaylistList
        page={page}
        openPage={(next) => go({ page: next })}
        open={(playlist) => go({ opened: { playlist, page: 0 } })}
        view={view}
        press={press}
      />
    );

  if (!isTablet) {
    return (
      <>
        {sizeButtons}
        <AdjusterScrollView
          ref={phoneScroll}
          contentContainerStyle={styles.stacked}
        >
          {music}
          <View
            onLayout={({ nativeEvent }) => {
              listTop.current = nativeEvent.layout.y;
            }}
          >
            {tabButtons}
          </View>
          {list}
        </AdjusterScrollView>
      </>
    );
  }
  return (
    <View style={styles.columns}>
      <AdjusterScrollView
        style={styles.music}
        // The accounts at the end should be seen without scrolling.
        contentContainerStyle={[styles.stacked, styles.dense]}
      >
        {music}
      </AdjusterScrollView>
      <View style={styles.devices}>
        <View style={styles.top}>
          {tabButtons}
          {sizeButtons}
        </View>
        <ScrollView
          // Another list starts from the top.
          key={tab === "playlists" ? `${tab} ${openedUri}` : tab}
          contentContainerStyle={styles.stacked}
        >
          {list}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  columns: { columnGap: spacing.xl, flex: 1, flexDirection: "row" },
  music: { flex: 1 },
  devices: { flex: 1 },
  dense: { gap: spacing.sm },
  stacked: { gap: spacing.md, paddingVertical: spacing.sm },
  top: {
    alignItems: "center",
    columnGap: spacing.sm,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  tabs: { columnGap: spacing.sm, flexDirection: "row" },
  tab: {
    borderBottomColor: "transparent",
    borderBottomWidth: 3,
    justifyContent: "center",
    minHeight: touchTarget,
    paddingHorizontal: spacing.md,
  },
  tabSelected: { borderBottomColor: colors.onColor },
  tabText: {
    color: colors.onPlayerMuted,
    fontFamily: fonts.medium,
    fontSize: 18,
  },
  tabTextSelected: { color: colors.onColor, fontFamily: fonts.bold },
  // What it holds grows to fill a row.
  contents: { flexDirection: "row" },
});
