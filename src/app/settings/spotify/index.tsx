import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Linking } from "react-native";

import {
  Checkbox,
  FormError,
  RemoveButton,
  SubmitButton,
  TextField,
} from "@/components/form";
import { Notice } from "@/components/notice";
import { Paragraph, Section } from "@/components/prose";
import { SettingsPage } from "@/components/settings-page";
import { TextButton } from "@/components/text-button";
import { toDayKey } from "@/domain/day";
import { formatDate } from "@/domain/format";
import {
  SpotifyError,
  loginEndsAt,
  type SpotifyAccount,
  type SpotifyProblem,
} from "@/spotify/spotify-login";
import { useSpotify } from "@/spotify/spotify-provider";

const problemTexts: Record<SpotifyProblem, string> = {
  "not-an-app-id":
    "Det här är inget app-id. Kopiera hela Client ID från appens sida hos Spotify. Det har 32 tecken.",
  "wrong-app-id":
    "Spotify känner inte igen app-id:t. Kopiera Client ID på nytt från appens sida hos Spotify.",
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
  "app-only": "Det går bara att koppla Spotify i appen, inte i webbversionen.",
  failed: "Inloggningen misslyckades. Försök igen.",
};

const ACCOUNT_PAGE = "https://www.spotify.com/account/apps/";

/** Anything but a SpotifyError comes from saving on the device. */
const describe = (caught: unknown) =>
  caught instanceof SpotifyError
    ? problemTexts[caught.problem]
    : "Uppgifterna kunde inte läsas eller sparas på enheten. Försök igen.";

function ConnectForm() {
  const router = useRouter();
  const { hasAppId, connect, removeAppId } = useSpotify();
  const [appId, setAppId] = useState("");
  const [hasAccepted, setHasAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const run = async (action: () => Promise<void>) => {
    setError(null);
    setIsBusy(true);
    try {
      await action();
    } catch (caught) {
      setError(describe(caught));
    }
    setIsBusy(false);
  };

  const submit = () => {
    if (!hasAccepted) {
      setError("Läs och godkänn villkoren och integritetspolicyn först.");
      return;
    }
    void run(() => connect(hasAppId ? undefined : appId));
  };

  return (
    <>
      {hasAppId ? (
        <Section title="App-id">
          <Paragraph>Familjens app-id är sparat och visas inte.</Paragraph>
          <RemoveButton
            label="Ta bort app-id"
            confirmation="Vill du ta bort app-id:t? Det behövs igen för att koppla ett konto."
            onConfirm={() => void run(removeAppId)}
          />
        </Section>
      ) : (
        <Section title="App-id">
          <Paragraph>
            Familjen behöver ett eget app-id från Spotify. Guiden visar hur du
            skapar det.
          </Paragraph>
          <TextButton
            label="Öppna guiden"
            onPress={() => router.push("/settings/spotify/guide")}
          />
          <TextField
            label="Klistra in app-id"
            hint="Kallas Client ID hos Spotify. Det sparas bara på den här enheten."
            value={appId}
            onChangeText={setAppId}
            autoCapitalize="none"
            autoComplete="off"
            autoCorrect={false}
          />
        </Section>
      )}
      <Section title="Koppla kontot">
        <TextButton
          label="Läs villkor och integritetspolicy"
          onPress={() => router.push("/settings/spotify/terms")}
        />
        <Checkbox
          label="Jag godkänner villkoren och integritetspolicyn"
          isChecked={hasAccepted}
          onPress={() => setHasAccepted(!hasAccepted)}
        />
        <FormError text={error} />
        <SubmitButton
          label="Logga in hos Spotify"
          isBusy={isBusy}
          onPress={submit}
        />
      </Section>
    </>
  );
}

function ConnectedAccount({ account }: { account: SpotifyAccount }) {
  const { checkLogin, disconnect } = useSpotify();
  const [problem, setProblem] = useState<unknown>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const isExpired =
    problem instanceof SpotifyError && problem.problem === "expired";

  useEffect(() => {
    let isOpen = true;
    const check = async () => {
      try {
        await checkLogin();
      } catch (caught) {
        if (isOpen) setProblem(caught);
      }
    };
    void check();
    return () => {
      isOpen = false;
    };
  }, [checkLogin]);

  const remove = async () => {
    setRemoveError(null);
    try {
      await disconnect();
    } catch {
      setRemoveError("Kontot kunde inte kopplas bort. Försök igen.");
    }
  };

  return (
    <>
      <Section title={account.name}>
        {problem === null ? (
          <Paragraph>
            Kontot är kopplat. Spotify kräver en ny inloggning senast{" "}
            {formatDate(toDayKey(loginEndsAt(account)))}.
          </Paragraph>
        ) : (
          <FormError text={describe(problem)} />
        )}
      </Section>
      {isExpired && <ConnectForm />}
      <Section title="Koppla bort">
        <Paragraph>
          Alla uppgifter om kontot raderas från enheten. Du kan också ta bort
          Knutens åtkomst på ditt konto hos Spotify.
        </Paragraph>
        <TextButton
          label="Öppna mitt konto hos Spotify"
          onPress={() =>
            void Linking.openURL(ACCOUNT_PAGE).catch(() => undefined)
          }
        />
        <FormError text={removeError} />
        <RemoveButton
          label="Koppla bort kontot"
          confirmation={`Vill du koppla bort ${account.name}?`}
          onConfirm={() => void remove()}
        />
      </Section>
    </>
  );
}

export default function SpotifySettingsScreen() {
  const { account } = useSpotify();
  return (
    <SettingsPage
      title="Spotify"
      back={{ label: "Inställningar", href: "/settings" }}
    >
      <Notice text="Spotify-delen är tills vidare bara för enheter som vuxna använder. Spotify tillåter inte att barn kommer åt den." />
      {account ? (
        // A new login starts over with a fresh check.
        <ConnectedAccount key={account.loggedInAt} account={account} />
      ) : (
        <ConnectForm />
      )}
    </SettingsPage>
  );
}
