import { useRouter } from "expo-router";
import { useEffect } from "react";

import { CodeForm } from "@/components/code-form";
import { SettingsPage } from "@/components/settings-page";
import { useSpotify } from "@/spotify/spotify-provider";

/** A page of its own, since the keyboard would cover the player. */
export default function UnlockScreen() {
  const router = useRouter();
  const { isLocked, unlockPlayer } = useSpotify();

  useEffect(() => {
    // Also when the forgotten code has been removed with the accounts.
    if (!isLocked) router.dismissTo("/");
  }, [isLocked, router]);

  if (!isLocked) return null;
  return (
    <SettingsPage
      title="Lås upp spelaren"
      back={{ label: "Hela familjen", href: "/" }}
    >
      <CodeForm onRight={unlockPlayer} />
    </SettingsPage>
  );
}
