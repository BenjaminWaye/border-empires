# Android and iOS apps

Status: canonical runbook; native wrapper implemented, store submission blocked by the product work below.

## Layout and build

`apps/mobile` owns Capacitor configuration, Android Studio and Xcode projects,
launcher assets, and native bundle scripts. The game still lives in
`packages/client`. Both the canvas fallback and true-3D renderer run unchanged
inside the native WebView. The client bundle is shipped inside each binary;
the rewrite gateway/simulation continue to run on Hetzner. Do not add a remote
`server.url`, cleartext traffic, wildcard navigation permissions, or live updates.

Use Node 22+ and pnpm 9.12.0. iOS needs macOS and Xcode 26+; Android needs
Android Studio 2025.2.1+, its bundled JDK 21+, Android SDK 36 and build tools.
Minimum targets are iOS 15 and Android API 24. These follow the generated
Capacitor 8 projects; recheck the store's current target requirements at release.

```bash
pnpm install --frozen-lockfile
pnpm mobile:sync                       # bundled production client + both projects
pnpm mobile:ios                        # open Xcode
pnpm mobile:android                    # open Android Studio
MOBILE_ENV=staging pnpm mobile:sync     # explicit test build, same application ID
```

Staging and production share `com.borderempires.game` and cannot be installed
side by side. Always rerun `pnpm mobile:sync` without `MOBILE_ENV=staging` before
archiving a store build. Inspect `apps/mobile/www/build-environment.json`:
production must use `wss://api.borderempires.com/ws`. The bundle script sets the
gateway explicitly, rejects unknown environment names and excludes the admin
entry. Native runtime ignores browser backend overrides and does not treat its
local WebView host as a development server or enable localhost gameplay tools.

`pnpm mobile:sync` builds workspace dependencies first. The standalone mobile
`build` consumes those dependencies; its native output is isolated in
`packages/client/dist-native` and never writes into the browser distribution.
`pnpm build` also prepares the mobile web bundle; it does not compile/sign the
native projects or sync them. `pnpm mobile:sync` is required before native builds.
Generated web bundles, Gradle/Xcode output, signing keys and provisioning profiles
are ignored. Commit the native projects and Gradle wrapper, not machine paths.
Keep Android/iOS Capacitor versions aligned with the client core package.

App icons come from `apps/mobile/assets/icon-only.png` and
`icon-foreground.png` (the golden B on a map of glowing empire borders, chosen
by the owner on 2026-12-12; the bordered planet before). They are the owner's
artwork cropped just inside its gold frame, with the frame's corner arcs
inpainted over with the surrounding map, so no launcher mask shape shows gold
or dark corners: full-bleed 1024 px, no transparency, since Android and iOS
apply their own masks. `icon-background.png` is the same art heavily blurred,
so Android adaptive-icon parallax never reveals a mismatched colour. Splash
screens derive from `apps/mobile/assets/logo.png`, the same art with its gold
frame and transparent rounded corners. Regenerate native icons and splashes
with `pnpm --filter @border-empires/mobile assets` (then revert the tool's
cosmetic `AndroidManifest.xml` reformat). The web client's `favicon.ico`
(16/32/48) and `favicon-192.png` are cut from `logo.png` (framed, transparent
corners); `apple-touch-icon.png` (180 px, full square, since iOS masks it) is
cut from `icon-only.png`. These and the Play Store icon are resized by hand,
not by the assets script.
The 512 px Play Store icon is
`apps/mobile/store/google-play-icon-512.png`.

## Authentication and platform behavior

The app opens on the same title screen as the web
([`../first-launch-title-screen.md`](../first-launch-title-screen.md)):
Play now first, sign-in one tap away.

Native builds offer guest play and Firebase email/password sign-in/registration.
Firebase uses IndexedDB persistence with local-storage fallback and omits the
browser popup/redirect resolver, whose eager OAuth iframe breaks iOS startup.
Saving a guest links email/password credentials to its existing Firebase UID,
then refreshes the token and reloads. A conflicting email leaves the guest intact.
Uninstalling the app or clearing app data loses an unsaved guest.

