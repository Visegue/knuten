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

const connected = JSON.stringify({
  appId: "0123456789abcdef0123456789abcdef",
  account: {
    id: "ada",
    name: "Ada",
    refreshToken: "invented",
    loggedInAt: "2026-01-06T07:00:00.000Z",
  },
});

/** What Spotify answers, by address. Scenes can replace an answer. */
const usualAnswers = {
  "accounts.spotify.com/api/token": { json: { access_token: "invented" } },
};

/**
 * `shows` is a text that is visible once the scene is ready. `spotify` is the
 * saved connection. An answer of null means that Spotify cannot be reached.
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
    path: "/settings/spotify",
    spotify: connected,
    shows: "Kontot är kopplat",
  },
  {
    name: "spotify-expired",
    path: "/settings/spotify",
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
    path: "/settings/spotify",
    spotify: connected,
    answers: { "accounts.spotify.com/api/token": null },
    shows: "gick inte att nå",
  },
];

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
    page.on("pageerror", (error) => problems.push(error.message));
    await page.clock.setFixedTime(now);
    await page.addInitScript((spotify) => {
      globalThis.knutenDemo = { spotify };
    }, scene.spotify);
    await page.route(
      (url) => url.origin !== origin,
      async (route) => {
        const { host, pathname } = new URL(route.request().url());
        const address = host + pathname;
        const answer = { ...usualAnswers, ...scene.answers }[address];
        if (answer === undefined) problems.push(`no answer for ${address}`);
        if (!answer) return route.abort();
        return route.fulfill({
          ...answer,
          headers: { "Access-Control-Allow-Origin": "*" },
        });
      },
    );
    await page.goto(origin + scene.path);
    await page.getByText(scene.shows).first().waitFor({ timeout: 15_000 });
    await page.evaluate(() => document.fonts.ready);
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
