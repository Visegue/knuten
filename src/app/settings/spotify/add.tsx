import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";

import { ConnectForm } from "@/components/connect-form";
import { openLink } from "@/components/open-link";
import { Paragraph, Section } from "@/components/prose";
import { SpotifyPage } from "@/components/spotify-page";
import { TextButton } from "@/components/text-button";
import { MOST_ACCOUNTS } from "@/spotify/accounts";
import { DASHBOARD } from "@/spotify/spotify-login";
import { useSpotify, type Connected } from "@/spotify/spotify-provider";

/** Spotify refuses an account that it has not been told about first. */
function AddAccount() {
  const router = useRouter();
  const { accounts } = useSpotify();
  const [isListed, setIsListed] = useState(false);
  const isOpen = useRef(true);
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);

  const showAccounts = ({ id, isNew }: Connected) => {
    // Somebody may have left while Spotify answered.
    if (!isOpen.current) return;
    router.dismissTo({
      pathname: "/settings/spotify",
      params: { connected: id, isNew: String(isNew) },
    });
  };

  if (accounts.length >= MOST_ACCOUNTS) {
    return (
      <Paragraph>
        Sex konton är kopplade, och fler tillåter inte Spotify. Koppla bort ett
        av dem först.
      </Paragraph>
    );
  }
  return (
    <>
      <Section title="1. Lägg till kontot hos Spotify">
        <Paragraph>
          Den som skapade familjens app-id loggar in på Spotifys sida, öppnar
          appen och väljer User Management. Fyll i namnet och den e-postadress
          som det nya kontot har hos Spotify, och välj Add user.
        </Paragraph>
        <Paragraph>
          Högst sex konton ryms: den som skapade app-id:t och fem till. Den som
          skapade app-id:t behöver inte läggas till.
        </Paragraph>
        <TextButton
          label="Öppna Spotifys sida"
          onPress={() => openLink(DASHBOARD)}
        />
        {!isListed && (
          <TextButton
            label="Kontot är tillagt, fortsätt"
            onPress={() => setIsListed(true)}
          />
        )}
      </Section>
      {isListed && (
        <ConnectForm
          title="2. Logga in med kontot"
          hint="Den som kontot tillhör läser och godkänner villkoren och loggar sedan in."
          onConnected={showAccounts}
        />
      )}
    </>
  );
}

export default function AddAccountScreen() {
  return (
    <SpotifyPage
      title="Lägg till konto"
      back={{ label: "Spotify", href: "/settings/spotify" }}
    >
      <AddAccount />
    </SpotifyPage>
  );
}
