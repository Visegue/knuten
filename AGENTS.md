# Knuten

A family dashboard for a wall-mounted iPad, with a personal view per family member that also works on phones. Built with Expo SDK 58, React Native, Expo Router and TypeScript.

## Architecture

- `src/domain/`: days, events, family members and Swedish formatting. Pure functions with no React or Expo imports.
- `src/calendar/`: loading events. Views only depend on the `CalendarSource` interface.
- `src/components/`, `src/app/`: UI and routes. `CalendarScreen` handles the panel, tablet and phone layouts.
- `src/theme/`: colours, fonts, spacing and breakpoints.

There is no Knuten server. External services own the data and each device fetches its own copy.

## Rules

- This repository is public. Never add secrets, real family names, calendar addresses or personal email addresses, including in tests, screenshots and issues.
- Store secrets on the device with `expo-secure-store`. Never put them in `EXPO_PUBLIC_*` variables, which are bundled into the app.
- The app must run in Expo Go. Before adding a native module, check that Expo Go includes it.
- Install Expo and React Native packages with `npx expo install <package>` so that versions match the SDK.
- `ios/` and `android/` are generated. Configure native behaviour in `app.json`.
- All-day events are dates, not instants. Use the helpers in `src/domain/day.ts` for day arithmetic, since a day is not always 24 hours.
- UI text is Swedish. Code and comments are English.
- Colour must not be the only way to tell people apart. Keep touch targets at 48 points or more.

## Definition of done

- `pnpm check` passes. It checks for private calendar links and runs formatting, lint, type checking, tests and the web build in parallel.
- `npx expo-doctor` passes after dependency or `app.json` changes.
- UI changes are checked in landscape tablet and phone sizes.
