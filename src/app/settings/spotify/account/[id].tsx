import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";

import { ConnectForm, describeOutcome } from "@/components/connect-form";
import { FormError, RemoveButton } from "@/components/form";
import { describeLoginProblem } from "@/components/login-problem";
import { Notice } from "@/components/notice";
import { Paragraph, Section } from "@/components/prose";
import { SpotifyPage } from "@/components/spotify-page";
import { TextButton } from "@/components/text-button";
import { needsNewLogin, useLoginCheck } from "@/components/use-login-check";
import { toDayKey } from "@/domain/day";
import { formatDate } from "@/domain/format";
import { loginEndsAt } from "@/spotify/spotify-login";
import {
  useSpotify,
  type Connected,
  type ConnectedAccount,
} from "@/spotify/spotify-provider";

function Login({ account }: { account: ConnectedAccount }) {
  const { problem, checkAgain } = useLoginCheck(account.id);
  const isOver = needsNewLogin(problem);
  return (
    <>
      {!isOver && (
        <Paragraph>
          Kontot är kopplat. Spotify kräver en ny inloggning senast{" "}
          {formatDate(toDayKey(loginEndsAt(account)))}.
        </Paragraph>
      )}
      {problem !== null && <FormError text={describeLoginProblem(problem)} />}
      {problem !== null && !isOver && (
        <TextButton label="Försök igen" onPress={checkAgain} />
      )}
    </>
  );
}

function AccountDetails({ account }: { account: ConnectedAccount }) {
  const router = useRouter();
  const { account: active, setActiveAccount, disconnect } = useSpotify();
  const { id, name } = account;
  const isActive = active?.id === id;
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [outcome, setOutcome] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isOpen = useRef(true);
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);

  const connected = (other: Connected) => {
    if (!isOpen.current) return;
    if (other.id === id) {
      setIsLoggingIn(false);
      setOutcome(describeOutcome(other));
      return;
    }
    // Somebody logged in with another account than this one.
    router.dismissTo({
      pathname: "/settings/spotify",
      params: { connected: other.id, isNew: String(other.isNew) },
    });
  };
  const activate = async () => {
    setError(null);
    try {
      await setActiveAccount(id);
    } catch {
      setError("Valet kunde inte sparas. Försök igen.");
    }
  };
  const remove = async () => {
    setError(null);
    setOutcome(null);
    try {
      await disconnect(id);
      if (isOpen.current) router.dismissTo("/settings/spotify");
    } catch {
      setError("Kontot kunde inte kopplas bort. Försök igen.");
    }
  };

  return (
    <>
      {outcome && <Notice text={outcome} />}
      <Section title="Inloggning">
        <Login
          // A new login starts over with a fresh check.
          key={account.loggedInAt}
          account={account}
        />
        {!isLoggingIn && (
          <TextButton
            label="Logga in igen"
            onPress={() => {
              setOutcome(null);
              setIsLoggingIn(true);
            }}
          />
        )}
      </Section>
      {isLoggingIn && (
        <ConnectForm
          title={`Logga in igen med ${name}`}
          onConnected={connected}
        />
      )}
      <Section title="Spelaren">
        <Paragraph>
          {isActive
            ? "Kontot är aktivt. Det är det som spelaren visar och styr."
            : "Spelaren visar och styr ett annat konto."}
        </Paragraph>
        {!isActive && (
          <TextButton
            label="Gör kontot aktivt"
            onPress={() => void activate()}
          />
        )}
      </Section>
      <FormError text={error} />
      <RemoveButton
        label={`Koppla bort ${name}`}
        confirmation={`Vill du koppla bort ${name}? Alla uppgifter om kontot raderas från enheten.`}
        onConfirm={() => void remove()}
      />
    </>
  );
}

export default function AccountScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { accounts } = useSpotify();
  const account = accounts.find((other) => other.id === id);
  return (
    <SpotifyPage
      title={account?.name ?? "Spotify-konto"}
      back={{ label: "Spotify", href: "/settings/spotify" }}
    >
      {account ? (
        <AccountDetails account={account} />
      ) : (
        <Paragraph>Kontot är inte kopplat till Knuten.</Paragraph>
      )}
    </SpotifyPage>
  );
}
