import { ErrorLogView } from "@/components/error-log-view";
import { Paragraph } from "@/components/prose";
import { SettingsPage } from "@/components/settings-page";

export default function TroubleshootingScreen() {
  return (
    <SettingsPage
      title="Felsökning"
      back={{ label: "Inställningar", href: "/settings" }}
    >
      <Paragraph>
        Här sparas tekniska uppgifter när något oväntat går fel. Namn,
        händelser, kalenderadresser, inloggningar och låtar sparas aldrig.
        Uppgifterna lämnar bara enheten om du själv kopierar eller delar dem.
      </Paragraph>
      <ErrorLogView />
    </SettingsPage>
  );
}
