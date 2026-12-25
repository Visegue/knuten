# Knuten

En hempanel för familjen. Knuten visar hela familjens dag på en väggfast iPad och ger varje person en egen vy, även i telefonen.

Projektet är i ett tidigt skede och använder påhittad exempeldata. Google Kalender är nästa steg. Matsedel, Spotify och hemstyrning är planerade och följs upp i [issues](https://github.com/Visegue/knuten/issues).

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

## Kommandon

| Kommando      | Gör                                                |
| ------------- | -------------------------------------------------- |
| `pnpm start`  | Startar utvecklingsservern                         |
| `pnpm web`    | Startar webbversionen                              |
| `pnpm test`   | Kör testerna                                       |
| `pnpm format` | Formaterar koden                                   |
| `pnpm check`  | Kör format, lint, typkontroll, tester och webbygge |

## Data och hemligheter

Knuten har ingen egen server. Externa kalendrar äger sin data och varje enhet hämtar den själv.

Repot är publikt. Lägg aldrig in riktiga namn, kalenderadresser eller nycklar, inte heller i variabler som börjar med `EXPO_PUBLIC_`, eftersom de byggs in i appen. Hemligheter ska anges i appen och sparas i enhetens nyckelring med `expo-secure-store`.

## Licens

MIT
