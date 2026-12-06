# Push notifications on Android and iOS (plan)

Status: **planned, not built.** Decided 2026-12-06 (owner): the native apps
get push notifications as a second channel next to email. This resolves open
question 2 in [`visit-as-a-turn.md`](visit-as-a-turn.md) §6 and is item 4 of
[`replenishment-update-plan.md`](replenishment-update-plan.md) §G.

## 1. Why

- The player in [`gdd.md`](gdd.md) §2 plays on a phone a couple of times a
  day. The visit loop ([`visit-as-a-turn.md`](visit-as-a-turn.md) §2.5) needs
  the game to "call you back at the right moment".
- "Manpower full" is the moment the next turn is ready; every hour after it
  wastes regen. Email is too slow for that. A phone notification is not.
- The in-game channel (event log, Activity Feed, visit report) already covers
  what happened while the player was away. Push is only for calling them back.

## 2. What already exists

- **Alert triggers and rules** in the realtime gateway:
  `apps/realtime-gateway/src/email-alerts/email-alerts.ts` and its callers
  (`season-start-notify/`, `truce-ending-email/`, `aether-purge-alert-relay/`,
  `alliance-socket-messages/`, `truce-socket-messages/`,
  `player-respawned-email/`, the manpower-full alert in `gateway-app/`). The
  callers already decide *when* to alert (for example manpower full fires only
  while the player is offline, once per full-to-not-full cycle).
- **Per-category preferences:** `EmailNotificationCategory` and
  `emailNotificationPrefs` in `player-profile-store.ts` (opt-out model, every
  category defaults to on), the settings page in
  `packages/client/src/client-email-notifications/`.
- **Firebase in the native apps:** `apps/mobile` already ships
  `google-services.json` and `GoogleService-Info.plist` and uses
  `@capacitor-firebase/authentication`, so Firebase Cloud Messaging (FCM) is
  the natural transport for both platforms (FCM relays to APNs on iOS).

Not built: push of any kind, native deep links (see
[`agents/mobile-apps.md`](agents/mobile-apps.md)).

## 3. Decisions

1. **Push is a channel, not a new alert system.** Every push is sent from the
   same trigger point as the matching email and obeys the same "when" rules.
   No new triggers in phase 1.
2. **Android first.** iOS push ships with the iOS app, after the web and
   Android launch and the in-app purchase work ([`gdd.md`](gdd.md) §8). The
   gateway and client work is shared; only the native setup differs.
3. **Phase 1 categories:** `manpowerFull`, `attackAlert`, `allianceRequest`,
   `truceOffer`, `seasonStart`. Others are added once the volume is known.
4. **Separate toggles per channel.** The settings page shows a Push and an
   Email switch per category. Push defaults to on for the phase 1 categories
   once the OS permission is granted. Email defaults are unchanged.
5. **Strict limits.** Never one push per finished building. Manpower full at
   most once per absence (same rule as email). A per-player push cap per day
   and a minimum interval, like the email throttle. Never push a player who
   has a live game connection.
6. **Ask for permission late.** Not on first launch. Ask after the player
   ends their first visit (or reaches the visit report), with one line saying
   what they will get. If they decline, the settings page offers it again.
7. **Tap opens the app.** No deep link to a tile until native deep links
   exist. The notification text must stand on its own.
8. **No web/PWA push in phase 1.** It is unreliable on iOS and the web
   already has email.

## 4. Work

### Gateway (`apps/realtime-gateway`)

- A push transport using the FCM HTTP v1 API, configured by environment
  (service-account secret on the Hetzner hosts; disabled when unset, like the
  Resend email transport).
- A device-token store: player id → tokens (platform, last-seen time). Read
  [`agents/state-and-persistence-discipline.md`](agents/state-and-persistence-discipline.md)
  first; it belongs next to the SQLite profile store, is bounded (a few tokens
  per player, expire on FCM "unregistered" errors and after 60 days unseen),
  and must be erased by account deletion
  ([`agents/account-deletion.md`](agents/account-deletion.md)).
- Socket messages to register and remove a token, validated like
  `handle-set-email-notification-prefs-message.ts`.
- `pushNotificationPrefs` on the profile, beside `emailNotificationPrefs`.
- A notification dispatcher that the existing callers use instead of calling
  the email service directly: it sends email and push for one event, each
  checking its own prefs and throttle, and records outcomes through
  `gameplay-email-alert.ts`'s event logging (renamed or extended for push).

### Client (`packages/client`)

- On the native app only, register with FCM after permission is granted and
  send the token to the gateway; remove it on sign-out.
- The permission prompt at the end of the first visit (decision 6).
- Push switches on the notification settings page (rename "Email
  Notifications" to "Notifications").
- `CLIENT_CHANGELOG_ENTRIES` entry when it ships.

### Native (`apps/mobile`)

- Add `@capacitor-firebase/messaging` (same plugin family as the
  authentication plugin), sync both projects.
- Android: `POST_NOTIFICATIONS` permission (Android 13+), a notification
  channel per group (Turn ready, War, Diplomacy, Sector Contests), a
  monochrome small icon.
- iOS (with the iOS app): Push Notifications capability and
  `aps-environment` entitlement, an APNs key uploaded to Firebase, the
  privacy manifest checked.
- Update [`agents/mobile-apps.md`](agents/mobile-apps.md).

## 5. Phases

1. **Gateway + Android:** token store, FCM transport, dispatcher, the five
   phase 1 categories, Android permission and settings. Test on a real
   device against staging.
2. **iOS:** the native setup above, shipped with the iOS app.
3. **More categories and good-news pings** ("a queued plan has finished",
   [`visit-as-a-turn.md`](visit-as-a-turn.md) §2.5), once phase 1 volume and
   opt-out rates are known.
4. **Deep links** from a notification to the right tile, after native deep
   links exist.

## 6. Tests

- Gateway: prefs (push off, email on and the reverse), throttle and daily
  cap, no push while connected, expired-token removal, account deletion
  erases tokens.
- Client: the prompt appears once at the end of the first visit and never on
  the web; the settings page reads and writes both channels.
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
2. Daily push cap per player: start at the email limit, or lower?
