import { useState } from "react";

import { formatTime } from "@/domain/format";
import { waitsUntil } from "@/spotify/access-code";
import { useSpotify } from "@/spotify/spotify-provider";
import { FormError, RemoveButton, SubmitButton, TextField } from "./form";
import { Paragraph } from "./prose";
import { useIsOpen } from "./use-is-open";
import { useNow } from "./use-now";

type FieldProps = {
  label: string;
  hint?: string;
  value: string;
  onChange: (code: string) => void;
  onSubmit: () => void;
  isHidden?: boolean;
};

/** Digits only, without offers to save the code somewhere else. */
export function CodeField({
  label,
  hint,
  value,
  onChange,
  onSubmit,
  isHidden = false,
}: FieldProps) {
  return (
    <TextField
      autoFocus
      label={label}
      hint={hint}
      value={value}
      onChangeText={onChange}
      onSubmitEditing={onSubmit}
      autoComplete="off"
      autoCorrect={false}
      inputMode="numeric"
      maxLength={8}
      secureTextEntry={isHidden}
      textContentType="none"
    />
  );
}

/** Asks for the family's code. It says nothing about the accounts or music. */
export function CodeForm({ onRight }: { onRight: () => void }) {
  const { tryCode, codeRetryAt, disconnectAll } = useSpotify();
  const now = useNow();
  const isOpen = useIsOpen();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const wait = waitsUntil(
    { code: null, retryAt: codeRetryAt ?? undefined },
    now.getTime(),
  );

  const submit = async () => {
    if (isBusy || wait || code === "") return;
    setIsBusy(true);
    setError(null);
    try {
      if (await tryCode(code)) {
        // Whoever comes next must not get in with this code.
        if (isOpen.current) onRight();
        return;
      }
      setError("Fel kod.");
    } catch {
      setError("Koden kunde inte kontrolleras. Försök igen.");
    }
    setCode("");
    setIsBusy(false);
  };

  const startOver = async () => {
    setError(null);
    try {
      await disconnectAll();
    } catch {
      setError("Kontona kunde inte kopplas bort. Försök igen.");
    }
  };

  return (
    <>
      <Paragraph>Spotify-delen är skyddad med familjens kod.</Paragraph>
      <CodeField
        isHidden
        label="Kod"
        value={code}
        onChange={setCode}
        onSubmit={() => void submit()}
      />
      <FormError
        text={
          wait
            ? `Fel kod för många gånger. Försök igen klockan ${formatTime(wait)}.`
            : error
        }
      />
      <SubmitButton
        label="Lås upp"
        isBusy={isBusy || wait !== null}
        onPress={() => void submit()}
      />
      <RemoveButton
        label="Har ni glömt koden?"
        confirmation="Då behöver ni börja om. Alla Spotify-konton kopplas bort från enheten och koden tas bort. Familjens app-id finns kvar, så sedan kan ni koppla kontona igen."
        onConfirm={() => void startOver()}
      />
    </>
  );
}
