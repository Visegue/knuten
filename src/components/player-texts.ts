import { formatMoment } from "@/domain/format";
import type { Refusal } from "@/spotify/follow-playback";
import type { PlaybackDevice } from "@/spotify/devices";
import { isLikedSongs } from "@/spotify/liked-songs";
import type { PlaylistCommand } from "@/spotify/playback";
import type { SpotifyProblem } from "@/spotify/spotify-login";
import type { IconName } from "./text-button";

/** What kind of device was missing, if one was. */
export function goneKind(
  { problem, command }: Refusal,
  preferred: Pick<PlaybackDevice, "kind"> | null,
): string | null {
  if (problem !== "device-gone") return null;
  const device = command && "device" in command ? command.device : undefined;
  return (device ?? preferred)?.kind ?? null;
}

export const isHandheld = (kind: string | null) =>
  kind === "smartphone" || kind === "tablet";
/** Whether somebody can open Spotify on it. A speaker only has to be on. */
const runsSpotify = (kind: string | null) =>
  isHandheld(kind) || kind === "computer";

/** What a command to start a playlist starts. */
export const startedName = ({ name, track }: PlaylistCommand) =>
  track?.title ?? name;

function adviseAfter({ uri, track }: PlaylistCommand): string {
  if (track) return "Prova en annan låt eller enhet.";
  return isLikedSongs(uri)
    ? "Prova en spellista eller en annan enhet."
    : "Prova en annan spellista eller enhet.";
}

/** Why a command did nothing, or why the music cannot be controlled. */
export function describeRefusal(
  refusal: Refusal,
  current: string | null,
  preferred: Pick<PlaybackDevice, "kind"> | null,
): string {
  const { problem, command } = refusal;
  const device =
    command && "device" in command ? command.device?.name : undefined;
  switch (problem) {
    case "no-premium":
      return "Kontot behöver Spotify Premium för att styra musiken här.";
    case "no-device":
      return "Ingen uppspelningsenhet är aktiv. Välj en enhet eller starta musiken i Spotify.";
    case "device-gone": {
      const kind = goneKind(refusal, preferred);
      const advice = runsSpotify(kind)
        ? "Öppna Spotify på den"
        : "Kontrollera att den är på";
      return `${device ?? "Den förvalda enheten"} är inte tillgänglig just nu. ${advice}, eller välj en annan enhet.`;
    }
    case "not-controllable":
      return `${device ?? current ?? "Uppspelningsenheten"} går inte att styra från Knuten.`;
    case "playlist-gone":
      return command?.type === "playlist"
        ? `${command.name} finns inte kvar bland kontots spellistor.`
        : "Spellistan finns inte kvar.";
    case "unreachable":
      return "Spotify gick inte att nå. Kontrollera internetanslutningen.";
    case "busy":
      return "Spotify tar inte emot fler anrop just nu. Vänta en stund.";
    case "server-error":
      return "Spotify har problem just nu. Försök igen.";
    default:
      return command?.type === "playlist"
        ? `${startedName(command)} gick inte att starta. ${adviseAfter(command)}`
        : "Spotify utförde inte kommandot. Försök igen.";
  }
}

export function describeProblem(
  problem: SpotifyProblem,
  retryAt: Date | null | undefined,
  now: Date,
  /** What to say about something that cannot be explained. */
  fallback: string,
): string {
  switch (problem) {
    case "expired":
      return "Inloggningen har gått ut.";
    case "wrong-app-id":
      return "Spotify känner inte igen app-id:t.";
    case "not-listed":
      return "Spotify nekade kontot. Kontrollera att det finns i appens användarlista.";
    case "unreachable":
      return "Spotify gick inte att nå. Kontrollera internetanslutningen.";
    case "busy":
      return retryAt
        ? `Spotify tar inte emot fler anrop just nu. Försöker igen ${formatMoment(retryAt, now)}.`
        : "Spotify tar inte emot fler anrop just nu.";
    case "server-error":
      return "Spotify har problem just nu.";
    case "unreadable":
      return "Spotify låter inte Knuten visa låtarna i den här listan.";
    case "not-permitted":
      return "Knuten behöver din tillåtelse för att visa gillade låtar. Logga in igen och godkänn det hos Spotify.";
    default:
      return fallback;
  }
}

/** Spotify's documentation only gives examples of these. */
const kinds = new Map<string, { name: string; icon: IconName }>([
  ["computer", { name: "Dator", icon: "laptop-outline" }],
  ["smartphone", { name: "Telefon", icon: "phone-portrait-outline" }],
  ["tablet", { name: "Surfplatta", icon: "tablet-portrait-outline" }],
  ["speaker", { name: "Högtalare", icon: "volume-high-outline" }],
  ["avr", { name: "Förstärkare", icon: "volume-high-outline" }],
  ["tv", { name: "Tv", icon: "tv-outline" }],
  ["stb", { name: "Digitalbox", icon: "tv-outline" }],
  ["castvideo", { name: "Chromecast", icon: "tv-outline" }],
  ["castaudio", { name: "Chromecast", icon: "volume-high-outline" }],
  ["gameconsole", { name: "Spelkonsol", icon: "game-controller-outline" }],
  ["automobile", { name: "Bil", icon: "car-outline" }],
]);

export const describeKind = ({ kind }: Pick<PlaybackDevice, "kind">) =>
  kinds.get(kind) ?? {
    name: "Annan enhet",
    icon: "musical-notes-outline" as const,
  };
