import { Link } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { FamilyMember } from "@/domain/family";
import { colors, fonts, spacing, touchTarget } from "@/theme/theme";

type Props = { member: FamilyMember; width?: number };

export function MemberLink({ member, width }: Props) {
  return (
    <Link
      href={{ pathname: "/member/[id]", params: { id: member.id } }}
      asChild
    >
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`Visa ${member.name}`}
        style={StyleSheet.flatten([styles.link, { width }])}
      >
        <View style={[styles.badge, { backgroundColor: member.color }]}>
          <Text style={styles.initial}>{member.name.charAt(0)}</Text>
        </View>
        <Text style={styles.name} numberOfLines={1}>
          {member.name}
        </Text>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  link: { alignItems: "center", gap: spacing.xs, minWidth: touchTarget },
  badge: {
    alignItems: "center",
    borderRadius: touchTarget / 2,
    height: touchTarget,
    justifyContent: "center",
    width: touchTarget,
  },
  initial: { color: colors.onColor, fontFamily: fonts.bold, fontSize: 22 },
  name: { color: colors.ink, fontFamily: fonts.medium, fontSize: 16 },
});
