import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { ConnectForm, describeOutcome } from "@/components/connect-form";
import { FormError, RemoveButton } from "@/components/form";
import { Notice } from "@/components/notice";
import { openLink } from "@/components/open-link";
import { Paragraph, Section } from "@/components/prose";
import { ProtectionSection } from "@/components/protection-section";
import { Row } from "@/components/row";
import { SpotifyPage } from "@/components/spotify-page";
import { TextButton } from "@/components/text-button";
import { needsNewLogin, useLoginCheck } from "@/components/use-login-check";
import { useNow } from "@/components/use-now";
import { toDayKey } from "@/domain/day";
import { joinNames } from "@/domain/family";
import { formatDate } from "@/domain/format";
import { MOST_ACCOUNTS } from "@/spotify/accounts";
import { loginEndsAt, needsLoginSoon } from "@/spotify/spotify-login";
import { useSpotify, type ConnectedAccount } from "@/spotify/spotify-provider";

const ACCOUNT_PAGE = "https://www.spotify.com/account/apps/";

function AccountRow({
  account,
  isActive,
  onLeave,
}: {
  account: ConnectedAccount;
  isActive: boolean;
  onLeave: () => void;
}) {
  const now = useNow();
  const { problem } = useLoginCheck(account.id);
  const end = formatDate(toDayKey(loginEndsAt(account)));
  const status = needsNewLogin(problem)
    ? "Behöver logga in igen"
    : needsLoginSoon(account, now)
      ? `Behöver logga in igen senast ${end}`
      : `Inloggad till ${end}`;
  return (
    <Row
      isStacked
      onLeave={onLeave}
      title={account.name}
      detail={isActive ? `Aktivt · ${status}` : status}
      href={{
        pathname: "/settings/spotify/account/[id]",
        params: { id: account.id },
      }}
    />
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

function Accounts({ onLeave }: { onLeave: () => void }) {
  const router = useRouter();
  const { accounts, account: active } = useSpotify();
  const isFull = accounts.length >= MOST_ACCOUNTS;
  return (
    <Section title="Konton">
      <View>
        {accounts.map((account) => (
          <AccountRow
            // A new login starts over with a fresh check.
            key={`${account.id} ${account.loggedInAt}`}
            account={account}
            isActive={account.id === active?.id}
            onLeave={onLeave}
          />
        ))}
      </View>
      {isFull ? (
        <Paragraph>
          Sex konton är kopplade, och fler tillåter inte Spotify.
        </Paragraph>
      ) : (
        <TextButton
          label="Lägg till konto"
          onPress={() => {
            onLeave();
            router.push("/settings/spotify/add");
          }}
        />
      )}
    </Section>
  );
}

function SpotifySettings() {
  const router = useRouter();
  const { accounts, hasAppId, protection } = useSpotify();
  /** The account that was connected on the page before this one, if any. */
  const { connected, isNew } = useLocalSearchParams<{
    connected?: string;
    isNew?: string;
  }>();
  const [first, setFirst] = useState<string | null>(null);
  const isFirst = accounts.length === 0;
  const latest = accounts.find(({ id }) => id === (connected ?? first));

  /** So that it is not told again when somebody comes back. */
  const forgetLatest = () => {
    setFirst(null);
    if (connected) router.setParams({ connected: undefined, isNew: undefined });
  };

  if (isFirst) {
    return (
      <>
        <Notice text="Spotify tillåter inte att barn kommer åt Spotify-delen. När ett konto är kopplat frågar Knuten om barn använder enheten, och då kan ni välja en kod." />
        <ConnectForm
          title="Koppla kontot"
          onConnected={({ id }) => setFirst(id)}
        />
        {hasAppId && <SavedAppId />}
      </>
    );
  }
  return (
    <>
      {latest && (
        <Notice
          text={describeOutcome({
            name: latest.name,
            isNew: connected === undefined || isNew === "true",
          })}
        />
      )}
      {protection === "unanswered" && <ProtectionSection />}
      <Accounts onLeave={forgetLatest} />
      {protection !== "unanswered" && <ProtectionSection />}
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
      {hasAppId && <SavedAppId />}
    </>
  );
}

export default function SpotifySettingsScreen() {
  return (
    <SpotifyPage
      title="Spotify"
      back={{ label: "Inställningar", href: "/settings" }}
    >
      <SpotifySettings />
    </SpotifyPage>
  );
}