Native builds sign in with Google, Twitch and Discord (and Sign in with Apple
on iOS only) through `@capacitor-firebase/authentication` 8.5.2
(`packages/client/src/client-native-sso`). The native Firebase SDK runs the
provider UI (Credential Manager account picker on Android, Google/Apple sheets
on iOS, a system browser tab for the Twitch/Discord OIDC providers) and returns
a credential; the web Firebase SDK then calls `signInWithCredential`, so the web
SDK stays the only game session and existing web accounts keep their UID.
Google/Apple use `skipNativeAuth`; Twitch/Discord need a full native sign-in to
return tokens and the native session is signed out straight away. Guests can
save with Google (and Apple on iOS) via `linkWithCredential`; Twitch/Discord are
not offered for guest save because their native flow would create a separate
account first. Account deletion re-authenticates provider accounts natively.
The email magic link stays hidden in native builds (it cannot return to the app).
Apple has no web or Android provider yet, so an Apple-only account can sign in
and delete itself only from the iOS app.

Native social sign-in depends on console setup (done 2026-11-10):

- Firebase project `border-empires` has the Android app
  `com.borderempires.game` with three SHA-1s (Play app signing key, upload key,
  local debug key) and the iOS app with the same bundle ID. Their configs are
  committed as `android/app/google-services.json` and
  `ios/App/App/GoogleService-Info.plist`; re-download them after adding a new
  signing key fingerprint. The Apple provider is enabled (no Services ID, so
  iOS only).
  Before releasing Apple sign-in, configure its Services ID and OAuth code
  flow in Firebase and verify on an iOS device that deleting an Apple-linked
  account revokes its Apple authorization and completes the game deletion.
  Keep the OAuth private key in Firebase configuration.
- iOS `Info.plist` URL types hold the plist's `REVERSED_CLIENT_ID` (Google) and
  the encoded Firebase app ID (`app-1-979056688511-ios-…`, Twitch/Discord redirect).
- Sign in with Apple is on App ID `com.borderempires.game`; Xcode automatic
  signing added it from `App.entitlements` during a `-allowProvisioningUpdates`
  archive.
- iOS links only the plugin's `Google` SPM trait (`capacitor.config.ts`
  `experimental.ios.spm.packageTraits`), not the Facebook SDK.

Web login stays unchanged. GA web analytics initialization is skipped in native
builds; first-party game telemetry remains active. External anchor links and legal
pages open in the system browser sheet. App foreground events reach the existing
reconnect scheduler. The contained viewport and native inset handling protect
fixed controls without shifting either renderer's input coordinates. Deep links,
server push notifications, billing, and background simulation are not implemented.

Store update alert (added 2026-12-12): at each launch
`packages/client/src/client-native-update` asks the store, through
`@capawesome/capacitor-app-update`, whether a newer version exists. If one does, a
dialog offers Update or Later. Android uses Google Play's in-app update (immediate
flow) when Play allows it; if Play reports a failure, or does not allow it, the
Play listing opens. Play only reports updates to installs that came from Play
(the internal testing track counts, so internal testers see the alert after each
production deploy); sideloaded and debug builds never see it. iOS looks the app
up in the storefront of the device's locale region (then the default US
storefront), compares only the marketing version (`CFBundleShortVersionString`)
with the live App Store version and opens the listing by Apple ID `6825524099`.
Bump the marketing version for every App Store release, or iOS players are not
alerted; a TestFlight install older than the live version is alerted too.
Offline and failed checks stay silent.

Manpower batch notifications (added 2026-12-12) are local, not push:
`packages/client/src/client-manpower-batch-notification` uses
`@capacitor/local-notifications`. The refill schedule is a pure function of the
player id, so when the app goes to the background it schedules one notification
per upcoming 4-hour batch (at most 6), stopping at the batch that fills the pool,
and clears them all when the app comes back. It projects from the time the server
last sent the pool (`manpowerSyncedAt`), so batches that landed before a fresh
PLAYER_UPDATE are not announced again. While the dev queue holds orders the
server pays from refills, no alert claims the pool is full.

It is on by default: the app asks for the OS permission (Android 13+, iOS) once,
by itself, when the player first reaches a game. On Android 12 and older there is
no permission prompt, so it is simply on. Settings > Notifications shows a
"Phone Notifications" switch in the native app only; turning it on asks again
where the OS still allows. The setting is per device, not per account.

