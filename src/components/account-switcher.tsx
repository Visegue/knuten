import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useCalendar } from "@/calendar/calendar-provider";
import { toDayKey } from "@/domain/day";
import { formatDate } from "@/domain/format";
import { loginEndsAt, needsLoginSoon } from "@/spotify/spotify-login";
import { useSpotify, type ConnectedAccount } from "@/spotify/spotify-provider";
import { colors, fonts, spacing, touchTarget } from "@/theme/theme";
import { Explanation, LARGEST_TEXT } from "./player-parts";
import { TextButton } from "./text-button";

/** Tells about logins that end soon or should have ended. */
function LoginReminders({ accounts }: { accounts: ConnectedAccount[] }) {
  const router = useRouter();
  const { now } = useCalendar();
  const reminders = accounts.flatMap((account) => {
    if (!needsLoginSoon(account, now)) return [];
    const end = loginEndsAt(account);
    if (end > now) {
      return `${account.name} behöver logga in igen senast ${formatDate(toDayKey(end))}.`;
    }
    // Spotify can let it work for a few more days, so nothing is certain.
    return `${account.name} behöver logga in igen.`;
  });
  if (reminders.length === 0) return null;
  return (
    <View style={styles.reminders}>
      <Explanation text={reminders.join("\n")} />
      <TextButton
        isOnDark
        label="Öppna inställningarna"
        maxFontSizeMultiplier={LARGEST_TEXT}
        onPress={() => router.push("/settings/spotify")}
      />
    </View>
  );
}

/** Chooses whose music the player shows. The music itself goes on. */
export function AccountSwitcher({ active }: { active: ConnectedAccount }) {
  const { accounts, setActiveAccount } = useSpotify();
  const [hasFailed, setHasFailed] = useState(false);

  const choose = async (id: string) => {
    setHasFailed(false);
    try {
      await setActiveAccount(id);
    } catch {
      setHasFailed(true);
    }
  };

  return (
    <>
      {accounts.length > 1 && (
        <View
          accessibilityLabel="Konto"
          accessibilityRole="radiogroup"
          style={styles.accounts}
        >
          {accounts.map(({ id, name }) => {
            const isActive = id === active.id;
            return (
              <Pressable
                key={id}
                accessibilityRole="radio"
                accessibilityLabel={`Visa ${name}`}
                accessibilityState={{ checked: isActive }}
                aria-checked={isActive}
                // Also the active one, since another choice may be under way.
                onPress={() => void choose(id)}
                style={[styles.account, isActive && styles.accountActive]}
              >
                {isActive && (
                  <Ionicons name="checkmark" size={20} color={colors.onColor} />
                )}
                <Text
                  maxFontSizeMultiplier={LARGEST_TEXT}
                  numberOfLines={1}
                  style={styles.name}
                >
                  {name}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
      {hasFailed && (
        <Explanation
          isAlert
          text="Det gick inte att byta konto. Försök igen."
        />
      )}
      <LoginReminders accounts={accounts} />
    </>
  );
}

const styles = StyleSheet.create({
  accounts: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    justifyContent: "center",
  },
  account: {
    alignItems: "center",
    borderColor: colors.onPlayerMuted,
    borderRadius: touchTarget / 2,
    borderWidth: 1,
    columnGap: spacing.xs,
    flexDirection: "row",
    maxWidth: "100%",
    minHeight: touchTarget,
    paddingHorizontal: spacing.md,
  },
  accountActive: { borderColor: colors.onColor, borderWidth: 2 },
  name: {
    color: colors.onColor,
    flexShrink: 1,
    fontFamily: fonts.medium,
    fontSize: 17,
  },
  reminders: {
    alignItems: "center",
    columnGap: spacing.md,
    flexDirection: "row",
    flexWrap: "wrap",
  },
});
