import { act, fireEvent, screen } from "@testing-library/react-native";
import { Slot } from "expo-router";
import { renderRouter } from "expo-router/testing-library";

import { CalendarProvider } from "@/calendar/calendar-provider";
import { sampleFamily } from "@/calendar/sample-calendar-source";
import { SpotifyProvider } from "@/spotify/spotify-provider";
import FamilyScreen from "../app/index";
import AccountScreen from "../app/settings/spotify/account/[id]";
import AddAccountScreen from "../app/settings/spotify/add";
import SpotifySettingsScreen from "../app/settings/spotify/index";
import UnlockScreen from "../app/unlock";
import { flush, playing, requests } from "./spotify";

const calendar = {
  loadSaved: async () => null,
  refresh: async () => ({ events: [], failures: [] }),
};

export async function renderApp(initialUrl = "/") {
  await renderRouter(
    {
      _layout: () => (
        <CalendarProvider source={calendar} family={sampleFamily}>
          <SpotifyProvider>
            <Slot />
          </SpotifyProvider>
        </CalendarProvider>
      ),
      index: FamilyScreen,
      unlock: UnlockScreen,
      "settings/spotify/index": SpotifySettingsScreen,
      "settings/spotify/account/[id]": AccountScreen,
      "settings/spotify/add": AddAccountScreen,
    },
    { initialUrl },
  );
  await flush();
}

export const wait = async (time: number) => {
  await act(async () => jest.advanceTimersByTime(time));
  await flush();
};
export const button = (label: string) => screen.getByLabelText(label);
export const push = async (label: string) => {
  await fireEvent.press(button(label));
  await flush();
};
/** The commands that have reached Spotify. */
export const commands = () =>
  requests.flatMap(({ method, url }) =>
    method === "GET" || url.endsWith("/token")
      ? []
      : `${method} ${new URL(url).pathname.split("/").at(-1)}`,
  );
export const reads = () =>
  requests.filter(({ url }) => new URL(url).pathname.endsWith("/player"))
    .length;

export const paused = { ...playing, is_playing: false };
export const nextTrack = {
  ...playing,
  progress_ms: 0,
  item: {
    ...playing.item,
    name: "Sol i maj",
    external_urls: { spotify: "https://open.spotify.com/track/sol" },
  },
};
export const refuse = (status: number, reason?: string) => ({
  status,
  body: { error: { status, message: "Player command failed", reason } },
});