Alarms are inexact on purpose: the app manifest removes the plugin's
`SCHEDULE_EXACT_ALARM`, so there is no "Alarms & reminders" screen. Android may
deliver late: up to about an hour on Android 12+, and for alerts many hours away
on Android 7-11 the window can be much wider. The plugin adds
`POST_NOTIFICATIONS`, `RECEIVE_BOOT_COMPLETED` (pending alerts survive a reboot)
and `WAKE_LOCK` to the merged manifest; declare notifications in the store
listings. No data leaves the device, so the privacy inventory is unchanged. The
Android status-bar icon is `res/drawable/ic_stat_border_empires.xml` (set in
`capacitor.config.ts`).

Push notifications are planned (Firebase Cloud Messaging, Android first):
[`../push-notifications-plan.md`](../push-notifications-plan.md).
Rally invites use the selected remote gateway and public production/staging
share URLs; following an invite opens the web game until native deep links exist.

## Native build verification

```bash
pnpm --filter @border-empires/mobile lint
pnpm --filter @border-empires/mobile test
pnpm --filter @border-empires/client exec vitest run src/client-native src/client-app-runtime-env
pnpm mobile:sync
cd apps/mobile/android
./gradlew assembleDebug                # APK: app/build/outputs/apk/debug/
./gradlew bundleRelease                # unsigned AAB until signing is configured
```

Xcode: open `apps/mobile/ios/App/App.xcodeproj`, select the App scheme and an
iPhone simulator, then Run. For a CLI compile without signing:

```bash
xcodebuild -project apps/mobile/ios/App/App.xcodeproj -scheme App \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath /tmp/be-mobile-ios \
  CODE_SIGNING_ALLOWED=NO build
```

If Xcode or `ibtool` reports `iOS <version> Platform Not Installed`, install the
matching iOS component under Xcode → Settings → Components. Having an older
simulator runtime installed does not satisfy the selected Xcode platform.
For public Swift package resolution on a headless machine with a locked
keychain, `-packageAuthorizationProvider netrc` avoids using Xcode's keychain
credential store; these public Capacitor packages require no credentials.

Before external testing, verify on physical iPhone/iPad and Android devices:
guest login, email login/register/reset, restart persistence, save-guest UID and
territory continuity, conflicting email, both map renderers, pan/pinch/tile taps,
rotation/notches/home gesture area, keyboard and form scrolling, offline launch
and reconnect, background/foreground, Android Back, and external/legal links.
Use staging accounts for account-creation testing. Automated mocks and a simulator
compile do not establish that production Firebase/device flows work.

## Signing and upload

The initial application ID is `com.borderempires.game`. Reserve/confirm it in
both developer accounts before first submission; change Capacitor config and
both native project identifiers together if the owner's registered ID differs.

- Apple: choose the owner's Developer Team in Signing & Capabilities, assign the
  correct bundle ID, set marketing/build versions, Archive for a generic iOS
  device, then Distribute App to App Store Connect/TestFlight. Store signing
  credentials in Xcode/account tooling, never Git.
- Google: create the app in Play Console, use Play App Signing, create and safely
  back up an upload key, then Android Studio → Generate Signed Bundle → Android
  App Bundle. Increment `versionCode` for every upload and `versionName` for
  user-facing releases. Upload the signed AAB to internal testing first.
- Each release must rebuild/sync from the intended commit, verify production
  build metadata, and include device smoke tests before store review.

## Automatic Android builds

Added 2026-12-08. The `android-internal` job in `.github/workflows/deploy-prod.yml`
runs after every successful production deploy (it is skipped when that deploy
fails). It builds the production web bundle from the commit production now
runs, checks the bundle is native and names the production gateway, builds a
signed AAB, and publishes it to the Play internal testing track as
"1.0 (<versionCode>) internal - main <sha>". It is a separate job with a
read-only token, so an Android failure never blocks the server deploy. Only
internal testers get the build: promotion to closed testing or production stays
a manual Play Console step.

`workflow_run` workflows run the workflow file from the default branch
(`develop`) against the `main` commit. If that commit predates this job (no
`apps/mobile/scripts/android-version-code.mjs`), the job skips with a warning;
it starts publishing once a release containing it reaches `main`.

The versionCode comes from `apps/mobile/scripts/android-version-code.mjs`: whole
minutes from 2026-01-01 UTC to the build time (about 490 000 in December 2026),
passed to Gradle as `-PbeVersionCode`. Re-runs and rollbacks to an older commit
therefore still get a larger code, and it is far above the hand uploads 1–4.
A hand build must pass `-PbeVersionCode="$(node apps/mobile/scripts/android-version-code.mjs)"`;
Gradle's default of 5 is now always rejected by Play.

