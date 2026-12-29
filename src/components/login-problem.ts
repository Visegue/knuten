import { SpotifyError, type SpotifyProblem } from "@/spotify/spotify-login";

const problemTexts: Record<SpotifyProblem, string> = {
  "not-an-app-id":
    "Det här är inget app-id. Kopiera hela Client ID från appens sida hos Spotify. Det har 32 tecken.",
  "wrong-app-id":
    "Spotify känner inte igen app-id:t. Kopiera Client ID på nytt från appens sida hos Spotify. Är ett app-id redan sparat tar du bort det först.",
  full: "Sex konton är redan kopplade, och fler tillåter inte Spotify. Koppla bort ett av dem först.",
  cancelled:
    "Inloggningen avbröts. Visade Spotify INVALID_CLIENT är app-id:t fel, eller så skiljer sig adressen under Redirect URI från den i guiden.",
  declined: "Du godkände inte Knuten hos Spotify, så kontot kopplades inte.",
  "not-listed":
    "Spotify nekade kontot. Troligen saknas det i appens användarlista. Lägg till kontots e-postadress under User Management, som steg 4 i guiden visar, och försök igen. Den som skapade app-id:t behöver också ha Premium.",
  expired:
    "Inloggningen har gått ut eller tagits bort hos Spotify. Logga in igen.",
  unreachable:
    "Spotify gick inte att nå. Kontrollera internetanslutningen och försök igen.",
  busy: "Spotify tar inte emot fler anrop just nu. Försök igen senare.",
  "server-error": "Spotify har problem just nu. Försök igen senare.",
  interrupted:
    "Kontot eller app-id:t togs bort under inloggningen, så inget sparades.",
  "no-premium": "Kontot behöver Spotify Premium.",
  "no-device": "Ingen uppspelningsenhet är aktiv.",
  "device-gone": "Uppspelningsenheten är inte tillgänglig just nu.",
  "not-controllable": "Uppspelningsenheten går inte att styra.",
  "playlist-gone": "Spellistan finns inte kvar.",
  unreadable: "Spotify låter inte Knuten visa låtarna.",
  "not-permitted":
    "Knuten har inte tillåtelse att visa det här. Logga in igen.",
  refused: "Spotify utförde inte kommandot. Försök igen.",
  "ios-only": "Det går bara att koppla Spotify i appen på iPad och iPhone.",
  failed: "Något gick fel i kontakten med Spotify. Försök igen.",
};

/** Anything but a SpotifyError comes from saving on the device. */
export const describeLoginProblem = (caught: unknown) =>
  caught instanceof SpotifyError
    ? problemTexts[caught.problem]
    : "Uppgifterna kunde inte läsas eller sparas på enheten. Försök igen.";
