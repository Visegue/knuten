import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter, type Href } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { SettingsPage } from "@/components/settings-page";
import { TextButton } from "@/components/text-button";
import { describeMembers } from "@/domain/family";
import { useSettings } from "@/settings/settings-provider";
import { useSpotify } from "@/spotify/spotify-provider";
import { colors, fonts, spacing, touchTarget } from "@/theme/theme";

type RowProps = { title: string; detail?: string; color?: string; href: Href };

function Row({ title, detail, color, href }: RowProps) {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[`Ändra ${title}`, detail].filter(Boolean).join(", ")}
      onPress={() => router.push(href)}
      style={styles.row}
    >
      {color && <View style={[styles.dot, { backgroundColor: color }]} />}
      <Text style={styles.rowTitle}>{title}</Text>
      {detail && <Text style={styles.rowDetail}>{detail}</Text>}
    </Pressable>
  );
}

export default function SettingsScreen() {
  const router = useRouter();
  const { settings } = useSettings();
  const { members, calendars } = settings;
  const { accounts, protection } = useSpotify();

  return (
    <SettingsPage
      title="Inställningar"
      back={{ label: "Hela familjen", href: "/" }}
    >
      <View>
        <Text accessibilityRole="header" style={styles.heading}>
          Familjen
        </Text>
        {members.length === 0 && (
          <Text style={styles.empty}>
            Knuten visar påhittad exempeldata tills du lägger till den första
            personen.
          </Text>
        )}
        {members.map((member) => (
          <Row
            key={member.id}
            title={member.name}
            color={member.color}
            href={{
              pathname: "/settings/member/[id]",
              params: { id: member.id },
            }}
          />
        ))}
        <TextButton
          label="Lägg till person"
          onPress={() => router.push("/settings/member/new")}
        />
      </View>
      {(members.length > 0 || calendars.length > 0) && (
        <View>
          <Text accessibilityRole="header" style={styles.heading}>
            Kalendrar
          </Text>
          {calendars.length === 0 && (
            <Text style={styles.empty}>Inga kalendrar är tillagda.</Text>
          )}
          {calendars.map((calendar) => (
            <Row
              key={calendar.id}
              title={calendar.name}
              detail={
                calendar.assignedTo === "everyone"
                  ? "Hela familjen"
                  : describeMembers(calendar.assignedTo, members)
              }
              href={{
                pathname: "/settings/calendar/[id]",
                params: { id: calendar.id },
              }}
            />
          ))}
          {members.length > 0 && (
            <TextButton
              label="Lägg till kalender"
              onPress={() => router.push("/settings/calendar/new")}
            />
          )}
        </View>
      )}
      <View>
        <Text accessibilityRole="header" style={styles.heading}>
          Spotify
        </Text>
        {accounts.length > 0 ? (
          <Row
            // The names belong to what the code protects.
            title={
              protection === "code"
                ? "Konton och spelare"
                : accounts.map(({ name }) => name).join(", ")
            }
            detail={
              protection === "code"
                ? "Skyddat med kod"
                : accounts.length > 1
                  ? "Spotify-konton"
                  : "Spotify-konto"
            }
            href="/settings/spotify"
          />
        ) : (
          <TextButton
            label="Koppla ett Spotify-konto"
            onPress={() => router.push("/settings/spotify")}
          />
        )}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Felsökning"
        onPress={() => router.push("/settings/troubleshooting")}
        style={[styles.row, styles.troubleshooting]}
      >
        <Ionicons name="bug-outline" size={22} color={colors.ink} />
        <Text style={styles.rowTitle}>Felsökning</Text>
      </Pressable>
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  heading: {
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 22,
    paddingBottom: spacing.sm,
  },
  empty: {
    color: colors.inkMuted,
    fontFamily: fonts.regular,
    fontSize: 17,
    lineHeight: 23,
    paddingTop: spacing.md,
  },
  row: {
    alignItems: "center",
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    flexDirection: "row",
    gap: spacing.sm,
    minHeight: touchTarget + spacing.sm,
  },
  troubleshooting: { borderTopColor: colors.border, borderTopWidth: 1 },
  dot: { borderRadius: 10, height: 20, width: 20 },
  rowTitle: {
    color: colors.ink,
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 19,
  },
  rowDetail: {
    color: colors.inkMuted,
    flexShrink: 1,
    fontFamily: fonts.regular,
    fontSize: 16,
    textAlign: "right",
  },
});
