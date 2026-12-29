/**
 * Photographs the web build in tablet and phone size, with invented data and
 * without contacting any other service. Run it with `pnpm screenshots`, or
 * `pnpm screenshots spotify` for the scenes whose names contain that word.
 */
import { mkdir, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { chromium } from "playwright";

const root = path.resolve(import.meta.dirname, "..");
const build = path.join(root, "dist");
const output = path.join(root, "screenshots");

const sizes = {
  tablet: { width: 1180, height: 820 },
  phone: { width: 390, height: 844 },
};
const now = new Date("2026-03-18T07:30:00+01:00");

const connection = {
  appId: "0123456789abcdef0123456789abcdef",
  protection: { code: null },
  account: {
    id: "ada",
    name: "Ada",
    refreshToken: "invented",
    loggedInAt: "2026-01-06T07:00:00.000Z",
  },
};
const connected = JSON.stringify(connection);
const large = JSON.stringify({ ...connection, playerSize: "large" });
const largeWithPreferred = JSON.stringify({
  ...connection,
  playerSize: "large",
  preferredDevice: { id: "living-room", name: "Vardagsrummet", kind: "tv" },
});
const { account, ...withoutAccount } = connection;
const several = {
  ...withoutAccount,
  accounts: [
    account,
    {
      ...account,
      id: "bo",
      name: "Bo",
      loggedInAt: "2025-09-28T07:00:00.000Z",
    },
    { ...account, id: "cleo", name: "Cleo" },
  ],
  activeId: "ada",
  playerSize: "large",
};
/** The longest text about an account there can be. */
const endsSoon = {
  ...several,
  accounts: [
    {
      ...account,
      name: "Alexandra",
      loggedInAt: several.accounts[1].loggedInAt,
    },
    several.accounts[2],
  ],
};
const unanswered = { ...several, protection: undefined, playerSize: "mini" };
const locked = { ...several, protection: { code: "4711" } };
/** Three wrong codes just now. */
const waiting = {
  ...locked,
  protection: { code: "4711", failures: 3, retryAt: now.getTime() + 60_000 },
};
const kitchen = {
  id: "kitchen",
  name: "Köket",
  type: "Speaker",
  is_active: true,
  volume_percent: 40,
  supports_volume: true,
};
const devices = [
  kitchen,
  { id: "living-room", name: "Vardagsrummet", type: "TV" },
  { id: "laptop", name: "Datorn", type: "Computer", is_restricted: true },
];

const playlist = (id, name) => ({
  uri: `spotify:playlist:${id}`,
  name,
  owner: { display_name: "Ada" },
  images: [{ url: "https://i.scdn.co/image/rain", width: null }],
  external_urls: { spotify: `https://open.spotify.com/playlist/${id}` },
});
const playlists = {
  items: [
    playlist("friday", "Fredagsmys"),
    playlist("rain", "Regniga dagar vid havet"),
    { ...playlist("new", "Ny spellista"), images: null },
  ],
  next: "https://api.spotify.com/v1/me/playlists?offset=20",
  total: 41,
};

const track = (id, name, seconds, changes) => ({
  is_local: false,
  item: {
    name,
    duration_ms: seconds * 1000,
    artists: [{ name: "Molnen" }, { name: "Åskan" }],
    external_urls: { spotify: `https://open.spotify.com/track/${id}` },
    ...changes,
  },
});
const tracks = {
  items: [
    track("rain", "Regn på taket", 200),
    track("sun", "Sol i maj", 185),
    track("gone", "Dimman lättar", 241, { is_playable: false }),
    track(
      "long",
      "Den långa visan om regnet som faller över taken i en liten stad vid havet en söndag i november",
      3725,
    ),
  ],
  next: "https://api.spotify.com/v1/playlists/friday/items?offset=20",
  total: 64,
};
const likedList = "api.spotify.com/v1/me/tracks";
const liked = {
  items: tracks.items.map(({ item }) => ({ track: item })),
  next: "https://api.spotify.com/v1/me/tracks?offset=20",
  total: 64,
};
const trackList = "api.spotify.com/v1/playlists/friday/items";

const playing = {
  device: kitchen,
  is_playing: true,
  progress_ms: 60_000,
  currently_playing_type: "track",
  item: {
    name: "Regn på taket",
    duration_ms: 200_000,
    artists: [{ name: "Molnen" }, { name: "Åskan" }],
    album: { images: [{ url: "https://i.scdn.co/image/rain", width: 300 }] },
    external_urls: { spotify: "https://open.spotify.com/track/rain" },
  },
};
const artwork = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300">
  <rect width="300" height="300" fill="#2F6690" />
  <rect x="10" y="10" width="280" height="280" fill="none" stroke="#F4D06F" stroke-width="8" />
  <circle cx="150" cy="150" r="70" fill="#F4D06F" />
</svg>`;

const player = "api.spotify.com/v1/me/player";
/** What Spotify answers, by address. Scenes can replace an answer. */
const usualAnswers = {
  "accounts.spotify.com/api/token": { json: { access_token: "invented" } },
  [player]: { json: playing },
  [`${player}/devices`]: { json: { devices } },
  "api.spotify.com/v1/me/playlists": { json: playlists },
  [trackList]: { json: tracks },
  [likedList]: { json: liked },
  "i.scdn.co/image/rain": { contentType: "image/svg+xml", body: artwork },
};

const entry = {
  area: "player",
  step: "fetch-playback",
  page: "/",
  day: "2026-03-18",
  first: now.getTime() - 40 * 60_000,
  last: now.getTime() - 5 * 60_000,
  count: 12,
  uptime: 95 * 60_000,
  version: "0.1.0",
  system: "iOS 26.2",
  isDevelopment: false,
  error: {
    type: "TypeError",
    message: "undefined is not a function",
    stack: [
      { name: "chooseArtwork", position: "1:812345" },
      { name: "parsePlayback", position: "1:813456" },
      { name: "requestPlayback", position: "1:814567" },
    ],
  },
};
const errorLog = JSON.stringify([
  entry,
  {
    ...entry,
    area: "calendar",
    step: "fetch-calendar",
    calendar: { position: 2, total: 3 },
    last: now.getTime() - 26 * 60 * 60_000,
    first: now.getTime() - 26 * 60 * 60_000,
    day: "2026-03-17",
    count: 1,
    error: {
      type: "CalendarLinkError",
      problem: "server-error",
      message: "Calendar link problem: server-error",
      status: 503,
      duration: 1400,
    },
  },
]);

/**
 * `shows` is a text that is visible once the scene is ready. `spotify` is the
 * saved connection, and `errorLog` the saved errors. An answer of null means that Spotify cannot be reached.
 * `press` is a text to press first, and `pressLabel` the name of an icon. `isWholePage` is false for scenes that show
 * how much of the screen something takes up. `scrollTo` is a text further down.
 */
const scenes = [
  { name: "start", path: "/", shows: "Maja" },
  { name: "settings", path: "/settings", shows: "Koppla ett Spotify-konto" },
  {
    name: "spotify-connect",
    path: "/settings/spotify",
    shows: "Logga in hos Spotify",
  },
  {
    name: "spotify-guide",
    path: "/settings/spotify/guide",
    shows: "Redirect URI",
  },
  {
    name: "spotify-terms",
    path: "/settings/spotify/terms",
    shows: "Integritetspolicy",
  },
  {
    name: "spotify-connected",
    path: "/settings/spotify/account/ada",
    spotify: connected,
    shows: "Kontot är kopplat",
  },
  {
    name: "spotify-expired",
    path: "/settings/spotify/account/ada",
    spotify: connected,
    answers: {
      "accounts.spotify.com/api/token": {
        status: 400,
        json: { error: "invalid_grant" },
      },
    },
    shows: "har gått ut",
  },
  {
    name: "spotify-offline",
    path: "/settings/spotify/account/ada",
    spotify: connected,
    answers: { "accounts.spotify.com/api/token": null },
    shows: "gick inte att nå",
  },
  {
    name: "troubleshooting-empty",
    path: "/settings/troubleshooting",
    shows: "Inga fel är sparade",
  },
  {
    name: "troubleshooting-log",
    path: "/settings/troubleshooting",
    errorLog,
    shows: "Rensa loggen",
  },
  {
    name: "troubleshooting-details",
    path: "/settings/troubleshooting",
    errorLog,
    press: "TypeError: undefined is not a function",
    shows: "chooseArtwork",
  },
  {
    name: "troubleshooting-crash",
    path: "/settings/spotify",
    // A date that cannot be shown makes the page crash.
    spotify: connected.replace("2026-01-06T07:00:00.000Z", "okänt"),
    shows: "sidan kan inte visas",
  },
  {
    name: "spotify-accounts",
    path: "/settings/spotify",
    spotify: JSON.stringify(several),
    shows: "Lägg till konto",
  },
  {
    name: "spotify-accounts-ends-soon",
    path: "/settings/spotify",
    spotify: JSON.stringify(endsSoon),
    shows: "Alexandra",
  },
  {
    name: "code-question",
    path: "/settings/spotify",
    spotify: JSON.stringify(unanswered),
    shows: "Använder barn den här enheten?",
  },
  {
    name: "code-choose",
    path: "/settings/spotify",
    spotify: JSON.stringify(unanswered),
    press: "Välj en kod",
    shows: "Spara koden",
  },
  {
    name: "code-settings-locked",
    path: "/settings/spotify",
    spotify: JSON.stringify(locked),
    shows: "Lås upp",
  },
  {
    name: "code-player-question",
    path: "/",
    spotify: JSON.stringify(unanswered),
    shows: "Använder barn den här enheten?",
    isWholePage: false,
  },
  {
    name: "code-player-locked",
    path: "/",
    spotify: JSON.stringify(locked),
    shows: "Visa spelaren",
    isWholePage: false,
  },
  {
    name: "code-unlock",
    path: "/",
    spotify: JSON.stringify(waiting),
    press: "Visa spelaren",
    shows: "Fel kod för många gånger",
  },
  {
    name: "spotify-add",
    path: "/settings/spotify/add",
    spotify: connected,
    press: "Kontot är tillagt, fortsätt",
    shows: "2. Logga in med kontot",
  },
  {
    name: "spotify-login-again",
    path: "/settings/spotify/account/bo",
    spotify: JSON.stringify(several),
    press: "Logga in igen",
    shows: "Logga in igen med Bo",
  },
  { name: "player-mini", shows: "Regn på taket" },
  { name: "player-hidden", press: "Dölj", shows: "Visa spelaren" },
  {
    name: "player-podcast",
    answers: {
      [player]: {
        json: {
          ...playing,
          is_playing: false,
          currently_playing_type: "episode",
          item: {
            name: "Avsnitt 112: Varför luktar det så gott när det har regnat, och vad händer egentligen i marken under tiden?",
            images: [{ url: "https://i.scdn.co/image/rain", width: 300 }],
            show: { name: "Väderpodden med Molnen och Åskan" },
          },
        },
      },
    },
    shows: "Väderpodden",
  },
  {
    name: "player-refused",
    answers: {
      [`${player}/pause`]: {
        status: 403,
        json: { error: { status: 403, reason: "PREMIUM_REQUIRED" } },
      },
    },
    pressLabel: "Pausa",
    shows: "behöver Spotify Premium",
  },
  {
    name: "player-no-device",
    answers: {
      [player]: { json: { ...playing, is_playing: false } },
      [`${player}/play`]: { status: 404, json: {} },
    },
    answersAfterPress: { [player]: { status: 204 } },
    pressLabel: "Spela",
    shows: "Ingen uppspelningsenhet är aktiv",
  },
  {
    name: "player-not-controllable",
    answers: {
      [player]: {
        json: { ...playing, device: { name: "Köket", is_restricted: true } },
      },
    },
    shows: "går inte att styra",
  },
  {
    name: "player-large",
    pressLabel: "Enheter",
    spotify: largeWithPreferred,
    shows: "Vardagsrummet",
  },
  {
    name: "player-playlists",
    spotify: large,
    answers: {
      [player]: {
        json: { ...playing, context: { uri: "spotify:playlist:friday" } },
      },
    },
    shows: "Fredagsmys",
  },
  {
    name: "player-tracks",
    spotify: large,
    pressLabel: "Fredagsmys. Ada",
    shows: "Går inte att spela",
  },
  {
    name: "player-tracks-end",
    spotify: large,
    pressLabel: "Fredagsmys. Ada",
    shows: "Sida 1 av 4",
    scrollTo: "Se allt i Spotify",
  },
  {
    name: "player-tracks-none",
    spotify: large,
    answers: { [trackList]: { json: { items: [], total: 0 } } },
    pressLabel: "Fredagsmys. Ada",
    shows: "Spellistan är tom",
  },
  {
    name: "player-tracks-unreadable",
    spotify: large,
    answers: { [trackList]: { status: 404, json: {} } },
    pressLabel: "Fredagsmys. Ada",
    shows: "Spotify låter inte Knuten visa låtarna",
  },
  {
    name: "player-liked",
    spotify: large,
    pressLabel: "Gillade låtar",
    shows: "Går inte att spela",
  },
  {
    name: "player-liked-none",
    spotify: large,
    answers: { [likedList]: { json: { items: [], total: 0 } } },
    pressLabel: "Gillade låtar",
    shows: "Kontot har inga gillade låtar",
  },
  {
    name: "player-liked-not-permitted",
    spotify: large,
    answers: { [likedList]: { status: 403, json: {} } },
    pressLabel: "Gillade låtar",
    shows: "Logga in igen",
  },
  {
    name: "player-liked-refused",
    spotify: large,
    answers: { "api.spotify.com/v1/me/player/play": { status: 403, json: {} } },
    pressLabel: "Spela Gillade låtar",
    shows: "Gillade låtar gick inte att starta",
  },
  {
    name: "player-accounts",
    spotify: JSON.stringify(several),
    shows: "Bo behöver logga in igen",
  },
  {
    name: "player-write-volume",
    spotify: large,
    pressLabel: "Volym 40 procent",
    shows: "Ställ in",
    isWholePage: false,
  },
  {
    name: "player-no-seeking",
    spotify: large,
    answers: {
      [player]: {
        json: { ...playing, actions: { disallows: { seeking: true } } },
      },
    },
    shows: "3:20",
  },
  {
    name: "player-tablet-asleep",
    spotify: large,
    answers: {
      [player]: { status: 204 },
      [`${player}/devices`]: {
        json: {
          devices: [
            { id: "tablet", name: "Surfplattan", type: "Tablet" },
            { ...kitchen, is_active: false },
          ],
        },
      },
      [`${player}/play`]: { status: 404, json: {} },
    },
    press: "Enheter",
    pressLabel: "Surfplattan. Surfplatta",
    shows: "Surfplattan är inte tillgänglig",
  },
  {
    name: "player-playlist-gone",
    spotify: large,
    pressLabel: "Spela Fredagsmys",
    answersAfterPress: {
      "api.spotify.com/v1/me/playlists": {
        json: { items: playlists.items.slice(1), next: null, total: 2 },
      },
    },
    shows: "finns inte kvar bland kontots spellistor",
  },
  {
    name: "player-large-long-title",
    spotify: large,
    answers: {
      [player]: {
        json: {
          ...playing,
          item: {
            ...playing.item,
            name: "Den långa visan om regnet som faller över taken i en liten stad vid havet en söndag i november",
          },
        },
      },
    },
    shows: "en söndag i november",
  },
  {
    name: "player-playlists-none",
    spotify: large,
    answers: {
      [player]: { status: 204 },
      "api.spotify.com/v1/me/playlists": { json: { items: [], total: 0 } },
    },
    shows: "Kontot har inga spellistor",
  },
  {
    name: "player-playlists-needs-device",
    spotify: large,
    answers: {
      [player]: { status: 204 },
      [`${player}/play`]: { status: 404, json: {} },
      [`${player}/devices`]: {
        json: { devices: devices.map((d) => ({ ...d, is_active: false })) },
      },
    },
    pressLabel: "Spela Fredagsmys",
    shows: "Välj var Fredagsmys ska spelas",
  },
  {
    name: "player-large-nothing",
    pressLabel: "Enheter",
    spotify: largeWithPreferred,
    answers: {
      [player]: { status: 204 },
      [`${player}/devices`]: { json: { devices: [kitchen] } },
    },
    shows: "är förvald men inte tillgänglig",
  },
  {
    name: "player-large-no-devices",
    pressLabel: "Enheter",
    spotify: large,
    answers: {
      [player]: { status: 204 },
      [`${player}/devices`]: { json: { devices: [] } },
    },
    shows: "Spotify hittar inga enheter",
  },
  {
    name: "player-large-fixed-volume",
    pressLabel: "Enheter",
    spotify: large,
    answers: {
      [player]: {
        json: { ...playing, device: { ...kitchen, supports_volume: false } },
      },
      [`${player}/devices`]: { status: 502, json: {} },
    },
    shows: "går inte att ändra från Knuten",
  },
  {
    name: "player-ad",
    answers: {
      [player]: {
        json: { ...playing, item: null, currently_playing_type: "ad" },
      },
    },
    shows: "Reklam",
  },
  {
    name: "player-nothing",
    answers: { [player]: { status: 204 } },
    shows: "Inget spelas",
  },
  {
    name: "player-offline",
    answers: { "accounts.spotify.com/api/token": null },
    shows: "gick inte att nå",
  },
  {
    name: "player-expired",
    answers: {
      "accounts.spotify.com/api/token": {
        status: 400,
        json: { error: "invalid_grant" },
      },
    },
    shows: "har gått ut",
  },
  {
    name: "player-busy",
    answers: {
      [player]: { status: 429, json: {} },
    },
    shows: "inte emot fler anrop",
  },
].map((scene) =>
  scene.name.startsWith("player-")
    ? { path: "/", spotify: connected, isWholePage: false, ...scene }
    : scene,
);

const types = {
  ".css": "text/css",
  ".html": "text/html",
  ".js": "text/javascript",
  ".png": "image/png",
  ".ttf": "font/ttf",
};

/** Serves the build. Every route of the app is the same page. */
const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url, "http://localhost");
  const extension = path.extname(pathname);
  const file = extension ? decodeURIComponent(pathname) : "index.html";
  try {
    const content = await readFile(path.join(build, file));
    response.setHeader("Content-Type", types[extension || ".html"] ?? "");
    response.end(content);
  } catch {
    response.writeHead(404).end();
  }
});

async function photograph(browser, origin, scene, size) {
  const problems = [];
  const context = await browser.newContext({
    viewport: sizes[size],
    locale: "sv-SE",
    timezoneId: "Europe/Stockholm",
  });
  try {
    const page = await context.newPage();
    let isPressed = false;
    page.on("pageerror", (error) => problems.push(error.message));
    await page.clock.setFixedTime(now);
    await page.addInitScript(
      (demo) => {
        globalThis.knutenDemo = demo;
      },
      { spotify: scene.spotify, errorLog: scene.errorLog },
    );
    await page.route(
      (url) => url.origin !== origin,
      async (route) => {
        const { host, pathname } = new URL(route.request().url());
        const address = host + pathname;
        const answer = {
          ...usualAnswers,
          ...scene.answers,
          ...(isPressed && scene.answersAfterPress),
        }[address];
        if (answer === undefined) problems.push(`no answer for ${address}`);
        if (!answer) return route.abort();
        return route.fulfill({
          ...answer,
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Headers": "Authorization, Cache-Control",
            "Access-Control-Allow-Methods": "GET, POST, PUT",
          },
        });
      },
    );
    await page.goto(origin + scene.path);
    if (scene.answersAfterPress) {
      await page.getByLabel(scene.pressLabel, { exact: true }).waitFor();
    }
    isPressed = true;
    if (scene.press) await page.getByText(scene.press).click();
    if (scene.pressLabel)
      await page.getByLabel(scene.pressLabel, { exact: true }).click();
    await page.getByText(scene.shows).first().waitFor({ timeout: 15_000 });
    if (scene.scrollTo)
      await page.getByText(scene.scrollTo).scrollIntoViewIfNeeded();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForLoadState("networkidle");
    if (scene.isWholePage !== false) {
      // The app scrolls inside the page, so show everything by making it taller.
      const height = await page.evaluate(() =>
        Math.max(
          window.innerHeight,
          ...Array.from(
            document.querySelectorAll("div"),
            (element) => element.scrollHeight,
          ),
        ),
      );
      await page.setViewportSize({ ...sizes[size], height });
    }
    await page.screenshot({
      path: path.join(output, `${scene.name}-${size}.png`),
      animations: "disabled",
    });
  } catch (error) {
    problems.push(error.message);
  } finally {
    await context.close();
  }
  return problems.map((problem) => `${scene.name}, ${size}: ${problem}`);
}

const wanted = process.argv[2] ?? "";
const chosen = scenes.filter(({ name }) => name.includes(wanted));
if (chosen.length === 0) {
  throw new Error(
    `No scene matches "${wanted}": ${scenes.map(({ name }) => name).join(", ")}`,
  );
}

await mkdir(output, { recursive: true });
const browser = await chromium.launch();
try {
  await new Promise((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const problems = [];
  for (const scene of chosen) {
    // One scene at a time keeps the number of open pages low.
    // oxlint-disable-next-line no-await-in-loop
    const found = await Promise.all(
      Object.keys(sizes).map((size) =>
        photograph(browser, origin, scene, size),
      ),
    );
    problems.push(...found.flat());
  }
  problems.forEach((problem) => console.error(problem));
  if (problems.length > 0) process.exitCode = 1;
  console.log(`Screenshots are in ${output}`);
} finally {
  await browser.close();
  server.close();
}
