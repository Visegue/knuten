import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useCalendar } from "@/calendar/calendar-provider";
import { findDevice, type PlaybackDevice } from "@/spotify/devices";
import type { PlaybackState, Refusal } from "@/spotify/follow-playback";
import { useSpotify } from "@/spotify/spotify-provider";
import { useDevices } from "@/spotify/use-devices";
import { colors, fonts, spacing } from "@/theme/theme";
import { openSpotifyApp } from "./open-link";
import { LARGEST_TEXT, type Press } from "./player-parts";
import { describeKind, describeProblem } from "./player-texts";
import { TextButton } from "./text-button";

function DeviceRow({
  device,
  status,
  hint,
  isPreferred,
  choose,
  prefer,
}: {
  device: PlaybackDevice;
  /** What happens on it, or null if nothing does. */
  status: string | null;
  hint: string;
  isPreferred: boolean;
  /** Missing when it cannot be chosen now. */
  choose: (() => void) | undefined;
  /** Missing when it cannot be saved. */
  prefer: (() => void) | undefined;
}) {
  const { name } = device;
  const { name: kind, icon } = describeKind(device);
  const details = [
    kind,
    status,
    device.isControllable && device.id
      ? null
      : "Spotify låter inte Knuten styra den",
    isPreferred && "Förvald",
  ].filter(Boolean);
  const isCurrent = status !== null;
  const dimmed = !choose && !isCurrent && styles.unavailable;

  return (
    <View style={[styles.row, isCurrent && styles.rowCurrent]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[name, ...details].join(". ")}
        accessibilityHint={choose && hint}
        accessibilityState={{ disabled: !choose, selected: isCurrent }}
        disabled={!choose}
        onPress={choose}
        style={styles.device}
      >
        <Ionicons name={icon} size={26} color={colors.onColor} style={dimmed} />
        <View style={styles.texts}>
          <Text
            maxFontSizeMultiplier={LARGEST_TEXT}
            numberOfLines={2}
            style={[styles.name, dimmed]}
          >
            {name}
          </Text>
          <Text maxFontSizeMultiplier={LARGEST_TEXT} style={styles.details}>
            {details.join(" · ")}
          </Text>
        </View>
        {isCurrent && (
          <Ionicons name="checkmark-circle" size={26} color={colors.onColor} />
        )}
      </Pressable>
      {prefer && (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={`Förvald enhet: ${name}`}
          accessibilityState={{ checked: isPreferred }}
          aria-checked={isPreferred}
          onPress={prefer}
          style={styles.star}
        >
          <Ionicons
            name={isPreferred ? "star" : "star-outline"}
            size={26}
            color={colors.onColor}
          />
        </Pressable>
      )}
    </View>
  );
}

function Explanation({ text, isAlert }: { text: string; isAlert?: boolean }) {
  return (
    <Text
      accessibilityRole={isAlert ? "alert" : undefined}
      maxFontSizeMultiplier={LARGEST_TEXT}
      style={styles.explanation}
    >
      {text}
    </Text>
  );
}

