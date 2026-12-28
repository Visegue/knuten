import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { PlaybackDevice } from "@/spotify/devices";
import type { Refusal } from "@/spotify/follow-playback";
import { colors, fonts, spacing, touchTarget } from "@/theme/theme";
import { Adjuster } from "./adjuster";
import { FormError, SubmitButton, TextField } from "./form";
import { LARGEST_TEXT, PlayerButton, type Press } from "./player-parts";
import { TextButton } from "./text-button";

const LOUDEST = 100;
/** A speaker fills a room, so a small step is already heard. */
const SMALL_STEP = 2;
const STEP = 10;
const loud: readonly string[] = [
  "speaker",
  "avr",
  "tv",
  "castaudio",
  "castvideo",
];

const within = (percent: number) => Math.min(LOUDEST, Math.max(0, percent));

/** Lies at the top, since the keyboard covers the player. */
function VolumeForm({
  device: { name, volume },
  choose,
  close,
}: {
  device: PlaybackDevice;
  choose: (percent: number) => void;
  close: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState(String(volume));
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    const percent = Number(text);
    if (!/^\d+$/.test(text) || percent > LOUDEST) {
      setError("Skriv ett tal från 0 till 100.");
      return;
    }
    choose(percent);
    close();
  };
  return (
    <Modal
      transparent
      animationType="fade"
      onRequestClose={close}
      supportedOrientations={["portrait", "landscape"]}
    >
      <View style={[styles.backdrop, { paddingTop: insets.top + spacing.md }]}>
        <Pressable
          // VoiceOver has the button for this.
          accessible={false}
          onPress={close}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.form}>
          <TextField
            autoFocus
            selectTextOnFocus
            label={`Volym på ${name}, 0–100 %`}
            keyboardType="number-pad"
            maxLength={3}
            value={text}
            onChangeText={setText}
            onSubmitEditing={submit}
          />
          <FormError text={error} />
          <View style={styles.actions}>
            <SubmitButton label="Ställ in" isBusy={false} onPress={submit} />
            <TextButton label="Avbryt" onPress={close} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

/** The most that a press can change the volume shown. */
const MOST_ROUNDED = 10;
/** After this, the volume can have been changed elsewhere. In milliseconds. */
const RECENT = 10_000;

/** The last of some small steps in a row. */
type Stepped = {
  percent: number;
  /** What the device reported before the first of them. */
  before: number;
  at: number;
};

function Changer({
  device,
  volume,
  isRefused,
  press,
}: {
  device: PlaybackDevice;
  volume: number;
  isRefused: boolean;
  press: Press;
}) {
  const [stepped, setStepped] = useState<Stepped | null>(null);
  const [dragged, setDragged] = useState<number | null>(null);
  const [isWriting, setIsWriting] = useState(false);
  if (isRefused && stepped) setStepped(null);

  const choose = (percent: number) => {
    setStepped(null);
    press({ type: "volume", device, percent });
  };
  const change = (direction: 1 | -1) => {
    const last = stepped && Date.now() - stepped.at < RECENT ? stepped : null;
    // A device with coarse steps of its own can round a small one away. Going
    // on from what was asked for gets it to move after a few.
    const added = last?.before === volume ? last.percent - volume : 0;
    const isStuck =
      Math.sign(added) === direction && Math.abs(added) < MOST_ROUNDED;
    const step = loud.includes(device.kind) ? SMALL_STEP : STEP;
    const percent = within(volume + (isStuck ? added : 0) + direction * step);
    choose(percent);
    // The volume shown is the one asked for until the device has answered.
    const before = last?.percent === volume ? last.before : volume;
    setStepped({ percent, before, at: Date.now() });
  };
  return (
    <View style={styles.volume}>
      <PlayerButton
        label="Sänk volymen"
        icon="volume-low"
        isEnabled={volume > 0}
        onPress={() => change(-1)}
      />
      <Adjuster
        label="Volym"
        value={volume}
        max={LOUDEST}
        describe={(percent) => `${percent} procent`}
        follow={setDragged}
        choose={(percent) => choose(Math.round(percent))}
        change={change}
      />
      <PlayerButton
        label="Höj volymen"
        icon="volume-high"
        isEnabled={volume < LOUDEST}
        onPress={() => change(1)}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Volym ${volume} procent`}
        accessibilityHint="Låter dig skriva volymen"
        onPress={() => setIsWriting(true)}
        style={styles.value}
      >
        <Text maxFontSizeMultiplier={LARGEST_TEXT} style={styles.valueText}>
          {Math.round(dragged ?? volume)} %
        </Text>
      </Pressable>
      {isWriting && (
        <VolumeForm
          device={device}
          choose={choose}
          close={() => setIsWriting(false)}
        />
      )}
    </View>
  );
}

/** Changes the volume of the device that plays, if Spotify allows it. */
export function Volume({
  device,
  refusal,
  press,
}: {
  device: PlaybackDevice;
  refusal: Refusal | null;
  press: Press;
}) {
  if (device.volume === null) {
    return (
      <Text maxFontSizeMultiplier={LARGEST_TEXT} style={styles.muted}>
        Volymen på {device.name} går inte att ändra från Knuten.
      </Text>
    );
  }
  return (
    <Changer
      // A drag or a written value must not end up on another device.
      key={device.id ?? device.name}
      device={device}
      volume={device.volume}
      isRefused={refusal !== null}
      press={press}
    />
  );
}

const styles = StyleSheet.create({
  volume: {
    alignItems: "center",
    columnGap: spacing.sm,
    flexDirection: "row",
  },
  value: {
    alignItems: "flex-end",
    justifyContent: "center",
    minHeight: touchTarget,
    minWidth: 60,
  },
  valueText: {
    color: colors.onColor,
    fontFamily: fonts.bold,
    fontSize: 17,
    fontVariant: ["tabular-nums"],
    textDecorationLine: "underline",
  },
  muted: {
    color: colors.onPlayerMuted,
    fontFamily: fonts.regular,
    fontSize: 16,
    textAlign: "center",
  },
  backdrop: {
    alignItems: "center",
    backgroundColor: "rgba(25, 20, 20, 0.6)",
    flex: 1,
    paddingHorizontal: spacing.md,
  },
  form: {
    backgroundColor: colors.background,
    borderRadius: spacing.sm,
    gap: spacing.md,
    maxWidth: 420,
    padding: spacing.md,
    width: "100%",
  },
  actions: { flexDirection: "row", gap: spacing.lg },
});
