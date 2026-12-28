import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";

import { CodeForm } from "@/components/code-form";
import {
  Checkbox,
  FormError,
  RemoveButton,
  SubmitButton,
  TextField,
} from "@/components/form";
import { Notice } from "@/components/notice";
import { openLink } from "@/components/open-link";
import { useNow } from "@/components/use-now";
import { Paragraph, Section } from "@/components/prose";
import { ProtectionSection } from "@/components/protection-section";
import { SettingsPage } from "@/components/settings-page";
import { TextButton } from "@/components/text-button";
import { useIdleTimer } from "@/components/use-idle-timer";
import { toDayKey } from "@/domain/day";
import { joinNames } from "@/domain/family";
import { formatDate } from "@/domain/format";
import { LOCK_TIME } from "@/spotify/access-code";
import { MOST_ACCOUNTS } from "@/spotify/accounts";
import {
  SpotifyError,
  loginEndsAt,
  needsLoginSoon,
  type SpotifyProblem,
} from "@/spotify/spotify-login";
import { useSpotify, type ConnectedAccount } from "@/spotify/spotify-provider";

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
  refused: "Spotify utförde inte kommandot. Försök igen.",
  "ios-only": "Det går bara att koppla Spotify i appen på iPad och iPhone.",
  failed: "Något gick fel i kontakten med Spotify. Försök igen.",
};

const ACCOUNT_PAGE = "https://www.spotify.com/account/apps/";

/** Anything but a SpotifyError comes from saving on the device. */
const describe = (caught: unknown) =>
  caught instanceof SpotifyError
    ? problemTexts[caught.problem]
    : "Uppgifterna kunde inte läsas eller sparas på enheten. Försök igen.";

