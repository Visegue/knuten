# Knuten

A family dashboard for a wall-mounted iPad, with a personal view per family member that also works on phones. Built with Expo SDK 58, React Native, Expo Router and TypeScript.

## Architecture

- `src/domain/`: days, events, family members and Swedish formatting. Pure functions with no React or Expo imports.
- `src/calendar/`: loading events. Views only depend on the `CalendarSource` interface. `IcalCalendarSource` reads secret iCal links and saves the coming four weeks for offline use. Save only what the views show, never the fetched file.
- `src/settings/`: family members and calendars. `device-storage.ts` is the only place that touches the Keychain and files; `device-storage.web.ts` keeps everything in memory. Change settings with `save((current) => next)`, never from an older copy. Write and delete saved events through `src/calendar/saved-calendar.ts`, which refuses calendars that have been removed.
- `src/spotify/`: the Spotify login. Views use `useSpotify()`, which never hands out the app ID or tokens, and `usePlayback()` and `useAnswer()`, which only ask Spotify while a view is shown. `follow-playback.ts` decides when to ask Spotify and what to show after a press. `accounts.ts` saves the accounts and makes every request for one of them. `access-code.ts` decides whether a code is right and how long to wait after a wrong one. Read `docs/spotify.md` before changing anything that uses Spotify: login, errors, terms and design rules.
- `src/diagnostics/`: the error log on the device, shown under Felsökning in the settings. Report anything unexpected with `reportError` or `reporting`, also when the error is caught and ignored. `describe-error.ts` picks out what may be saved.
- `src/components/`, `src/app/`: UI and routes. `CalendarScreen` handles the panel, tablet and phone layouts.
- `src/theme/`: colours, fonts, spacing and breakpoints.

There is no Knuten server. External services own the data and each device fetches its own copy.

## Rules

- This repository is public. Never add secrets, real family names, private calendar links or personal email addresses, including in tests, screenshots and issues.
- Store secrets on the device with `expo-secure-store`. Never put them in `EXPO_PUBLIC_*` variables, which are bundled into the app.
- Calendar links are secrets. Never show a saved link or include one in logs or errors. Throw `CalendarLinkError`, which carries no link.
- App IDs, Spotify logins and the access code are secrets too. Throw `SpotifyError`, which carries none of them. Never log answers from Spotify or give them to AI tools, since its terms forbid it.
- The error log may only hold what `ErrorDescription` and `LogEntry` list: known types and messages, codes, function names and numbers. Never save free text from a library, a service or the family, and never try to clean it instead. From Spotify, save only the HTTP status. When you turn an error into a `CalendarLinkError` or `SpotifyError`, pass on `describeError(caught)`, never the original.
- Test with the invented calendars in `src/test-support/ical-fixtures.ts` and the invented Spotify answers in `src/test-support/spotify.ts`.
- The app runs in Hermes, which lacks some newer JavaScript, such as `toSorted`. The tests and the web build run in engines that have it, so `lib` in `tsconfig.json` stops at ES2022. Before using anything newer, check that the Hermes version in React Native has it.
- The app must run in Expo Go. Before adding a native module, check that Expo Go includes it.
- Install Expo and React Native packages with `npx expo install <package>` so that versions match the SDK.
- `ios/` and `android/` are generated. Configure native behaviour in `app.json`.
- All-day events are dates, not instants. Use the helpers in `src/domain/day.ts` for day arithmetic, since a day is not always 24 hours.
- UI text is Swedish. Code and comments are English.
- Colour must not be the only way to tell people apart. Keep touch targets at 48 points or more.

## Definition of done

- `pnpm check` passes. It checks for private calendar links and runs formatting, lint, type checking, tests and the web build in parallel.
- `pnpm exec expo-doctor` passes after dependency or `app.json` changes. CI runs it then too.
- UI changes are checked in landscape tablet and phone sizes with `pnpm screenshots`. Add a scene to `scripts/screenshots.mjs` for each new state.

## Agent skills

### Issue tracker

Issues live in GitHub Issues for `Visegue/knuten`, written in Swedish. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default roles, each with a label of the same name. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the root. See `docs/agents/domain.md`.
