This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- This app uses **React Navigation** (native stack + drawer), not Expo Router. Navigators live in `src/navigation/`, route names and params in `src/navigation/routes.ts` and `src/navigation/types.ts`, screens in `src/screens/`.
- Stock model: every quantity in the database is in the article's base unit (its smallest selling form, `article_units.base_quantity = 1`). Stock lives in `article_batches` (one expiry date per batch); never store a stock total on `articles`, read the `article_stock` view. Sales consume non-expired batches first-expired-first-out (`src/data/repositories/batches.ts`).
- Data check: `npm run check:data` runs the real schema and repositories on `node:sqlite`. Run it after touching migrations or repositories.
- Native commands on this Windows machine: `npx` fails through cmd because the system PATH is too long. Use `node node_modules/expo/bin/cli …` and `node node_modules/typescript/bin/tsc …`.
- All user-facing text goes through i18next: `const { t } = useTranslation()` and keys in `src/i18n/locales/fr.json` / `en.json`. Add every new key to both files.

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
