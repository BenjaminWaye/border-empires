# Push notifications on Android and iOS (plan)

Status: **planned, not built.** Decided 2026-12-06 (owner): the native apps
get push notifications as a second channel next to email. This resolves open
question 2 in [`visit-as-a-turn.md`](visit-as-a-turn.md) §6 and is item 4 of
[`replenishment-update-plan.md`](replenishment-update-plan.md) §G.

**Launch timing is not decided.** Push is not a launch blocker. Whether phase 1
ships before the Q1 2027 launch is for the owner to decide under
[`gdd.md`](gdd.md) §9 ("no new game systems before launch"). Push adds a new
delivery system to the gateway and the apps (token store, transport,
permission flow), even though it adds no game rules.

## 1. Why

- The player in [`gdd.md`](gdd.md) §2 plays on a phone a couple of times a
  day. The visit loop ([`visit-as-a-turn.md`](visit-as-a-turn.md) §2.5) needs
  the game to "call you back at the right moment".
- "Manpower full" is the moment the next turn is ready, and every hour after
  it wastes regen. A phone notification is seen sooner than an email for most
  players. §7 measures whether that holds.
- The in-game channel (event log, Activity Feed, visit report) already covers
  what happened while the player was away. Push is only for calling them back.

## 2. What exists today

The email alerts are the starting point, but their rules differ by category.
Push must not assume one shared "when" rule.

| Category | Where it fires | Sent while the player is connected? | Email throttle |
| --- | --- | --- | --- |
| `manpowerFull` | `apps/simulation/src/runtime-manpower-full-alert.ts` (periodic sweep), relayed as `MANPOWER_FULL_ALERT` by `gateway-app.ts` | No: skipped while the simulation has the player subscribed (`isPlayerSubscribed`) | Yes |
| `attackAlert` | `aether-purge-alert-relay/aether-purge-alert-relay.ts` | Yes | Yes, one bucket shared with aether purge and hijack |
| `allianceRequest` (fealty offers) | `alliance-socket-messages/` | Yes | No (`bypassRateLimit`) |
| `truceOffer` | `truce-socket-messages/` | Yes | No (`bypassRateLimit`) |
| `seasonStart` | `season-start-notify/` | Yes | No (`bypassRateLimit`) |

- **Manpower full is not "once per absence".** The sweep marks a player as
  told and clears the mark as soon as the pool drops below cap. A muster flag
  or auto-garrison that spends and refills the pool while the player is away
  triggers a new alert each time. A restart can repeat one alert.
- **The email throttle** (`email-alerts.ts`) is a daily limit plus a one-hour
  minimum interval, counted in memory per email address and reset on restart.
- **Email needs an email address.** `send()` returns `recipient_missing`
  without one, and `notifySeasonStarted` only loops over
  `listPlayersWithEmail()`. Guests have no email
  ([`agents/mobile-apps.md`](agents/mobile-apps.md)).
- **Preferences:** `EmailNotificationCategory` and `emailNotificationPrefs` in
  `player-profile-store.ts` are opt-out (only an explicit `false` turns a
  category off). The settings page is
  `packages/client/src/client-email-notifications/`.
- **Firebase in the native apps:** `apps/mobile` already ships
  `google-services.json` and `GoogleService-Info.plist` and uses
  `@capacitor-firebase/authentication`. Firebase Cloud Messaging (FCM) is the
  natural transport for both platforms (FCM relays to APNs on iOS).

Not built: push of any kind, native deep links.

Built separately (2026-12-12): a **local** notification on each manpower refill
batch in the native apps (`client-manpower-batch-notification`, see
[`agents/mobile-apps.md`](agents/mobile-apps.md)). It needs no server because the
refill schedule is computed on the device. It covers the "manpower full" moment
on the phone without FCM. Unlike decision 7 below, the owner chose (2026-12-12)
to have it on by default: the app asks for the OS permission once, when the
player first reaches a game. When push ships, `manpowerFull` push should not
duplicate it on a device that has the local switch on.

## 3. Decisions

1. **Same events, push's own rules.** Push fires from the same trigger points
   as the matching email, so no new game events are needed. Its delivery rules
   (who, when, how often) are set here, per category, and do not copy the
   email rules above.
2. **Push does not depend on email.** Delivery is decided per player id, not
   per email address, so guests with a registered device get push. Season
   start must loop over players with a device token, not only players with
   email.
3. **Android first.** iOS push ships with the iOS app, after the web and
   Android launch and the in-app purchase work ([`gdd.md`](gdd.md) §8). The
   gateway and client work is shared; only the native setup differs.
4. **Phase 1 categories:** `manpowerFull`, `attackAlert`, `allianceRequest`
   (shown to players as "Fealty offers"), `truceOffer`, `seasonStart`. Others
   are added once the volume is known (§8 question 3).
5. **Limits, per category:**
   - `manpowerFull`: at most once per absence. That needs a new rule for push.
     Re-arm only when the player next connects, not when the pool drops below
     cap.
   - `attackAlert`: a per-player minimum interval and daily cap.
   - Fealty offers, truce offers, season start: no cap, like email. They are
     rare and each needs an answer.
   - Never one push per finished building.
6. **"Connected" means the app is in the foreground.** Skip push only while
   the player has a game client in the foreground. A socket that stays open
   while the phone is locked, or a forgotten desktop tab, does not count. The
   client reports when it goes to the foreground and background, and the
   gateway treats a client with no input for 2 minutes as away.
7. **Ask for permission late.** Not on first launch. Ask the first time the
   player opens the visit report or the Ahead tab after their first visit
   (since 2026-12-26 there is also an "I'm done" button, see
   [`visit-as-a-turn.md`](visit-as-a-turn.md) §2.4). Ask at
   most once automatically, with one line saying what they will get. If they
   decline, the settings page offers it again.