The job skips with a warning until these repository secrets exist. Each reaches
only the step that uses it:

- `ANDROID_UPLOAD_KEYSTORE_BASE64`: on the owner's Mac,
  `base64 -i ~/Documents/border-empires-signing/upload.jks` (macOS `base64`
  syntax; alias `upload`, SHA-256 under "Apple signing setup" below).
- `ANDROID_UPLOAD_KEYSTORE_PASSWORD` and `ANDROID_UPLOAD_KEY_PASSWORD`: from the
  Keychain item "Border Empires Android upload key". It holds one password; use
  it for both unless the key was given its own.
- `PLAY_SERVICE_ACCOUNT_JSON`: a Google Cloud service account JSON key, invited
  in Play Console (Users and permissions) with release access to Border Empires.

Set them from the owner's Mac with these commands, which never print a value.
Pipe each value straight in without a trailing newline: a pasted or `echo`ed
password stores the newline too, and the build then fails at
`:app:signReleaseBundle` with "keystore password was incorrect" (first release
run, 2026-12-09).

```bash
R=BenjaminWaye/border-empires
P="$(security find-generic-password -l 'Border Empires Android upload key' -w)"
printf '%s' "$P" | gh secret set ANDROID_UPLOAD_KEYSTORE_PASSWORD -R "$R"
printf '%s' "$P" | gh secret set ANDROID_UPLOAD_KEY_PASSWORD -R "$R"
unset P
base64 -i ~/Documents/border-empires-signing/upload.jks | tr -d '\n' \
  | gh secret set ANDROID_UPLOAD_KEYSTORE_BASE64 -R "$R"
```

To check the Keychain password against the keystore before setting it:

```bash
KSP="$(security find-generic-password -l 'Border Empires Android upload key' -w)" \
  keytool -list -keystore ~/Documents/border-empires-signing/upload.jks \
  -storepass:env KSP -alias upload
```

The Play key belongs to the service account
`github-play-upload@border-empires.iam.gserviceaccount.com` in the
`border-empires` Google Cloud project (no Cloud IAM roles; Play Console grants
it "View app information" and "Release apps to testing tracks" on Border
Empires only). To replace the key, make a new one into a private temp file,
load it and delete the file:

```bash
umask 077
gcloud iam service-accounts keys create "$TMPDIR/play-upload.json" \
  --iam-account github-play-upload@border-empires.iam.gserviceaccount.com
gh secret set PLAY_SERVICE_ACCOUNT_JSON -R BenjaminWaye/border-empires < "$TMPDIR/play-upload.json"
rm -P "$TMPDIR/play-upload.json"
```

Then delete the old key with `gcloud iam service-accounts keys list` and
`gcloud iam service-accounts keys delete <key-id>` on the same account.

After changing a signing secret, re-run only the Android job of the last
`Deploy production` run: `gh run rerun <run-id> -R BenjaminWaye/border-empires --failed`.

If the Play upload fails with "Changes cannot be sent for review automatically",
the app has changes waiting in the Play Console publishing overview (managed
publishing, or a pending or rejected review). Resolve them in the console, then
re-run the job.

iOS is not built by Actions: it needs a macOS runner and App Store Connect
signing. Rebuild iOS by hand after a production release (see below).

## Store listing drafts

The App Store record uses English (U.K.); its text is prepared in
`apps/mobile/store/en-GB/apple.json`. English (U.S.) Apple and Google Play
drafts remain in `apps/mobile/store/en-US/`. These are editorial drafts, not store API payloads. Confirm
categories in each console rather than sending the labels as provider IDs.
Names, subtitles, keywords and descriptions fit the store text limits.
The owner supplied `benjamin@borderempires.com` for public support; copyright is
`2026 Benjamin Waye`, matching the individual Apple developer account. Private
review contact details were supplied in chat and must stay out of Git. Public
URLs, screenshots, age ratings and privacy declarations still need console/live verification.
Do not infer declarations from this copy or submit the draft review notes.

The release attempt on 2026-10-20 found Google Play blocked at developer
identity verification (the mobile identity-check connection was lost), Apple
App Store Connect signed out, and no valid Apple code-signing identity on the
Mac. Neither store received a binary or listing. Keep the existing app ID until
the owner confirms its registration in both consoles; do not create replacement
upload keys for an existing Play app without checking its registered key.

