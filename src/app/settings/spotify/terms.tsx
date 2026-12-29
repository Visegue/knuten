import { Paragraph, Section } from "@/components/prose";
import { SettingsPage } from "@/components/settings-page";

/** Covers what Spotify's Developer Terms, V.11 and V.12, require at least. */
export default function SpotifyTermsScreen() {
  return (
    <SettingsPage
      title="Villkor och integritet"
      back={{ label: "Spotify", href: "/settings/spotify" }}
    >
      <Paragraph>
        Det här gäller när du kopplar ett Spotify-konto till Knuten. Ansvarig är
        den person i familjen som har registrerat app-id:t hos Spotify. Här
        kallas personen den ansvariga.
      </Paragraph>
      <Section title="Användarvillkor">
        <Paragraph>
          Spotify-delen är till för privat bruk hemma och får bara användas av
          vuxna.
        </Paragraph>
        <Paragraph>
          Den ansvariga svarar för den här installationen av Knuten. Spotify och
          andra utomstående ansvarar inte för Knuten.
        </Paragraph>
        <Paragraph>
          Knuten är inte gjord eller godkänd av Spotify och lämnar inga
          garantier eller utfästelser för Spotifys räkning. Alla underförstådda
          garantier för Spotifys plattform, tjänst och innehåll undantas, till
          exempel att de är säljbara, passar ett visst ändamål eller inte gör
          intrång i andras rättigheter.
        </Paragraph>
        <Paragraph>
          Du får inte ändra Spotifys plattform, tjänst eller innehåll eller
          skapa något nytt som bygger på dem. Du får inte heller dekompilera,
          demontera eller på annat sätt ta fram källkoden till dem, i den mån
          lagen tillåter ett sådant förbud.
        </Paragraph>
        <Paragraph>
          Spotify är tredjepartsförmånstagare till de här villkoren och
          integritetspolicyn. Det betyder att Spotify har rätt att kräva direkt
          av dig att de följs.
        </Paragraph>
      </Section>
      <Section title="Integritetspolicy">
        <Paragraph>
          När du kopplar ditt konto och använder Spotify-delen hanteras dina
          uppgifter enligt den här policyn.
        </Paragraph>
        <Paragraph>
          Knuten hämtar uppgifterna direkt från Spotify när du har loggat in.
          Ditt lösenord skriver du bara hos Spotify, och Knuten ser det aldrig.
        </Paragraph>
        <Paragraph>
          Det här sparas i enhetens nyckelring: ditt konto-id och namn hos
          Spotify, en nyckel som håller dig inloggad och när du loggade in.
          Väljer ni en förvald uppspelningsenhet sparas också dess id, namn och
          typ där. De raderas när kontot den valdes för kopplas bort.
        </Paragraph>
        <Paragraph>
          Du ger också Knuten rätt att se vad du spelar och på vilka enheter,
          att styra musiken och att se dina spellistor och gillade låtar. De
          uppgifterna får bara användas för att visa och styra musiken i Knuten.
        </Paragraph>
        <Paragraph>
          Knuten har ingen server. Uppgifterna skickas bara mellan enheten och
          Spotify och delas inte med någon annan. Den som använder enheten kan
          se det som visas.
        </Paragraph>
        <Paragraph>
          Knuten använder inga kakor. Spotifys inloggningssida kan använda
          kakor, även från andra företag. Sidan öppnas i ett privat fönster, så
          kakorna försvinner när det stängs. Du väljer vilka kakor du godkänner
          på Spotifys sida.
        </Paragraph>
        <Paragraph>
          Du kan ta tillbaka ditt godkännande när som helst genom att koppla
          bort kontot under Inställningar, Spotify. Då raderas alla uppgifter om
          ditt konto från enheten direkt. Familjens app-id finns kvar tills
          någon tar bort det. Du kan också ta bort Knutens åtkomst på ditt konto
          hos Spotify.
        </Paragraph>
        <Paragraph>
          Har du frågor om dina uppgifter vänder du dig till den ansvariga.
        </Paragraph>
      </Section>
    </SettingsPage>
  );
}
