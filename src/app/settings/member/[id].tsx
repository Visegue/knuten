import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";

import {
  Choice,
  ChoiceList,
  Field,
  FormError,
  RemoveButton,
  SubmitButton,
  TextField,
} from "@/components/form";
import { SettingsPage } from "@/components/settings-page";
import {
  calendarsOnlyFor,
  createId,
  memberColors,
  withMember,
  withoutMember,
  type Settings,
} from "@/settings/settings";
import { useSettings } from "@/settings/settings-provider";

export default function MemberSettingsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { settings, save } = useSettings();
  const member = settings.members.find((candidate) => candidate.id === id);

  const [name, setName] = useState(member?.name ?? "");
  const [color, setColor] = useState<string>(() => {
    const used = settings.members.map((other) => other.color);
    const free = memberColors.find(({ value }) => !used.includes(value));
    return member?.color ?? free?.value ?? memberColors[0].value;
  });
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const saveAndClose = async (next: Settings) => {
    setIsBusy(true);
    try {
      await save(next);
      router.dismissTo("/settings");
    } catch {
      setError("Ändringen kunde inte sparas på enheten. Försök igen.");
      setIsBusy(false);
    }
  };

  const submit = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Skriv ett namn.");
      return;
    }
    void saveAndClose(
      withMember(settings, {
        id: member?.id ?? createId(),
        name: trimmed,
        color,
      }),
    );
  };

  const ownCalendars = member ? calendarsOnlyFor(settings, member.id) : [];

  return (
    <SettingsPage
      title={member ? member.name : "Ny person"}
      back={{ label: "Inställningar", href: "/settings" }}
    >
      <TextField
        label="Namn"
        value={name}
        onChangeText={setName}
        autoCorrect={false}
        autoComplete="off"
        maxLength={30}
      />
      <Field label="Färg">
        <ChoiceList>
          {memberColors.map((option) => (
            <Choice
              key={option.value}
              role="radio"
              label={option.name}
              color={option.value}
              isSelected={option.value === color}
              onPress={() => setColor(option.value)}
            />
          ))}
        </ChoiceList>
      </Field>
      <FormError text={error} />
      <SubmitButton
        label={isBusy ? "Sparar…" : "Spara"}
        isBusy={isBusy}
        onPress={submit}
      />
      {member && (
        <RemoveButton
          label="Ta bort person"
          confirmation={
            ownCalendars.length > 0
              ? `Ta bort ${member.name}? Kalendrar som bara hör till ${member.name} tas också bort från Knuten: ${ownCalendars.map((calendar) => calendar.name).join(", ")}. Inget ändras i Google.`
              : `Ta bort ${member.name} från Knuten?`
          }
          onConfirm={() =>
            void saveAndClose(withoutMember(settings, member.id))
          }
        />
      )}
    </SettingsPage>
  );
}
