import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";

import {
  CalendarLinkError,
  checkCalendarLink,
  type CalendarLinkProblem,
} from "@/calendar/calendar-link";
import { useCalendar } from "@/calendar/calendar-provider";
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
import { reportError } from "@/diagnostics/report-error";
import {
  createId,
  replaceCalendar,
  withCalendar,
  withoutCalendar,
  type CalendarSettings,
} from "@/settings/settings";
import { useSettings } from "@/settings/settings-provider";

const UNREACHABLE =
  "Kalendern gick inte att nå. Kontrollera internetanslutningen. Adresser som skickar vidare till en annan sida stöds inte.";

const problemTexts: Record<CalendarLinkProblem, string> = {
  "not-a-link":
    "Det här är ingen giltig länk. Kopiera hela adressen, som börjar med https://.",
  "not-secure":
    "Länken är inte krypterad. Använd en adress som börjar med https://.",
  unreachable: UNREACHABLE,
  "server-error": UNREACHABLE,
  denied:
    "Kalendern nekade åtkomst. Adressen kan ha återställts. Kopiera den på nytt.",
  "too-large": "Kalendern är för stor för att visas i Knuten.",
  "not-a-calendar":
    "Länken leder inte till en kalender. Kopiera den hemliga adressen i iCal-format.",
};

const LINK_HINT =
  "I Google Kalender på en dator: öppna kalenderns inställningar, gå till Integrera kalender och kopiera Hemlig adress i iCal-format. Den som har adressen kan läsa kalendern, så den sparas bara på den här enheten.";

export default function CalendarSettingsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { settings, save } = useSettings();
  const { today } = useCalendar();
  const calendar = settings.calendars.find((candidate) => candidate.id === id);

  const [name, setName] = useState(calendar?.name ?? "");
  const [link, setLink] = useState("");
  const [assignedTo, setAssignedTo] = useState<CalendarSettings["assignedTo"]>(
    calendar?.assignedTo ?? [],
  );
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const isOpen = useRef(true);
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);

  const toggleMember = (memberId: string) =>
    setAssignedTo((current) => {
      if (current === "everyone") return [memberId];
      return current.includes(memberId)
        ? current.filter((other) => other !== memberId)
        : [...current, memberId];
    });

  const submit = async () => {
    setError(null);
    if (assignedTo !== "everyone" && assignedTo.length === 0) {
      setError("Välj vem kalendern hör till.");
      return;
    }
    setIsBusy(true);
    try {
      const isNewLink = !calendar || link.trim() !== "";
      const checked = isNewLink ? await checkCalendarLink(link, today) : null;
      // Leaving the page cancels the change.
      if (!isOpen.current) return;
      await save((current) => {
        // A new link gets a new ID, so events from the old one are deleted.
        const next = {
          id: checked || !calendar ? createId() : calendar.id,
          name: name.trim() || checked?.name || "Kalender",
          link: checked?.link ?? calendar?.link ?? "",
          assignedTo,
        };
        return calendar
          ? replaceCalendar(current, calendar.id, next)
          : withCalendar(current, next);
      });
      router.dismissTo("/settings");
    } catch (caught) {
      reportError(caught, { area: "calendar", step: "check-calendar-link" });
      setError(
        caught instanceof CalendarLinkError
          ? problemTexts[caught.problem]
          : "Kalendern kunde inte sparas på enheten. Försök igen.",
      );
      setIsBusy(false);
    }
  };

  const remove = async () => {
    if (!calendar) return;
    isOpen.current = false;
    try {
      await save((current) => withoutCalendar(current, calendar.id));
      router.dismissTo("/settings");
    } catch {
      isOpen.current = true;
      setError("Kalendern kunde inte tas bort. Försök igen.");
    }
  };

  return (
    <SettingsPage
      title={calendar ? calendar.name : "Ny kalender"}
      back={{ label: "Inställningar", href: "/settings" }}
    >
      <TextField
        label={calendar ? "Byt hemlig adress" : "Hemlig adress"}
        hint={
          calendar
            ? "En adress är sparad och visas inte. Lämna fältet tomt för att behålla den."
            : LINK_HINT
        }
        value={link}
        onChangeText={setLink}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="off"
        autoCorrect={false}
        keyboardType="url"
        textContentType="none"
        placeholder="Klistra in adressen"
      />
      <Field label="Hör till">
        <ChoiceList>
          <Choice
            role="checkbox"
            label="Hela familjen"
            isSelected={assignedTo === "everyone"}
            onPress={() =>
              setAssignedTo((current) =>
                current === "everyone" ? [] : "everyone",
              )
            }
          />
          {settings.members.map((member) => (
            <Choice
              key={member.id}
              role="checkbox"
              label={member.name}
              color={member.color}
              isSelected={
                assignedTo !== "everyone" && assignedTo.includes(member.id)
              }
              onPress={() => toggleMember(member.id)}
            />
          ))}
        </ChoiceList>
      </Field>
      <TextField
        label="Namn på kalendern"
        hint="Kan lämnas tomt. Då används kalenderns eget namn."
        value={name}
        onChangeText={setName}
        autoComplete="off"
        maxLength={40}
      />
      <FormError text={error} />
      <SubmitButton
        label={isBusy ? "Kontrollerar…" : "Spara"}
        isBusy={isBusy}
        onPress={() => void submit()}
      />
      {calendar && (
        <RemoveButton
          label="Ta bort kalender"
          confirmation={`Ta bort ${calendar.name} från Knuten? Adressen och de sparade händelserna raderas från enheten. Inget ändras i Google.`}
          onConfirm={() => void remove()}
        />
      )}
    </SettingsPage>
  );
}