function ConnectForm({
  title,
  onConnected,
}: {
  title: string;
  onConnected: (outcome: string) => void;
}) {
  const router = useRouter();
  const { hasAppId, connect } = useSpotify();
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
      // Somebody else may be the next to try.
      const isTypo =
        caught instanceof SpotifyError && caught.problem === "not-an-app-id";
      if (!isTypo) setHasAccepted(false);
    }
    setIsBusy(false);
  };

  const submit = () => {
    if (!hasAccepted) {
      setError("Läs och godkänn villkoren och integritetspolicyn först.");
      return;
    }
    void run(async () => {
      const { name, isNew } = await connect(hasAppId ? undefined : appId);
      onConnected(
        isNew
          ? `${name} är kopplat.`
          : `${name} var redan kopplat och har loggat in igen.`,
      );
    });
  };

  return (
    <>
      {!hasAppId && (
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
      <Section title={title}>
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

/** The app ID is shared, so removing it concerns every account. */
function SavedAppId() {
  const { accounts, removeAppId } = useSpotify();
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setError(null);
    try {
      await removeAppId();
    } catch {
      setError("App-id:t kunde inte tas bort. Försök igen.");
    }
  };

  return (
    <Section title="App-id">
      <Paragraph>Familjens app-id är sparat och visas inte.</Paragraph>
      <FormError text={error} />
      <RemoveButton
        label="Ta bort app-id"
        confirmation={
          accounts.length > 0
            ? `Vill du ta bort app-id:t? Då kopplas ${joinNames(accounts.map(({ name }) => name))} också bort.`
            : "Vill du ta bort app-id:t? Det behövs igen för att koppla ett konto."
        }
        onConfirm={() => void remove()}
      />
    </Section>
  );
}

function AccountDetails({
  account,
  isLoggingIn,
  logInAgain,
  onRemove,
}: {
  account: ConnectedAccount;
  isLoggingIn: boolean;
  logInAgain: () => void;
  onRemove: () => void;
}) {
  const { id, name } = account;
  const { checkLogin, disconnect } = useSpotify();
  const now = useNow();
  const [problem, setProblem] = useState<unknown>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const needsNewLogin =
    problem instanceof SpotifyError &&
    ["expired", "wrong-app-id"].includes(problem.problem);

  const isOpen = useRef(true);
  const check = useCallback(async () => {
    try {
      await checkLogin(id);
    } catch (caught) {
      if (isOpen.current) setProblem(caught);
    }
  }, [checkLogin, id]);

  useEffect(() => {
    isOpen.current = true;
    void check();
    return () => {
      isOpen.current = false;
    };
  }, [check]);

  const checkAgain = () => {
    setProblem(null);
    void check();
  };

  const remove = async () => {
    setRemoveError(null);
    onRemove();
    try {
      await disconnect(id);
    } catch {
      setRemoveError("Kontot kunde inte kopplas bort. Försök igen.");
    }
  };

  return (
    <Section title={name}>
      {!needsNewLogin && (
        <Paragraph>
          Kontot är kopplat. Spotify kräver en ny inloggning senast{" "}
          {formatDate(toDayKey(loginEndsAt(account)))}.
        </Paragraph>
      )}
      {problem !== null && <FormError text={describe(problem)} />}
      {problem !== null && !needsNewLogin && (
        <TextButton label="Försök igen" onPress={checkAgain} />
      )}
      {!isLoggingIn && (needsNewLogin || needsLoginSoon(account, now)) && (
        <TextButton label="Logga in igen" onPress={logInAgain} />
      )}
      <FormError text={removeError} />
      <RemoveButton
        label={`Koppla bort ${name}`}
        confirmation={`Vill du koppla bort ${name}? Alla uppgifter om kontot raderas från enheten.`}
        onConfirm={() => void remove()}
      />
    </Section>
  );
}

function SpotifySettings({ onChooseCode }: { onChooseCode: () => void }) {
  const { accounts, hasAppId, protection } = useSpotify();
  /** Whose login is renewed, by ID, or "add" for another account. */
  const [form, setForm] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<string | null>(null);
  const isFirst = accounts.length === 0;
  const isFull = accounts.length >= MOST_ACCOUNTS;

  const openForm = (next: string) => {
    setOutcome(null);
    setForm(next);
  };
  const connected = (text: string) => {
    setForm(null);
    setOutcome(text);
  };

  const question = <ProtectionSection onChoose={onChooseCode} />;

  return (
    <>
      {isFirst && (
        <Notice text="Spotify tillåter inte att barn kommer åt Spotify-delen. När ett konto är kopplat frågar Knuten om barn använder enheten, och då kan ni välja en kod." />
      )}
      {outcome && !isFirst && <Notice text={outcome} />}
      {!isFirst && protection === "unanswered" && question}
      {accounts.map((account) => (
        <Fragment key={account.id}>
          <AccountDetails
            // A new login starts over with a fresh check.
            key={account.loggedInAt}
            account={account}
            isLoggingIn={form === account.id}
            logInAgain={() => openForm(account.id)}
            onRemove={() => setOutcome(null)}
          />
          {form === account.id && (
            <ConnectForm
              title={`Logga in igen med ${account.name}`}
              onConnected={connected}
            />
          )}
        </Fragment>
      ))}
      {!isFirst && (
        <Section title="Fler konton">
          <Paragraph>
            {isFull
              ? "Sex konton är kopplade, och fler tillåter inte Spotify."
              : "Högst sex konton ryms: den som skapade app-id:t och fem till. Lägg först till det nya kontot hos Spotify, under User Management på appens sida, som steg 4 i guiden visar."}
          </Paragraph>
          {!isFull && form !== "add" && (
            <TextButton
              label="Koppla ett konto till"
              onPress={() => openForm("add")}
            />
          )}
        </Section>
      )}
      {(isFirst || form === "add") && (
        <ConnectForm title="Koppla kontot" onConnected={connected} />
      )}
      {!isFirst && (
        <Section title="Knutens åtkomst">
          <Paragraph>
            När ett konto är bortkopplat kan du också ta bort Knutens åtkomst på
            kontot hos Spotify.
          </Paragraph>
          <TextButton
            label="Öppna mitt konto hos Spotify"
            onPress={() => openLink(ACCOUNT_PAGE)}
          />
        </Section>
      )}
      {!isFirst && protection !== "unanswered" && question}
      {hasAppId && <SavedAppId />}
    </>
  );
}

/** Asks for the code each time, also when the player is unlocked. */
export default function SpotifySettingsScreen() {
  const { protection } = useSpotify();
  const [isOpen, setIsOpen] = useState(false);
  const isProtected = protection === "code";
  const close = useCallback(() => setIsOpen(false), []);
  const open = useCallback(() => setIsOpen(true), []);
  const touched = useIdleTimer(isProtected && isOpen, LOCK_TIME, close);

  return (
    <View
      onStartShouldSetResponderCapture={() => {
        touched();
        return false;
      }}
      style={styles.page}
      testID="spotify-settings"
    >
      <SettingsPage
        title="Spotify"
        back={{ label: "Inställningar", href: "/settings" }}
      >
        {isProtected && !isOpen ? (
          <CodeForm onRight={open} />
        ) : (
          <SpotifySettings onChooseCode={open} />
        )}
      </SettingsPage>
    </View>
  );
}

const styles = StyleSheet.create({ page: { flex: 1 } });
