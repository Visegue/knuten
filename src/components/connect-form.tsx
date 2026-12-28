import { useRouter } from "expo-router";
import { useState } from "react";

import { SpotifyError } from "@/spotify/spotify-login";
import { useSpotify, type Connected } from "@/spotify/spotify-provider";
import { Checkbox, FormError, SubmitButton, TextField } from "./form";
import { describeLoginProblem } from "./login-problem";
import { Paragraph, Section } from "./prose";
import { TextButton } from "./text-button";

export const describeOutcome = ({ name, isNew }: Omit<Connected, "id">) =>
  isNew
    ? `${name} är kopplat.`
    : `${name} var redan kopplat och har loggat in igen.`;

/** Lets the one who owns an account approve the terms and log in. */
export function ConnectForm({
  title,
  hint,
  onConnected,
}: {
  title: string;
  hint?: string;
  onConnected: (account: Connected) => void;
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
      setError(describeLoginProblem(caught));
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
      onConnected(await connect(hasAppId ? undefined : appId));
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
        {hint && <Paragraph>{hint}</Paragraph>}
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