8. **Push preferences are an explicit list.** `pushNotificationPrefs` stores
   on or off for each category the player has seen. A category with no stored
   value is on only if it is in the phase 1 list. Categories added later start
   off until the player turns them on. Push switches are shown only in the
   native app. While the OS permission is denied, the switches show a "Turn on
   notifications" button instead.
9. **Tap opens the app.** No deep link to a tile until native deep links
   exist. The notification text must stand on its own.
10. **No web/PWA push in phase 1.** It is unreliable on iOS, and the web
    already has email.

## 4. Work

### Gateway (`apps/realtime-gateway`)

- **One gateway owns push.** Device tokens and the FCM service account live
  only on the main gateway on the Hetzner hosts. Hosted and open-sector
  servers ([`hosted-sectors-plan.md`](hosted-sectors-plan.md)) never get the
  service account. They ask the main gateway to send a push for one of their
  players, through an authenticated call that the main gateway checks against
  that player's prefs and limits. A leaked hosted-sector credential then
  cannot push arbitrary text to every device.
- **A push transport** using the FCM HTTP v1 API, configured by environment
  and disabled when unset, like the Resend email transport.
- **A device-token store.** Read
  [`agents/state-and-persistence-discipline.md`](agents/state-and-persistence-discipline.md)
  first.
  - A token is unique: registering it moves it from any other player, so one
    phone never gets two accounts' alerts.
  - At most 5 tokens per player, oldest dropped first.
  - Tokens expire on FCM "unregistered" errors and after 60 days unseen.
- **Account deletion** must erase tokens: add the new table to
  `scripts/account-deletion/erase-account-data.mjs` (its test fails on an
  unknown table) and confirm that reapplying the deletion ledger after a
  backup restore covers it ([`agents/account-deletion.md`](agents/account-deletion.md)).
- **Socket messages** to register and remove a token, validated like
  `handle-set-email-notification-prefs-message.ts` and rate-limited per
  connection.
- **`pushNotificationPrefs`** on the profile, beside `emailNotificationPrefs`
  (decision 8).
- **A notification dispatcher** that the existing trigger points call instead
  of the email service directly. For each event it sends email and push
  independently, each with its own prefs and limits, so a guest without email
  still gets push.
- **Push limits are persisted** (or rebuilt from the token store's last-sent
  times), so a gateway restart does not repeat attack or manpower pushes. The
  email throttle stays in memory as it is today.
- **Outcome logging** records the channel (`email` or `push`), so §7 can
  compare them. `gameplay-email-alert.ts` is extended or replaced for this.

### Client (`packages/client`)

- On the native app only: register with FCM after permission is granted and
  send the token to the gateway. Remove it on sign-out and when switching
  account.
- Report foreground and background state to the gateway (decision 6).
- The permission prompt (decision 7).
- Push switches on the notification settings page (rename "Email
  Notifications" to "Notifications").
- A `CLIENT_CHANGELOG_ENTRIES` entry when it ships.

### Native (`apps/mobile`)

- Add `@capacitor-firebase/messaging` (same plugin family as the
  authentication plugin) and sync both projects.
- Android: `POST_NOTIFICATIONS` permission (Android 13+), a notification
  channel per group (Turn ready, War, Diplomacy, Sector Contests), a
  monochrome small icon.
- iOS (with the iOS app): Push Notifications capability and the
  `aps-environment` entitlement, the APNs device-token handoff to FCM in
  `AppDelegate.swift`, an APNs key uploaded to Firebase.
- Store and privacy: add the FCM token (a device identifier) to
  `apps/mobile/store/privacy-inventory.md`, Play Data Safety, Apple App Privacy
  and the privacy policy before submitting.
- Update [`agents/mobile-apps.md`](agents/mobile-apps.md).

## 5. Phases

1. **Gateway + Android:** token store, FCM transport, dispatcher, the five
   phase 1 categories, Android permission and settings. Test on a real device
   against staging.
2. **iOS:** the native setup above, shipped with the iOS app.
3. **Hosted sectors:** the authenticated push request from sector servers,
   once hosted sectors are deployed.
4. **More categories and good-news pings** ("a queued plan has finished",
   [`visit-as-a-turn.md`](visit-as-a-turn.md) §2.5), once phase 1 volume and
   opt-out rates are known.
5. **Deep links** from a notification to the right tile, after native deep
   links exist.

## 6. Tests

- Gateway:
  - prefs: push off with email on, and the reverse;
  - limits per category, and that they survive a restart;
  - manpower full once per absence across a drain and refill while away;
  - no push while the app is in the foreground, push after it goes to the
    background with the socket still open;
  - a guest with a token and no email gets every phase 1 category, season
    start included;
  - registering a token for player B removes it from player A;
  - account deletion erases tokens.
- Client: the prompt appears once, at the first visit report or Ahead tab
  after the first visit, and never on the web. The settings page reads and
  writes both channels.
- Manual: a real Android device receives each phase 1 category from staging,
  and tapping it opens the app.

## 7. How we judge it

- Share of players who allow notifications.
- Time from "manpower full" to the next visit, with and without push.
- Push opt-out rate per category. A category that many players turn off is
  too noisy and is cut or capped harder.

## 8. Open questions

1. Should the device-token store sit in the profile SQLite database or a
   table of its own? Decide when building, after reading the persistence
   discipline doc.
2. The attack push limits: start at the email limit (3 a day, one hour apart),
   or different?
3. Should `aetherHijackAlert` (time-critical) and `truceEnding` (under an hour
   left) join phase 1? Both are urgent in the way push is good at.
4. Does phase 1 ship before the Q1 2027 launch (owner decision, see the
   status note above)?
