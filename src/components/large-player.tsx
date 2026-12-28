import type { ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import type { PlaybackDevice } from "@/spotify/devices";
import type { PlaybackState, Refusal } from "@/spotify/follow-playback";
import { colors, fonts, spacing } from "@/theme/theme";
import { useLayout } from "@/theme/use-layout";
import { DeviceList } from "./device-list";
import { LARGEST_TEXT, PlayerButton, type Press } from "./player-parts";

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

/** The music beside the playback devices, or above them on a phone. */
export function LargePlayer({
  state,
  refusal,
  press,
  contents,
  notice,
  controls,
  sizeButtons,
}: {
  state: PlaybackState;
  refusal: Refusal | null;
  press: Press;
  contents: ReactNode;
  notice: ReactNode;
  controls: ReactNode;
  sizeButtons: ReactNode;
}) {
  const { isTablet } = useLayout();
  const device = state.status === "playback" ? state.playback.device : null;
  const music = (
    <>
      <View style={styles.contents}>{contents}</View>
      {notice}
      {controls}
      {device?.isControllable && <Volume device={device} press={press} />}
    </>
  );
  const devices = <DeviceList state={state} refusal={refusal} press={press} />;

  if (!isTablet) {
    return (
      <>
        {sizeButtons}
        <ScrollView contentContainerStyle={styles.stacked}>
          {music}
          {devices}
        </ScrollView>
      </>
    );
  }
  return (
    <View style={styles.columns}>
      <ScrollView style={styles.music} contentContainerStyle={styles.stacked}>
        {music}
      </ScrollView>
      <View style={styles.devices}>
        {sizeButtons}
        <ScrollView contentContainerStyle={styles.stacked}>
          {devices}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  columns: { columnGap: spacing.xl, flex: 1, flexDirection: "row" },
  music: { flex: 1 },
  devices: { flex: 1 },
  stacked: { gap: spacing.md, paddingVertical: spacing.sm },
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
