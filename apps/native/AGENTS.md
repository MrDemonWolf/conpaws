# AGENTS.md

Expo / React Native app, phone widgets and Swift Watch targets. Root [AGENTS.md](../../AGENTS.md) also applies. Paths in the preserved guidance below are relative to the repository root unless stated otherwise.

Read the installed Expo, React Native and Swift skills relevant to the change. For fixture edits read [test-data guidance](../../test-data/AGENTS.md); for API bindings read [environment guidance](../../packages/env/AGENTS.md).

## Native components and platform files

- Start authored Swift files, including tests, with the ConPaws header from
  [IDETemplateMacros.plist](templates/IDETemplateMacros.plist). Expo installs
  the template in Xcode during iOS prebuild. Convert Xcode's date to ISO
  `YYYY-MM-DD` using the file's creation date from
  `git log --follow --diff-filter=A -1 --format=%ad --date=short -- <file>`.
  Keep the Swift tools directive first in `Package.swift`. Leave generated
  files and symlinks alone. Run `bun run lint:swift-headers` from the root.

- Reuse the native primitives in `apps/native/src/components/ui` and shared form,
  action, validation and state logic before adding another component. Keep native
  components in the native app; `packages/ui` contains web components.
- An ordinary `.tsx` implementation must work on both iOS and Android. Put
  specialized renderers in `.ios.tsx` and `.android.tsx` files; share their props
  and behavior through `.types.ts` / `.shared.ts` modules. Do not hide an Android
  implementation in a generic fallback file. A `.d.ts` may supply the shared
  extension-free TypeScript contract while Metro selects the real platform file.
- Preserve native controls: SwiftUI menus in the iOS list, Material menus on
  Android, and native toolbars for iOS forms. Alerts confirm consequences;
  ordinary action lists belong in menus. Keep a visible path alongside gestures.
- Match icon meaning across SF Symbols and Material assets. Icon-only controls
  need translated labels and keyboard activation. Use explicit 44pt / 48dp touch
  targets: rem-based spacing can render smaller than those platform minimums.
- Android React Native surfaces, navigation and Compose controls must use the
  same seeded Material palette and resolved appearance. Use supported Expo color
  APIs; do not reference missing Android theme attributes with `PlatformColor`.
