# Knuten

En hempanel för familjen. Knuten visar hela familjens dag på en väggfast iPad och ger varje person en egen vy, även i telefonen.

Projektet är i ett tidigt skede. Knuten läser kalendrar via iCal-länkar och visar påhittad exempeldata tills den första personen är tillagd. Kopplar ni ett Spotify-konto visar startsidan vad som spelas, och där går det att styra musiken, välja uppspelningsenhet, ändra volymen, starta spellistor, Gillade låtar eller enstaka låtar i dem och byta mellan familjens konton. Matsedel och hemstyrning är planerade och följs upp i [issues](https://github.com/Visegue/knuten/issues).

## Kom igång

Du behöver Node 24 och pnpm.

```bash
pnpm install
pnpm web
```

Så här öppnar du appen på en iPad eller iPhone:

1. Skapa ett gratis [Expo-konto](https://expo.dev/signup) och installera [Expo Go](https://expo.dev/go) från App Store.
2. Logga in med samma konto i Expo Go och på datorn med `npx expo login`. Expo Go på iOS kräver båda.
3. Kör `pnpm start` och skanna QR-koden med kameran. Från WSL når enheten normalt inte utvecklingsservern direkt. Kör då `pnpm start --tunnel`.

Projektet använder Expo SDK 58. Expo Go i App Store stöder bara den senaste SDK-versionen, så projektet behöver uppgraderas när Expo Go gör det.

## Lägg till en Google-kalender

1. Öppna [Google Kalender](https://calendar.google.com) på en dator och gå till kalenderns inställningar.
2. Under **Integrera kalender** kopierar du **Hemlig adress i iCal-format**. Jobb- och skolkonton kan sakna den.
3. Öppna Inställningar i Knuten, lägg till en person och klistra in adressen under **Lägg till kalender**.

Knuten kan bara läsa kalendern. Den hämtas var 15:e minut och när appen öppnas, men ändringar i Google kan ändå synas med fördröjning. Utan nätverk visas de senast hämtade händelserna, upp till fyra veckor framåt.

Adressen måste börja med `https://` och får inte skicka vidare till en annan adress.

Den som har adressen kan läsa hela kalendern. Om den sprids återställer du den i Google Kalender.

Webbversionen är till för utveckling. Den sparar inget när sidan stängs, och webbläsaren blockerar normalt hämtning från Google.

## Koppla Spotify

Varje familj behöver ett eget app-id från Spotify. Den som skapar det behöver Spotify Premium.

1. Öppna [Spotifys sida för utvecklare](https://developer.spotify.com/dashboard) och välj **Create app**.
2. Ange `Knuten` som namn, en valfri beskrivning och `knuten://spotify` som **Redirect URI**.
3. Kopiera **Client ID**, öppna Inställningar i Knuten och välj **Koppla ett Spotify-konto**. **Client secret** behövs inte.
4. Ska någon annans konto användas lägger du till det under **User Management**. Det går att lägga till högst fem.

Samma guide finns i appen. Kopplingen fungerar bara på iPad och iPhone. Inloggningen måste göras om var sjätte månad. Spotify tillåter inte att barn kommer åt Spotify-delen. När det första kontot är kopplat frågar Knuten därför om barn använder enheten, och då kan ni välja en kod som låser spelaren.

## Testkalendrar

I `docs/test-calendars/` finns tre kalendrar med påhittade händelser för utveckling. Lägg till dem i Knuten med de här adresserna:

```text
https://raw.githubusercontent.com/Visegue/knuten/main/docs/test-calendars/person-1.ics
https://raw.githubusercontent.com/Visegue/knuten/main/docs/test-calendars/person-2.ics
https://raw.githubusercontent.com/Visegue/knuten/main/docs/test-calendars/person-3.ics
```

Den första har engångshändelser till och med den 4 juli 2027. De andra två har händelser som upprepas varje eller varannan vecka utan slutdatum. Simskolan är samma händelse i båda och visas som en gemensam händelse. Använd aldrig en riktig kalender som underlag, eftersom filerna är publika.

## Kommandon

| Kommando           | Gör                                                |
| ------------------ | -------------------------------------------------- |
| `pnpm start`       | Startar utvecklingsservern                         |
| `pnpm web`         | Startar webbversionen                              |
| `pnpm test`        | Kör testerna                                       |
| `pnpm format`      | Formaterar koden                                   |
| `pnpm check`       | Kör format, lint, typkontroll, tester och webbygge |
| `pnpm screenshots` | Tar skärmbilder i surfplatte- och telefonformat    |

Skärmbilderna använder påhittade data och hamnar i `screenshots/`. Skriv till exempel `pnpm screenshots spotify` för att bara ta dem som har det i namnet. Första gången behöver du hämta webbläsaren med `pnpm exec playwright install --with-deps chromium-headless-shell`, som på Linux frågar efter ditt lösenord.

## Data och hemligheter

Knuten har ingen egen server. Externa kalendrar äger sin data och varje enhet hämtar den själv.

Repot är publikt. Lägg aldrig in riktiga namn, privata kalenderadresser eller nycklar, inte heller i variabler som börjar med `EXPO_PUBLIC_`, eftersom de byggs in i appen. Hemligheter ska anges i appen.

Familjens inställningar och kalenderadresser sparas i enhetens nyckelring och följer inte med i säkerhetskopior. För offlineläget sparas titel, tid och plats för de närmaste fyra veckorna i appens egen mapp. Filerna krypteras inte av Knuten och kan ingå i enhetens säkerhetskopia. Knuten sparar aldrig historik, beskrivningar eller deltagare. Google förbjuder dessutom iOS att mellanlagra det hämtade svaret, men andra kalendertjänster kan tillåta det. Händelsernas id sparas i omvandlad form. Allt om en kalender raderas från Knuten när du tar bort den.

Spotifys app-id och inloggning sparas också i nyckelringen. Där sparas också den förvalda uppspelningsenheten, tills kontot den valdes för kopplas bort. När du kopplar bort ett konto raderas allt om det från enheten, medan familjens app-id finns kvar tills du tar bort det. Koden för spelaren sparas också där och försvinner med det sista kontot. Har ni glömt den kan ni koppla bort alla konton och börja om. Knuten sparar aldrig låtdata eller omslag, men det är inte bekräftat att iOS låter bli att mellanlagra Spotifys svar om vad som spelas.

När något oväntat går fel sparar Knuten tekniska uppgifter i en fellogg på enheten: när och var i appen det hände, feltyp, felkoder, funktionsnamn, svarstid och storlek, HTTP-status samt versionerna av Knuten och iOS. Namn, händelser, kalenderadresser, inloggningar och låtar sparas aldrig, och från Spotify sparas bara HTTP-status. Loggen är högst 1 MB, ingår inte i säkerhetskopior och kan raderas av iOS vid platsbrist. Den lämnar bara enheten om du själv kopierar eller delar den under **Inställningar**, **Felsökning**. Där kan du också rensa den.

## Licens

MIT. Spotifys logotyper i `assets/` tillhör Spotify och omfattas inte av licensen.
