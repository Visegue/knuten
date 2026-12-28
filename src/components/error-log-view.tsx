import Ionicons from "@expo/vector-icons/Ionicons";
import * as Clipboard from "expo-clipboard";
import * as Sharing from "expo-sharing";
import { useRef, useState, useSyncExternalStore } from "react";
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { keyOf } from "@/diagnostics/error-log";
import {
  countOf,
  formatEntry,
  formatLog,
  nameOf,
  placeOf,
} from "@/diagnostics/format-entry";
import type { LogEntry } from "@/diagnostics/log-entry";
import { errorLog, reportError } from "@/diagnostics/report-error";
import { formatMoment } from "@/domain/format";
import { deleteSharedLog, writeSharedLog } from "@/settings/device-storage";
import { colors, fonts, spacing, touchTarget } from "@/theme/theme";
import { FormError, RemoveButton } from "./form";
import { TextButton } from "./text-button";
import { useNow } from "./use-now";

/** Rows on the first page. A full log has too many to show at once. */
const PAGE_SIZE = 50;

function Entry({ entry, now }: { entry: LogEntry; now: Date }) {
  const [isOpen, setIsOpen] = useState(false);
  const [outcome, setOutcome] = useState<string | null>(null);
  const name = nameOf(entry.error);
  const place = placeOf(entry);
  const time = `${formatMoment(new Date(entry.last), now)}, ${countOf(entry)}`;

  const copy = async () => {
    try {
      await Clipboard.setStringAsync(formatEntry(entry));
      setOutcome("Kopierat");
      AccessibilityInfo.announceForAccessibility("Felet kopierat");
    } catch (caught) {
      reportError(caught, { area: "app", step: "copy" });
      setOutcome("Det gick inte att kopiera.");
    }
  };

  return (
    <View style={styles.entry}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[name, place, time].join(". ")}
        accessibilityState={{ expanded: isOpen }}
        aria-expanded={isOpen}
        onPress={() => setIsOpen(!isOpen)}
        style={styles.row}
      >
        <View style={styles.texts}>
          <Text style={styles.name}>{name}</Text>
          <Text style={styles.detail}>{place}</Text>
          <Text style={styles.detail}>{time}</Text>
        </View>
        <Ionicons
          name={isOpen ? "chevron-up" : "chevron-down"}
          size={22}
          color={colors.ink}
        />
      </Pressable>
      {isOpen && (
        <View style={styles.details}>
          <Text selectable style={styles.report}>
            {formatEntry(entry)}
          </Text>
          <View style={styles.actions}>
            <TextButton
              icon="copy-outline"
              label="Kopiera"
              onPress={() => void copy()}
            />
            {outcome && <Text style={styles.detail}>{outcome}</Text>}
          </View>
        </View>
      )}
    </View>
  );
}

/** Lists the saved errors. Needs neither the settings nor the other pages. */
export function ErrorLogView() {
  const entries = useSyncExternalStore(
    errorLog.subscribe,
    errorLog.getEntries,
    errorLog.getEntries,
  );
  const now = useNow();
  const [shown, setShown] = useState(PAGE_SIZE);
  const [problem, setProblem] = useState<string | null>(null);

  const isSharing = useRef(false);
  const share = async () => {
    // Another share would lose its file when the first one is done.
    if (isSharing.current) return;
    isSharing.current = true;
    setProblem(null);
    try {
      await Sharing.shareAsync(writeSharedLog(formatLog(entries)), {
        mimeType: "text/plain",
        UTI: "public.plain-text",
      });
    } catch (caught) {
      reportError(caught, { area: "app", step: "share-log" });
      setProblem("Det gick inte att dela loggen.");
    }
    try {
      deleteSharedLog();
    } catch (caught) {
      reportError(caught, { area: "storage", step: "share-log" });
    }
    isSharing.current = false;
  };

  const clear = () => {
    setProblem(null);
    try {
      errorLog.clear();
    } catch (caught) {
      reportError(caught, { area: "storage", step: "clear-log" });
      setProblem("Loggen kunde inte rensas. Försök igen.");
    }
  };

  if (entries.length === 0) {
    return <Text style={styles.empty}>Inga fel är sparade.</Text>;
  }
  return (
    <View style={styles.log}>
      <View>
        {entries.slice(0, shown).map((entry) => (
          <Entry key={keyOf(entry)} entry={entry} now={now} />
        ))}
      </View>
      {entries.length > shown && (
        <TextButton
          label="Visa fler"
          onPress={() => setShown(shown + PAGE_SIZE)}
        />
      )}
      <FormError text={problem} />
      <View style={styles.actions}>
        <TextButton
          icon="share-outline"
          label="Dela loggen"
          onPress={() => void share()}
        />
        <RemoveButton
          icon="trash-outline"
          label="Rensa loggen"
          confirmation="Vill du ta bort alla sparade fel från enheten?"
          onConfirm={clear}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  log: { gap: spacing.md },
  empty: {
    color: colors.inkMuted,
    fontFamily: fonts.regular,
    fontSize: 17,
    lineHeight: 23,
  },
  entry: {
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    paddingVertical: spacing.xs,
  },
  row: {
    alignItems: "center",
    flexDirection: "row",
    gap: spacing.md,
    minHeight: touchTarget,
    paddingVertical: spacing.xs,
  },
  texts: { flex: 1, gap: 2 },
  name: { color: colors.ink, fontFamily: fonts.medium, fontSize: 18 },
  detail: { color: colors.inkMuted, fontFamily: fonts.regular, fontSize: 16 },
  details: { gap: spacing.xs, paddingBottom: spacing.sm },
  report: {
    backgroundColor: colors.surface,
    borderRadius: spacing.sm,
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 16,
    lineHeight: 23,
    padding: spacing.md,
  },
  actions: {
    alignItems: "center",
    columnGap: spacing.lg,
    flexDirection: "row",
    flexWrap: "wrap",
  },
});