- Phone widgets use `expo-widgets` and platform-specific Expo UI renderers in `src/widgets`. Keep the single `ConPawsWidget` kind, bundle ID/App Group, per-instance iOS convention/mode and Swift Watch targets. `expo-widgets` generates `ExpoWidgetsTarget`; the local migration plugin preserves target identities and incremental source inputs. Run the generated native-target check after prebuild.
- Widget functions run in an isolated runtime: no hooks, async app work or captured helpers. Pass validated offline data, selected language, resolved clock preference and paired colors through props. Keep the canonical Swift widget strings shared with Watch through the local bridge. iOS timelines are bounded and end with an explicit refresh state; opening the app renews them offline. Android needs its native boundary-refresh and guarded Schedule-launch adapter because Expo Widgets does not supply Android timelines or cold app launch. Known limitation: the Android widget picks light or dark colours when it renders, because Expo UI and Glance get one colour rather than a day/night pair, so after a system theme switch it keeps the old colours until the next boundary alarm, 30-minute update or app open. Fixing it needs day/night `ColorProvider` support patched into both `expo-widgets` and `@expo/ui`.
- Widget props must carry no `null` anywhere: iOS stores the timeline as a property list and Expo's Android bridge refuses the object, and either way the widget silently keeps stale content. Publish through `buildStoredWidgetTimeline` (iOS) and `buildStoredWidgetProps` (Android), and read a missing field as a null one. The generated intent and display enum keep the retired Swift widget's `persistentIdentifier`s, or widgets pinned before the Expo migration freeze after an update.
- The widget and Live Activity brand mark is the ConPaws logo, never a generic paw symbol: `src/widgets/WidgetAssets.xcassets` (`ConPawsMark`, a template image that `withConPawsWidgets` copies into the extension) on iOS and the `widget_mark` vector drawable on Android, both traced from `apps/web/src/app/icon.svg`. Draw it at 16 points or larger, because its compass ring blurs below that.
- Large titles over an `@expo/ui` list: UIKit links a large title to a scroll view only along the screen's first-subview chain, and the `UICollectionView` behind a SwiftUI `Form`/`List` in a `Host` is not on it, so the title never collapses and rows slide under it. Wrap the `Host` in `ContentScrollLink` (`src/components/ContentScrollLink`, native view `ConPawsContentScrollLink.swift`, which calls `setContentScrollView`); Settings does. A hosted screen that is not linked must spread the settings layout's `hostedScreenOptions` (no large title, opaque bar); `router-files.test.ts` enforces one or the other. Android needs neither.
- Settings rows go through `settingsLinkRow()` / `settingsSwitchRow()` (`src/components/SettingsRows`) with a `SettingsLeadingIcon` on every row, so titles line up: iOS draws a white SF Symbol on a system-colour tile with the value trailing (under the title at accessibility text sizes), Android a Material icon with the value as supporting text. Call them as functions, never as JSX components: Android's `FieldGroup.Section` draws only a bare universal `ListItem` as a flat row and wraps any other element type in a second card. `@expo/ui` shows only a section's last `FieldGroup.SectionFooter`, so give each section one footer. Never style text with a UIKit colour name such as `secondaryLabel`; Expo drops it and the text draws in the primary colour, so use `foregroundStyle({ type: "hierarchical", style: "secondary" })`.
- Wide windows (iPad, Stage Manager, the iPhone Duo inner display, Android tablets) get a centred readable column from `src/lib/content-width.ts` through `useContentWidth`, `ReadableColumn` and `useReadableFieldGroup`. Choose layout from window width and height, never device type or orientation; `layout-device-agnostic.test.ts` fails on `Platform.isPad`, `Dimensions.get("screen")` and similar. Structural changes need `roomy` (width and height at least 600), so phones in landscape keep the phone layout. On iOS a full-window Form is narrowed with padding over the grouped background; `listSectionMargins` does not narrow it on iPadOS 27.
- Track event keeps one tracked event per device in AsyncStorage, never in backups. Only `src/services/tracked-event.ts` starts, stops or reconciles it; code that unsaves, deletes, archives or removes events also calls `stopTrackingIfAffected`. Never show an invented end: `endAtMs` stays null without a real one, and `cleanupAtMs` is for cleanup only.
- Stop must work with JS dead. On iOS the stop target, activity name, expo-widgets notification name and the `LiveActivityAttributes` copy in `modules/conpaws-widgets/ios/ConPawsTrackedEventStop.swift` mirror `src/lib/tracked-event.types.ts` and expo-widgets; on Android the receiver class and action names live on in posted notifications. CI compiles no iOS Swift, so after a rename or an expo-widgets upgrade run `tracked-event-native-contract.test.ts` and an iOS build. Android stays a standard notification: no custom views, promotion request or foreground service.
- Watch save/remove follows the same split: the Watch sends `conpaws.watch.command.v1` (`sendMessage`, else `transferUserInfo`), the phone module (WatchConnectivity activated at launch by `ConPawsWatchSubscriber`) validates and queues it in the App Group (`conpaws.watch.commands.v1`, deduped by id, capped at 50) and emits `onWatchCommand`, and `src/services/watch-commands.ts` peeks, applies it through `src/services/event-schedule.ts` (the star's own code), publishes, then acknowledges. It ignores malformed, day-old, missing or moved events and any tap older than the row's `updatedAt` (the phone wins; feed refreshes of unchanged rows and passed-reminder clean-up leave `updatedAt` alone). Every iOS Watch payload lists `handledCommandIds`, so a declined tap frees its button; a terminated phone app applies taps when next opened. The Watch shows a change only when a snapshot confirms it; `watch-command-contract.test.ts` pins the three sides. Beside the ids, `commandOutcomes` gives each one's outcome (`WATCH_COMMAND_OUTCOMES` in `watch-command-receipts.ts`, mirrored in order by `ConPawsWatchCommandOutcome`; a value the Watch does not know reads as "nothing changed"), and the receipts are stored in AsyncStorage (`conpaws.watch.commandReceipts.v1`, this device only, never in backups) before the snapshot listing them goes out, so a restarted phone app still lists a declined tap; a handled id delivered again is republished, never applied again. The Watch counts a tap as landed only when a snapshot shows the change; otherwise it shows the phone's reason under the button for ten minutes, and buzzes and speaks only while it is in front. Saved panels the feed cancelled or stopped listing reach the Watch in an optional per-convention `withdrawn` list (absent in older payloads), never in `events`, so Up Next, the complication and the phone widget never count them; the Watch draws them struck through on Today and in detail, and Home, or the no-picks screen when every saved panel was withdrawn, links to them. `watch-withdrawn-contract.test.ts` pins both sides. Unlike the star, which leaves the reminder to the picker, a wrist save also sets the Settings default reminder, but only when one is set, its time is still ahead, notification permission is already granted (a tap never prompts) and the convention is not archived; otherwise the panel is saved without one. `saveEventToPlan` arms it under the reminder lock and records `reminderMinutes` only once the OS holds it, so the Watch shows "Reminder at…" only from a snapshot that confirms it.
- Keep the shortcut route allowlist and onboarding, database, translations and
  navigator gates. Consume cold actions after the index redirect commits a tab
  route; `useSegments()` includes route groups, unlike `usePathname()`. Capture
  Android shortcuts before a development-launcher redirect; newer actions
  supersede older parked actions. Rebuild native code when changing these hooks.
- Check Android forms at 200% system text size. Keep the title on its own row
  when space is limited so Cancel and Save remain visible and usable.

## Shared simulators and emulators

Reuse the shared device pool across projects and agents to save disk space. Never create a per-task copy. Ask before adding a model, installing another runtime, erasing or deleting a device.

- Inspect `xcrun simctl list devices`, `xcrun simctl list devices booted`, `emulator -list-avds` and `adb devices -l` as applicable. Resolve the current ID by name each time.
- Run one device at a time. If another session is using a device or ownership is unclear, wait and continue checks that need no device. Never take over or shut down another session's device.
- Use the shared iPhone 17 Pro, paired Apple Watch Series 12 (46mm), iPhone Duo, iPad Pro 11-inch (M5), `Pixel_10a` and `Pixel_Tablet` as needed. Keep the tablet and Watch pairing available for future runs.
- Check both Duo displays and tablet layouts after adaptive changes. On Watch, check small screens and larger text. Record skipped sizes explicitly.

## Native end-to-end checks

The local Maestro smoke flow is run through its guarded wrapper:

```bash
bun run --filter @conpaws/native e2e -- preview android <local-emulator-serial>
bun run --filter @conpaws/native e2e -- development ios <booted-simulator-UDID>
```

Use an idle shared device with the app set to English, onboarding complete
and preview fixtures intact. The wrapper rejects physical devices
and production variants. Preview uses the production app ID, so the flow must
verify the preview-only sample control before changing fixture data. Keep the
flow non-destructive: no data reset, uninstall, or deletion of saved conventions.
Coordinate device control when Nathanial is testing. Record source/syntax checks,
device execution and signed store delivery as separate evidence in Notion.
Set `CONPAWS_E2E_ARTIFACTS_DIR` to a temporary directory when retaining Maestro
logs/screenshots. A development client must already be connected to Metro;
preview store builds do not need that connection. Never count a skipped
platform branch as a passed device check.

## Offline Watch schedules

- Keep downloaded programs separate from phone snapshots. Use `ConPawsSnapshotAge` for both the app and complication. Healthy downloads get a week from the last check. A withdrawn or unlisted schedule needs immediate attention. A malformed catalog row or failed request does not prove removal.
- Stage the program before committing its index entry. Clean up unreferenced programs only at startup after successfully reading an existing library. Preserve saved data on failed refresh or unreadable storage.
- Run `swift test --package-path apps/native/swift-tests` and `bash scripts/check-watch-swift.sh` from the root. Report offline relaunch, paired delivery and independent Wi-Fi or cellular checks separately.

## Native architecture

- **Native app:** Expo SDK **58** (React Native 0.88, React 19.3). Installed versions in `apps/native/package.json` are authoritative; keep SDK packages aligned. The root `expo-constants` override forces every workspace to the SDK-matched patch and prevents hoisted dependencies drifting to another patch; bump it with each Expo SDK patch set.
- **Apple Targets prebuild patch:** `@bacons/apple-targets@5.0.0` needs the Bun patch for incremental prebuilds. Keep the replacement configuration list attached before removing the old list and iterate a snapshot of its configurations. CI repeats prebuild to catch missing Widget/Watch references. Remove the patch only after an upstream release passes that check; see [upstream issue 201](https://github.com/EvanBacon/expo-apple-targets/issues/201). On a fresh prebuild apple-targets creates the watch widget before the Watch app, warns "could not find watchOS app target", and embeds it in the iPhone app, which the simulator refuses to install. A finalized mod in `withConPawsWidgets` moves watchOS extensions into the Watch app, and `check-widget-config.mjs` fails if one lands in the iPhone app again.
- **Routing:** Expo Router (SDK-aligned version in `apps/native/package.json`) — file-based routes in **`apps/native/app/`** (top level, NOT `src/app/`)
  - **Router versioning note:** Expo Router uses SDK-aligned versions from SDK 55 onward. The current `expo-router@~58` major is correct — do not "fix" it to a single-digit major.
- **Styling:** NativeWind v5 release candidate (Tailwind CSS v4; keep its React Native CSS engine aligned) with `clsx` + `tailwind-merge` (`cn()` in `apps/native/src/lib/utils.ts`). iOS text-style tokens live in `global.css`; `cn()` registers their custom sizes with tailwind-merge, or those classes can be dropped as conflicts.
  - The Bun patch for `react-native-css@3.1.0-rc.0` forwards RN 0.88's `AssetRegistry` through NativeWind's React Native export wrapper. Without it, Expo Asset fails while loading Android native-tab Material icons. Keep both published CJS entries and the source entry covered; remove the patch after the upstream export is released and verified. See [react-native-css #506](https://github.com/nativewind/react-native-css/issues/506).
- **Local database:** expo-sqlite + Drizzle ORM in `apps/native/src/db/`, with bootstrap/migration logic and repositories for conventions and events
- **Auth (planned):** Better-Auth on the Worker, `@better-auth/expo` on the client — **open risk:** Expo SDK 58/New Architecture compatibility is unverified; test on a dev build before building on it
- **Payments (planned):** RevenueCat, entitlement `conpaws_plus`
- **Entry point:** `expo-router/entry` (in `apps/native/package.json` `main`)

### Key Configuration (apps/native/)

- **Expo SDK 58 prebuild:** upstream now recreates native folders by default. The repo's `prebuild` and `ship:prep` scripts explicitly use `--no-clean` to preserve machine-local native setup. Use `prebuild:clean` only deliberately after protecting custom files; Expo handles CocoaPods installation.
- **app.config.ts** — Dynamic Expo config with variant-based bundle IDs and icons
  - Local archives use one shared build number. Read the actual existing ConPaws archive/AAB metadata, choose one higher than the maximum across platforms, and bump once. Run Expo prebuild and `build-number:check` before archiving; that check covers the app, Android, Widget and Watch configurations. Do not run `ship:prep` after a manual bump, because it increments again. After release-CI activation, follow its reserved-number policy below.
  - TestFlight beta builds use `APP_VARIANT=preview` with `CONPAWS_ALLOW_PREVIEW=1` by default so demo/sample controls are available. Use production for an explicitly requested App Store release candidate, not merely because Xcode uploads through App Store Connect. Keep previews in the internal tester groups. Preserve the preview environment during both prebuild and archive: Expo Constants regenerates its bundled config during compilation. Before upload, verify the archive's `ConPawsBuildVariant` and `EXConstants.bundle/app.config` `extra.appVariant` both say `preview`. TestFlight's "Internal" label describes distribution, not the app variant; a production build uploaded internally still hides demo controls. Keep production gates intact for public builds.
- **Store automation uses GitHub Actions + Fastlane, not EAS.** `.github/workflows/release-native.yml` waits for successful push CI on the exact current `dev` or `main` commit. `dev` builds preview for internal-only TestFlight and Google Play internal testing; `main` builds production for App Store Connect and a Google Play production draft. Public rollout stays manual. Activation requires signing/upload secrets and `NATIVE_RELEASE_ENABLED=true`; until configured, keep using local builds. Public version changes are intentional edits to `app.config.ts`. CI assigns `1000 + Native release workflow run_number` to both platforms in its temporary checkout, records version/number/branch/SHA in Actions, and never commits the number. Do not rename/reset this workflow, use EAS remote counters, promote preview builds publicly, or independently allocate local store numbers after activation. For retries, start a new workflow run rather than re-run an old upload. Local signing remains scoped to `~/.keystores/conpaws-signing.properties`; the CI lane requires explicit upload signing. Preserve all Widget and Watch targets. Full setup and fallback: [mobile release guide](https://app.notion.com/p/408d61481c7b8197a680fcb3c271e969).
- **Local store builds until release CI is on:** `bun ship:testflight` (preview, uploaded with `testFlightInternalTestingOnly`), `bun ship:testflight:public` (production, eligible for external/public TestFlight groups after Beta App Review and for App Store review), `bun ship:android` / `bun ship:android:public` (a checked, upload-signed AAB in `apps/native/build/store`; upload it by hand in Play Console, and the first Play release must be manual anyway). `scripts/ship-store.mjs` uploads iOS with `xcodebuild -exportArchive` and the Xcode account (team cloud-managed distribution signing), checks the variant in the archive and bundled Expo config, all four Apple targets' build numbers, the Android upload-key fingerprint, and refuses on a dirty tree, an iOS build number at or below one already uploaded from this Mac, or `NATIVE_RELEASE_ENABLED=true` (or when `gh` cannot tell). Never send a preview build anywhere but internal testers. Prefer `--archive` over the Organizer. If you do use the Organizer, choose **TestFlight Internal Only** for preview, **uncheck Manage Version and Build Number** (on by default, it silently renumbered a second upload of 211 to 212 on 2026-11-17, so ASC builds 211 and 212 are both preview), never distribute an archive that already shows an upload, and only distribute archives made from the command line with `APP_VARIANT` set. The uploaded-number check covers dry runs, and `--archive` only accepts archives this script made from the current commit. Run prebuild inside `apps/native`, not through the root turbo task, which drops `APP_VARIANT`.
- **TestFlight from the command line:** with an App Store Connect API key (Team key, Admin role: cloud-managed distribution signing needs it) at `~/.appstoreconnect/private_keys/AuthKey_<KEY_ID>.p8` and `~/.appstoreconnect/conpaws.json` (`{"keyId", "issuerId"}`, or `ASC_KEY_ID`/`ASC_ISSUER_ID`/`ASC_KEY_PATH`), `ship-store.mjs` archives and uploads with the key instead of Xcode's login and reads the highest uploaded build from App Store Connect. `--beta private|public|both` then waits for processing and sends the build on: Private Beta receives every build automatically; `public` adds it to External Beta and submits it for Beta App Review, so it needs `--notes` or `--notes-file` (What to Test, also required by `both`) and refuses preview builds. If the upload succeeds but distribution fails, rerun with `--distribute-only --archive <same archive>`. Test Information and Beta App Review contact details are set once in App Store Connect; the script only checks them. Never print or copy the `.p8`; keep a backup in the owner's password manager, because Apple allows one download.
- **eas.json** — kept but unused by the release path. Committed-tree guard, `appVersionSource: "local"` and no `autoIncrement`, so an EAS build would read the same `BUILD_NUMBER` rather than a stale remote counter. Its `preview-device` profile is the only easy route to an ad-hoc iOS build; running any profile costs money. Do not add auto-submit.
- **metro.config.js** — wraps `getSentryExpoConfig` with `withNativeWind`. No `input` argument is passed; NativeWind resolves `global.css` itself. Neutral color roles are excluded from variable inlining so Android can supply the same runtime Material palette to React Native, navigation, and Compose. Preserve that exclusion when upgrading NativeWind.
- iOS text-style tokens live in `src/global.css`; `cn()` in `src/lib/utils.ts` registers their custom sizes with tailwind-merge, or those classes can be dropped as conflicts.
- Swift tests live in `apps/native/swift-tests` and symlink Foundation-only sources. Never put package/test files in `targets/_shared`: `@bacons/apple-targets` compiles that whole folder into every target. Expo's privacy-manifest step already attaches the app manifest to the watch app, so `targets/watch` must not have its own `PrivacyInfo.xcprivacy`.
- The Watch app hides only event titles, rooms, age ratings and descriptions wrist-down: mark those `Text` views `.privacySensitive()` one by one, keep times and countdowns readable, and never mark a container that also holds a time. Watch navigation is value-based (`WatchRoute` on a `NavigationStack` path), so a pushed event survives the minute tick that moves its card.
- The watch widget (kind `ConPawsWatchWidget`) serves the rectangular, circular, corner and inline families from one timeline. Smart Stack relevance comes from the provider's `relevance()` on watchOS 11+ (windows planned and tested in `ConPawsComplicationRelevance`) and from each timeline entry's `TimelineEntryRelevance` on watchOS 10; the Watch app also invalidates relevance on every new snapshot, because a complication on no face never runs its timeline. Home's Go card follows the complication's leave window (`WatchGoWindow`, `WatchGoTests`), so the card, its one wrist tap and Double Tap open and close with the leave countdown.
- **postcss.config.mjs** — plugin is `@tailwindcss/postcss`
- **tsconfig.json** — Extends `expo/tsconfig.base`; path alias `@/*` maps to `./src/*`. `vitest.config.ts` mirrors it.
- **OTA is required for the MVP but remains fail-closed:** the chosen host is one shared MrDemonWolf, Inc. xprem control plane pinned in [the Compose descriptor](../../infra/xprem/compose.dokploy.yml) on Dokploy at `updates.mrdemonwolf.com`, not EAS Update. Do not create a ConPaws-only duplicate. Every product needs an isolated xprem app UUID, signing material, branches/channels, publisher token, and runtime; ConPaws client configuration must use only its record. The runtime MCP at `/mcp` is unavailable until deployment, authenticates dashboard users through OAuth rather than publisher tokens, and can reach multiple apps: list apps and confirm the exact app UUID before any mutation. The hardened descriptor and runbook are in `infra/xprem/`; the empty `mrdemonwolf-ota-assets` and `mrdemonwolf-ota-backups` buckets were deleted on 2026-10-16 and must be recreated before deployment. PostgreSQL 16 service `xprem-control-db` is deployed with internal port 5432 and no external port. Its `dokploy-network` membership, backup setup, and full dashboard/database smoke remain unverified. A prior PostgreSQL 18.6 smoke was incomplete (`/health` 200, `/dashboard` 503), so XPRem must pass a full smoke against PostgreSQL 16 before it is connected. Dokploy's existing `dokploy-project-backups` R2 credential was exposed in an accessibility view; rotate and test it after checking whether it is shared, then use that existing destination for database backups under `xprem-control-db/`. The control plane is not deployed, and the current app still has no `expo-updates`, update URL, runtime version, or channel configuration. Enable staging only after the database smoke and XPRem deployment pass, then pass physical iOS/Android cold-start, offline-start, and rollback tests before production. See the **OTA Updates** page in Notion.

### App Variants

`APP_VARIANT` controls build configuration:
- `development` — `com.mrdemonwolf.conpaws.dev`, layered `ConPaws-development.icon` with a DEV badge, Expo dev client
- `preview` — `com.mrdemonwolf.conpaws`, the clean `ConPaws.icon` (there is no preview-badged icon; `assets/images/` holds only `ConPaws.icon` and `ConPaws-development.icon`), owner debug tools, TestFlight/Play internal only
- `production` (default) — `com.mrdemonwolf.conpaws`, clean `ConPaws.icon`, no debug tools

Build badges apply only to app/launcher icons. Keep the splash, notification,
favicon, Play Store icon, and production icon unbadged.

Preview and production are two builds of the same store app and cannot be
installed side by side. Never promote a preview build publicly.

### Native MVP Screens

The current routes cover onboarding, the Home, Schedule, and Settings tabs, convention detail, create, edit, and schedule import, plus the Settings screens: About, appearance, language, time format, default reminder, getting started, licenses, preview testing, the UI System gallery and debug tools. The Schedule tab pools starred events from every saved convention into one day-grouped list; per-convention schedules stay on the convention screen. Put new routes in `apps/native/app/` (top level).

The tab bar uses **`NativeTabs` from `expo-router/native-tabs`** (`app/(tabs)/_layout.tsx`), the stable SDK 58 import. Android `md` tab icons require the direct SDK-aligned `expo-symbols` dependency, which is optional to Expo Router in SDK 58. Keep its behavior aligned with the installed Expo Router version and re-check it on every Expo upgrade; preserve native tabs. The **Technical Blueprint** in Notion remains the source for unfinished MVP and later product scope.

### Schedule Import

ICS files and Sched convention URLs are implemented. The importer handles convention IANA timezones/DST, recurring-event identities, cancellations and re-import reconciliation, simultaneous events, categories, rooms, and content warnings. Keep re-import behavior covered with fixtures in `test-data/` and tests next to the parser, import policy, repositories, and services.