/** Lists where the music can play, and moves or starts it there. */
export function DeviceList({
  state,
  refusal,
  press,
}: {
  state: PlaybackState;
  refusal: Refusal | null;
  press: Press;
}) {
  const { now } = useCalendar();
  const { preferredDevice, setPreferredDevice } = useSpotify();
  const { devices, isLoading, error, refresh } = useDevices();
  const [isAppMissing, setIsAppMissing] = useState(false);
  const [isUnsaved, setIsUnsaved] = useState(false);

  // What could not be found should not be offered again.
  const isGone = refusal?.problem === "device-gone";
  useEffect(() => {
    if (isGone) refresh();
  }, [isGone, refresh]);

  const playback = state.status === "playback" ? state.playback : null;
  const canChoose = playback !== null || state.status === "nothing";
  const preferred =
    devices && preferredDevice && findDevice(devices, preferredDevice);
  const prefer = async (device: PlaybackDevice | null) => {
    setIsUnsaved(false);
    try {
      await setPreferredDevice(
        device?.id
          ? { id: device.id, name: device.name, kind: device.kind }
          : null,
      );
    } catch {
      setIsUnsaved(true);
    }
  };
  const openApp = async () => setIsAppMissing(!(await openSpotifyApp()));

  const showDevice = (device: PlaybackDevice, index: number) => {
    const { id, name, isControllable } = device;
    const current = playback?.device;
    const isCurrent =
      !!current && (current.id ? current.id === id : current.name === name);
    const activity = playback?.isPlaying ? "Spelas här" : "Pausad här";
    const isAvailable = isControllable && id !== null;
    // Spotify can remember paused music on a device that has gone to sleep.
    const isAsleep =
      isCurrent && (!current.isActive || refusal?.problem === "no-device");
    const type = playback && !isAsleep ? "move" : "start";
    return (
      <DeviceRow
        // Several can lack an ID.
        key={id ?? index}
        device={device}
        status={isCurrent ? activity : null}
        hint={type === "move" ? "Flyttar musiken hit" : "Startar musiken här"}
        isPreferred={device === preferred}
        choose={
          canChoose && isAvailable && (!isCurrent || isAsleep)
            ? () => press({ type, device })
            : undefined
        }
        prefer={
          isAvailable
            ? () => void prefer(device === preferred ? null : device)
            : undefined
        }
      />
    );
  };

  return (
    <View style={styles.list}>
      <View style={styles.header}>
        <Text
          accessibilityRole="header"
          maxFontSizeMultiplier={LARGEST_TEXT}
          style={styles.heading}
        >
          Uppspelningsenheter
        </Text>
        <TextButton
          isOnDark
          label="Uppdatera"
          maxFontSizeMultiplier={LARGEST_TEXT}
          onPress={refresh}
        />
      </View>
      {isLoading && !devices && <Explanation text="Söker efter enheter…" />}
      {error && (
        <Explanation
          isAlert
          text={describeProblem(
            error.problem,
            error.retryAt,
            now,
            "Det gick inte att hämta enheterna.",
          )}
        />
      )}
      {devices?.length === 0 && (
        <Explanation text="Spotify hittar inga enheter. Öppna Spotify på telefonen, datorn eller högtalaren där musiken ska spelas, och tryck sedan på Uppdatera." />
      )}
      {devices && preferredDevice && !preferred && (
        <View>
          <Explanation
            text={`${preferredDevice.name} är förvald men inte tillgänglig just nu. Välj en annan enhet så länge.`}
          />
          <TextButton
            isOnDark
            label="Ta bort som förvald"
            maxFontSizeMultiplier={LARGEST_TEXT}
            onPress={() => void prefer(null)}
          />
        </View>
      )}
      {devices?.map(showDevice)}
      {isUnsaved && (
        <Explanation
          isAlert
          text="Den förvalda enheten kunde inte sparas. Försök igen."
        />
      )}
      {!!devices?.length && (
        <Explanation text="Stjärnan markerar den förvalda enheten. Den används när kontot inte spelar någonstans." />
      )}
      <Explanation text="Saknas en enhet? Spotify-appen kan visa fler." />
      <TextButton
        isOnDark
        label="Öppna Spotify-appen"
        maxFontSizeMultiplier={LARGEST_TEXT}
        onPress={() => void openApp()}
      />
      {isAppMissing && (
        <Explanation
          isAlert
          text="Spotify-appen är inte installerad på den här enheten."
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  header: {
    alignItems: "center",
    columnGap: spacing.md,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  heading: { color: colors.onColor, fontFamily: fonts.bold, fontSize: 20 },
  row: {
    alignItems: "center",
    borderColor: colors.onPlayerMuted,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: "row",
  },
  rowCurrent: { borderColor: colors.onColor, borderWidth: 2 },
  device: {
    alignItems: "center",
    columnGap: spacing.sm + spacing.xs,
    flex: 1,
    flexDirection: "row",
    minHeight: 64,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  unavailable: { opacity: 0.6 },
  star: {
    alignItems: "center",
    height: 56,
    justifyContent: "center",
    width: 56,
  },
  texts: { flex: 1, gap: 2 },
  name: { color: colors.onColor, fontFamily: fonts.bold, fontSize: 17 },
  details: {
    color: colors.onPlayerMuted,
    fontFamily: fonts.regular,
    fontSize: 15,
  },
  explanation: {
    color: colors.onColor,
    fontFamily: fonts.regular,
    fontSize: 16,
  },
});
