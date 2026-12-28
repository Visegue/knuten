import { useState } from "react";

import { isAccessCode } from "@/spotify/access-code";
import { useSpotify } from "@/spotify/spotify-provider";
import { CodeField } from "./code-form";
import { FormError, RemoveButton, SubmitButton } from "./form";
import { Paragraph, Section } from "./prose";
import { TextButton } from "./text-button";

/** Asks whether children use the device, and lets the answer be changed. */
export function ProtectionSection({ onChoose }: { onChoose: () => void }) {
  const { protection, chooseCode } = useSpotify();
  const [isChoosing, setIsChoosing] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  const choose = async (next: string | null) => {
    setError(null);
    // The page must stay open for the one who chose the code.
    onChoose();
    try {
      await chooseCode(next);
      setIsChoosing(false);
      setCode("");
    } catch {
      setError("Valet kunde inte sparas. Försök igen.");
    }
  };
  const submit = () => {
    if (isAccessCode(code)) void choose(code);
    else setError("Koden ska ha 4–8 siffror.");
  };

  return (
    <Section
      title={
        protection === "unanswered"
          ? "Använder barn den här enheten?"
          : "Kod för spelaren"
      }
    >
      {protection === "code" ? (
        <Paragraph>
          Spelaren är skyddad med en kod. Den låses när ingen har rört den på
          tio minuter och när appen startas om. Koden behövs också för att ändra
          Spotify i inställningarna.
        </Paragraph>
      ) : (
        <>
          {protection === "adults" && (
            <Paragraph>
              Ni har svarat att bara vuxna använder enheten.
            </Paragraph>
          )}
          <Paragraph>
            Spotifys utvecklarvillkor kräver att barn inte kommer åt
            Spotify-delen. Om barn använder enheten kan ni låsa spelaren med en
            kod. Kalendern är alltid öppen.
          </Paragraph>
          <Paragraph>
            Ni avgör själva. Knuten kan inte kontrollera svaret, och Spotify har
            inte godkänt lösningen.
          </Paragraph>
        </>
      )}
      {isChoosing && (
        <CodeField
          label="Ny kod"
          hint="4–8 siffror. Alla vuxna i familjen använder samma kod."
          value={code}
          onChange={setCode}
          onSubmit={submit}
        />
      )}
      <FormError text={error} />
      {isChoosing ? (
        <>
          <SubmitButton label="Spara koden" isBusy={false} onPress={submit} />
          <TextButton
            label="Avbryt"
            onPress={() => {
              setIsChoosing(false);
              setCode("");
              setError(null);
            }}
          />
        </>
      ) : (
        <TextButton
          label={protection === "code" ? "Byt kod" : "Välj en kod"}
          onPress={() => setIsChoosing(true)}
        />
      )}
      {protection === "unanswered" && !isChoosing && (
        <TextButton
          label="Bara vuxna använder enheten"
          onPress={() => void choose(null)}
        />
      )}
      {protection === "code" && !isChoosing && (
        <RemoveButton
          label="Stäng av koden"
          confirmation="Vill du stänga av koden? Då kan alla som använder enheten se och styra musiken. Spotify kräver att barn inte kommer åt den."
          onConfirm={() => void choose(null)}
        />
      )}
    </Section>
  );
}