## Apple signing setup

The owner signed into Xcode on 2026-10-21. The iOS project and export options
now use the verified Benjamin Waye developer team `NZT5RV4VLD` with automatic
signing. Certificates and private keys stay in macOS Keychain, outside Git.
After syncing the intended production web bundle, build and export with:

```bash
pnpm --filter @border-empires/mobile archive:ios
pnpm --filter @border-empires/mobile export:ios
```

The signed archive is `apps/mobile/ios/App/output/BorderEmpires-signed.xcarchive`;
the export directory is `apps/mobile/ios/App/output/app-store/`. Exporting an
IPA does not upload it or submit it for review. If Xcode package resolution
tries a locked keychain, add `-packageAuthorizationProvider netrc` to the
archive command as described above.

The owner accepted the updated Apple Developer Program License Agreement on
2026-10-21. Border Empires now has its own App Store Connect record:
[app 6825524099](https://appstoreconnect.apple.com/apps/6825524099), bundle
`com.borderempires.game`, SKU `border-empires-ios`, primary locale `en-GB`.
The identifiers and initial upload are recorded in `apps/mobile/store/apple-app.json`.
Do not reuse the account's unrelated apps. Google Play verification was reported
complete by the owner on the same date.

On 2026-10-23 the Play Console was checked directly: Wayepoint studios is an
organisation account (`5127532228576010025`), the organisation/representative
documents are **in review**, and phone verification is gated on their approval.
There are no apps yet; **Create app is disabled** until account verification
finishes. Submitting the documents was successful, but approval is still pending.

On 2026-10-21 the signed device archive and App Store export both succeeded.
The exported `App.ipa` signature, explicit store provisioning profile, production
build metadata, bundle ID, clean source-commit marker and disabled debugger
entitlement were verified. Version 1.0, build 1 from commit `613b2bb8f` was
uploaded successfully with Xcode's automatic signing/account credentials.
The upload log reported that Apple accepted the package and began processing.
On 2026-10-22 TestFlight processing was verified. The encryption questionnaire
was completed with “None of the algorithms mentioned above”: the bundled client
and native plugins implement no encryption algorithms beyond platform networking
and random-number APIs. HTTPS/WSS use Apple's platform transport. TestFlight now
shows **Ready to Submit**, and build 1 is saved on the draft App Store version.
No testers have been invited; no App Review submission or public release has occurred.
Future builds declare `ITSAppUsesNonExemptEncryption=false` in `Info.plist`.
Reassess this declaration if encryption dependencies or functionality change.

The listing subtitle and Games → Strategy category were saved. Persistence of the
description, keywords and marketing URL was verified on 2026-10-22.
On 2026-10-23 the owner signed back into App Store Connect. The public support
URL, copyright and private review contact were saved and verified after reload.
Private contact details remain only in the console. Privacy policy and deletion
URLs were also saved. All ten App Privacy categories, collection purposes, user
linkage and no-tracking answers are configured; the final accuracy agreement
awaits the owner in the console. The age questionnaire was saved and Apple displays
13+ (with regional/older-OS exceptions). It declares player-created content,
infrequent profanity, frequent fantasy combat/weapons and competitive contests;
no free-form chat, social feed, advertising, gambling or paid loot boxes. Content
rights still need owner evidence; EU trader status remains incomplete. A new-app warning said
user access settings could not be saved and all existing team users have access;
review the App Information access settings if a restriction is intended.

To upload a future signed archive using the Xcode account, use a local copy of
`ios/ExportOptions.plist` with `destination` set to `upload`, then run
`xcodebuild -exportArchive -archivePath <archive> -exportOptionsPlist <options>
-allowProvisioningUpdates`. This performs an actual upload, so verify the intended
bundle, production environment and build number first. Increment the build number
for the next upload. Android `versionCode 1` was published to Play internal
testing on 2026-11-09 (see below). The native social sign-in branch set the
projects to iOS build 3 and Android `versionCode 2`; both were used on
2026-12-01 (see below), so check the latest entry for the next numbers. Keep local credentials and private keys outside Git.
Rebuild/sync from the intended release commit before uploading; archive/upload
success is not a gameplay/device QA result.

On 2026-11-09 version 1.0 build 2 was archived from commit `05489519f` (latest
`develop` UI plus the build bump), exported with production build metadata
(`wss://api.borderempires.com/ws`), and uploaded to App Store Connect with the
upload-mode export options; Apple reported the package accepted and processing.
No testers were invited and nothing was submitted for review. Build 3 was
uploaded next, on 2026-12-01.

Also on 2026-11-09, Play account verification had cleared. The Play app
**Border Empires** (`com.borderempires.game`, app ID `4973304443304774969`,
game, free, en-US default, automatic protection on) was created in the
Wayepoint studios account, accepting the Developer Program Policies, Play App
Signing ToS and US export declarations. A new upload key (alias `upload`,
SHA-256 `FF:06:12:20:B0:43:E8:F6:9D:AA:0B:60:82:8C:D9:BB:62:F3:DA:7A:35:E0:C9:C8:A5:07:EC:13:74:AF:D8:7E`)
lives outside Git on the owner's Mac, with its password in macOS Keychain
(service "Border Empires Android upload key"); the owner must back up both.
Build a signed AAB without touching `build.gradle` by passing
`-Pandroid.injected.signing.{store.file,store.password,key.alias,key.password}`
to `./gradlew bundleRelease`. versionCode 1 / versionName 1.0 was rebuilt from
`develop` `ad471b6b3` (production gateway) and published on 2026-11-09 to the
internal testing track as release "1.0 (1) internal - develop ad471b6b3", with
the owner's account as the only tester (email list "Owner"). Opt-in link:
https://play.google.com/apps/internaltest/4701725230794045520. Internal testers
see the temporary name `com.borderempires.game (unreviewed)` until the store
listing is reviewed. Play warned only that no deobfuscation file was supplied
(R8 is not enabled). Note that `develop` was 60 commits ahead of `main` (the
production server) when built. versionCode 2 followed on 2026-12-01.

On 2026-12-01 both apps were rebuilt from `develop` `5fdfa359f` (native social
sign-in plus the manual Redeploy panel from PR #3114) with production build
metadata. Android versionCode 2 / versionName 1.0 was published to the internal
testing track as "1.0 (2) internal - develop 5fdfa359f" (only warning: no
deobfuscation file). iOS 1.0 build 3 was uploaded to App Store Connect and
began processing; Apple warned that uploads from April 2027 need the iOS 27 SDK
(Xcode 27). The Play build reached the existing "Owner" internal-tester list;
no new testers were added and nothing was submitted for review.
`develop` was 315 commits ahead of `main` (the production server) when built,
and production had neither the `PLAYER_UPDATE` `landless` flag nor the
`REDEPLOY_HOUSE` command. Against that server the client falls back to its
cached-tile check, so a House holding no tile for 15 s still sees "Your empire
fell", and pressing Redeploy is rejected as an unknown command until PR #3114
reaches production. The Claude in Chrome file-upload tool caps files at about
10 MB, so the 43 MB AAB has to be dropped into Play Console by hand; an expired Xcode account fails the upload with
"Failed to Use Accounts" (re-sign in under Xcode → Settings → Accounts).
On 2026-12-05 `develop` `b71f12e73` was released to production through PR #3175
(`main` `2dd49fa4e`, which production serves). Android versionCode 3 /
versionName 1.0 was built from that `main` commit with production build
metadata, signed with the upload key (keystore
`~/Documents/border-empires-signing/upload.jks`, alias `upload`) and published
to the internal testing track as "1.0 (3) internal - main 2dd49fa4e" (only
warning: no deobfuscation file). It is the first Android build cut from `main`,
so client and server match. No new testers; nothing submitted for review. iOS
was not rebuilt.

On 2026-12-06 the Play store listing, content rating, Data safety, target
audience and trader declarations were completed and versionCode 3 was promoted
to the closed testing track ("Alpha", 178 countries, "Owner" tester list) and
sent for review. Android versionCode 4 was then built from `main` `f4e6e9495`
with only the new launcher icons (from `fb2591773`) layered on, signed with the
upload key, and uploaded to closed testing. The content rating declares no
player blocking, reporting or chat moderation for House messages; update it if
those land.

The next iOS upload needs build 4. Android versionCodes now come from the build time (see "Automatic Android builds").

## Required before store submission

These are existing product gaps, not tasks that signing the wrapper completes:

1. Deploy and verify the implemented in-app and public web deletion flows, including
   Firebase identity removal and the associated-data erasure procedure in
   [account-deletion.md](account-deletion.md). The operator must process the queue;
   game-data erasure is not an automatic background job. Verify backup expiry
   before publishing the current retention promise. Enter the public deletion URL in Play Console.
2. The privacy/terms/support pages now include the publisher and verified email.
   Publish reachable
   support/privacy/deletion URLs and complete App Privacy and Data Safety declarations
   against actual auth, first-party telemetry, social/chat, and server retention.
3. Review player-generated content moderation, reporting/blocking, age rating and
   audience settings. Supply review access/instructions for the persistent online game.
4. Supply verified store screenshots, descriptions, support contact, content rights,
   and final artwork review. The wrapper's icons and the web favicon are the golden
   B on a map of empire borders; store screenshots must come from the built native app.
5. Complete signing and internal device testing in the owner's Apple/Google accounts.
   Store acceptance is subject to each review process. The first iOS build has
   been uploaded and the first Android bundle is on the Play internal testing
   track, but neither store has received a review submission or a
   closed/open/production release. If digital purchases are added, implement the applicable
   store billing flow before exposing purchase links in native builds. Current Apple and
   Google rules on web purchases shown in the apps: [`../app-store-purchase-rules.md`](../app-store-purchase-rules.md).

Lore reviewed; no canon change. Packaging does not change gameplay or fiction.

## 2026-10-23 verification in progress

A real Firebase disposable-account probe verified identity deletion, receipt
idempotency, and rejection of the original signed token on both HTTP and WebSocket
auth paths. Erasure tests cover shared-world anonymisation, rollback and safe
restoration of older identity bindings. No existing player's data was altered.

An iPhone 17 Pro Max simulator reached the staging true-3D game as a guest and
rotated into landscape. That exposed a fixed-panel/camera-cutout overlap; the new
native `GameViewController` constrains the whole WebView to safe-area guides for
both renderers. Simulator builds succeed; the updated visual/device checks are
still in progress. No physical phone has been connected or verified.

The updated iPhone layout keeps the camera cutout clear in landscape; portrait
guest gameplay and opening/cancelling account deletion were verified. A real
1320×2868 portrait capture is preserved locally under
`apps/mobile/ios/App/output/screenshots/qa-20261023/`. It is a staging QA capture,
not proof of a production release. The 13-inch iPad simulator subsequently
launched and authenticated a staging guest. Its 3D map loaded slowly and offered
the low-performance prompt; switching to 2D preserved the empire. Portrait and
landscape 2D layouts, tile inspection, the complete deletion warning without
a keyboard, and cancellation were verified. Native 2064×2752 portrait and
2752×2064 landscape QA captures are preserved in the same ignored output directory.
This does not establish physical-device performance or pinch/pan behavior.

Local CI found a timer escaping the launch-only muster fixture into a later
simulation test. A regression reproduces the late events and the fixture now
freezes its scheduled callbacks before returning. The focused test passes.
The full local rerun was stopped to avoid competing with another worktree's
full CI on this Mac. GitHub CI run `39999361143` then completed successfully for
commit `098fa5513`, including static checks, all test shards and the final build gate.

The app-level privacy manifest and [native privacy inventory](../../apps/mobile/store/privacy-inventory.md)
record account, gameplay, first-party usage and optional support/diagnostic data.
They do not replace the App Privacy/Data Safety console declarations. Build 1
predates account deletion and these fixes: sync the production bundle and upload
a new build number after integration/QA, rather than submitting build 1.

## Primary references

- [Capacitor environment requirements](https://capacitorjs.com/docs/getting-started/environment-setup)
- [Capacitor configuration](https://capacitorjs.com/docs/config)
- [Apple review guidelines: login, privacy and deletion](https://developer.apple.com/app-store/review/guidelines/)
- [Google Play account deletion requirements](https://support.google.com/googleplay/android-developer/answer/13327111)

- [Firebase Auth dependency customization](https://firebase.google.com/docs/auth/web/custom-dependencies)

The Android API 36.1 emulator booted and the staging debug APK installed successfully.
The native UI connection was interrupted when the Mac locked before Android
gameplay could be verified. Both task test devices were then shut down to free
resources; their accounts/data and captures remain available. The Hetzner Cloud
console requires owner login to verify production backup settings.
