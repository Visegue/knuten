import { Image, StyleSheet } from "react-native";

import { CopyField } from "@/components/copy-field";
import { openLink } from "@/components/open-link";
import { Paragraph, Section } from "@/components/prose";
import { SettingsPage } from "@/components/settings-page";
import { TextButton } from "@/components/text-button";
import { REDIRECT_URI } from "@/spotify/spotify-login";
import { spacing } from "@/theme/theme";

const DASHBOARD = "https://developer.spotify.com/dashboard";

export default function SpotifyGuideScreen() {
  return (
    <SettingsPage
      title="Skapa ett app-id"
      back={{ label: "Spotify", href: "/settings/spotify" }}
    >
      <Paragraph>
        Spotify vill att varje familj har ett eget app-id. En vuxen med Spotify
        Premium skapar det en gång. Det kostar inget extra.
      </Paragraph>
      <Section title="1. Öppna Spotifys sida">
        <Paragraph>
          Skanna koden med en telefon, skriv developer.spotify.com/dashboard på
          en dator eller öppna sidan här. Logga in med ditt vanliga
          Spotify-konto. Första gången får du godkänna Spotifys villkor för
          utvecklare.
        </Paragraph>
        <Image
          accessibilityLabel="QR-kod till Spotifys sida"
          source={require("../../../../assets/spotify-dashboard-qr.png")}
          style={styles.code}
        />
        <TextButton
          label="Öppna sidan här"
          onPress={() => openLink(DASHBOARD)}
        />
      </Section>
      <Section title="2. Skapa appen">
        <Paragraph>
          Välj Create app och fyll i fälten så här. Adressen måste vara exakt
          likadan.
        </Paragraph>
        <CopyField label="App name" value="Knuten" />
        <CopyField label="App description" value="Familjens panel hemma" />
        <CopyField label="Redirect URI" value={REDIRECT_URI} />
        <Paragraph>
          Om Spotify frågar vilket API du ska använda väljer du Web API. Läs och
          godkänn villkoren och välj Save.
        </Paragraph>
      </Section>
      <Section title="3. Kopiera app-id:t">
        <Paragraph>
          På appens sida står Client ID. Det är familjens app-id. Kopiera det
          och klistra in det i Knuten. Dela det inte med någon utanför familjen.
        </Paragraph>
        <Paragraph>
          Skapade du appen på en annan enhet kan du skriva av app-id:t. Det har
          32 tecken, bara siffror och bokstäverna a till f.
        </Paragraph>
        <Paragraph>
          Där finns också Client secret. Knuten behöver den inte, så låt den
          vara.
        </Paragraph>
      </Section>
      <Section title="4. Lägg till andra konton">
        <Paragraph>
          Ditt eget konto fungerar direkt. Ska någon annans konto användas
          öppnar du User Management på appens sida, fyller i personens namn och
          e-postadress och väljer Add user. Adressen måste vara exakt den som
          personen använder hos Spotify.
        </Paragraph>
        <Paragraph>Det går att lägga till högst fem andra konton.</Paragraph>
      </Section>
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  code: { height: 180, marginVertical: spacing.sm, width: 180 },
});
