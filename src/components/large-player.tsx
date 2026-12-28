import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import type { PlaybackDevice } from "@/spotify/devices";
import type { PlayerView } from "@/spotify/follow-playback";
import { colors, fonts, spacing, touchTarget } from "@/theme/theme";
import { useLayout } from "@/theme/use-layout";
import { AdjusterScrollView } from "./adjuster";
import { DeviceList } from "./device-list";
import { LARGEST_TEXT, PlayerButton, type Press } from "./player-parts";
import { PlaylistList } from "./playlist-list";

const VOLUME_STEP = 10;

/** Buttons are easier to hit than a slider on a wall, and to use by ear. */
function Volume({ device, press }: { device: PlaybackDevice; press: Press }) {
  const { volume, name } = device;
  if (volume === null) {
    return (
      <Text maxFontSizeMultiplier={LARGEST_TEXT} style={styles.muted}>
        Volymen på {name} går inte att ändra från Knuten.
      </Text>
    );
  }
  // Steps from what the speaker reports, since it may round to its own steps.
  const change = (step: number) =>
    press({
      type: "volume",
      device,
      percent: Math.min(100, Math.max(0, volume + step)),
    });
  return (
    <View style={styles.volume}>
      <PlayerButton
        label="Sänk volymen"
        icon="remove"
        isEnabled={volume > 0}
        onPress={() => change(-VOLUME_STEP)}
      />
      <Text
        accessibilityLiveRegion="polite"
        maxFontSizeMultiplier={LARGEST_TEXT}
        style={styles.volumeText}
      >
        Volym {volume} %
      </Text>
      <PlayerButton
        label="Höj volymen"
        icon="add"
        isEnabled={volume < 100}
        onPress={() => change(VOLUME_STEP)}
      />
    </View>
  );
}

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
  const device = state.status === "playback" ? state.playback.device : null;
  const music = (
    <>
      <View style={styles.contents}>{contents}</View>
      {notice}
      {controls}
      {device?.isControllable && <Volume device={device} press={press} />}
      {accounts}
    </>
  );
  const tabButtons = <Tabs tab={tab} open={openTab} />;
  const list =
    tab === "devices" ? (
      <DeviceList view={view} press={press} dismiss={dismiss} />
    ) : (
      <PlaylistList
        // Another account starts from the first page.
        key={accountId}
        view={view}
        press={press}
      />
    );

  if (!isTablet) {
    return (
      <>
        {sizeButtons}
        <AdjusterScrollView contentContainerStyle={styles.stacked}>
          {music}
          {tabButtons}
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
          key={tab}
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
  volume: {
    alignItems: "center",
    alignSelf: "center",
    columnGap: spacing.sm,
    flexDirection: "row",
  },
  volumeText: {
    color: colors.onColor,
    fontFamily: fonts.medium,
    fontSize: 18,
    fontVariant: ["tabular-nums"],
    minWidth: 120,
    textAlign: "center",
  },
  muted: {
    color: colors.onPlayerMuted,
    fontFamily: fonts.regular,
    fontSize: 16,
    textAlign: "center",
  },
});
