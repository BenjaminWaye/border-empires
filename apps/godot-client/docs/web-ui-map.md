# Web client UI map (as in use, 2026-12-17)

Scope: the Border Empires WEB client in worktree `visual-upgrade-spike`, `packages/client`.
Purpose: decide which screens the Godot port builds. Only what a player can reach is listed as a screen; everything else is in section 4.

How this was made
- WALKED = opened in the running client (`http://localhost:5173/?devPlayerId=player-1`, also `ai-3`, `ai-1`, `ai-5`) against the local game server, desktop 1440x900 and phone 390x844. Each has a screenshot.
- CODE-ONLY = traced from `packages/client/src/main.ts`; the state could not be produced locally. The exact condition is given.
- Screenshots: `/private/tmp/claude-501/s/506459384505/scratchpad/webmap/` (called SHOTS below). This is a scratch folder; copy it somewhere durable if you want to keep it.
- Paths are relative to `packages/client/src/` unless they start with `packages/`, `apps/`, `scripts/` or `deploy/`.
- Labels are copied literally from the DOM. `|` separates stacked lines.

Limits of the walk (read before trusting a "WALKED")
- The local world is almost fresh: player-1 holds 15 to 21 tiles and one Settlement, no AFC (lost), one met empire, no enemy contact. So battle, enemy tiles, offers received, AFC tile, grown Town, season end and join-season were not seen live.
- The dev login bypass skips the title, sign-in and guest flows and has no Firebase token, so HTTP features that need a token (rally link mint, share profile, galaxy, account deletion) do not complete locally.
- On the unauthenticated landing page nothing was clicked. Its other steps are read from the DOM (they exist hidden in the same overlay) and from source.

Architecture facts that decide what is "the UI"
1. Entries: `packages/client/index.html` -> `main.ts` -> `client-app/client-app.ts` -> `client-app-runtime.ts`. Other Vite entries: `delete-account.html`, `house.html`, `admin.html`. Native builds swap the entry to `client-native/client-native-entry.ts` (`packages/client/vite.config.ts:31-35`).
2. HUD v2 (`client-hud-v2/`) is always installed (`client-post-bootstrap-installs.ts:42`), adds `body.hud-v2`, mounts `#hud-v2` inside `#hud`, redraws every 250 ms.
3. The legacy DOM (`client-dom-markup.ts`) is still built. HUD v2 hosts several legacy `#side-panel` sections as its own panels (Economy, Integrity, Manpower, AFC "Campaign Loadout", Settings). The legacy `#tile-action-menu` is hidden (`.hud-v2-docked`) and used as a click proxy by the v2 tile bar.
4. Phone layout = `body.hud-v2-compact`, when `(max-width: 900px)` or `(max-height: 500px) and (pointer: coarse)`.
5. Production flags: `scripts/deploy-client-hetzner.mjs:29-31` sets `VITE_HOSTED_SECTORS` and `VITE_WEB_SHOP` to "1" on staging and "" on production. `deploy/bin/deploy:32` refuses `HOSTING_ENABLED=1` in production. Native builds force both off.
6. Renderer: 3D is the default; 2D canvas is a live fallback (auto on failure, or player choice in Settings, or `?renderer=2d`).

---

## 1. Screen table

Prod column: yes / only when ... / no / unknown.

### 1a. Before the map

| id | Name as shown | How reached (desktop / phone) | Proof | Prod today | Web source (markup; CSS) | Server |
|---|---|---|---|---|---|---|
| A1 | Title: "Border Empires" | Open the site signed out. Same on both. | WALKED (view only) `desktop-auth-landing-title.jpg`, `phone-auth-landing-title.jpg` | yes | `client-dom-markup.ts:68-221`, `client-auth-landing/`; `style.css`, `client-auth-landing-style.css` | none |
| A2 | Sign-in step: "Sign in to your empire" | A1 -> "Sign in or create an account" | CODE-ONLY (DOM present hidden in A1; not clicked by instruction) | yes | `client-auth-ui/`, `client-auth-flow/`; `client-auth-sso-style.css` | Firebase auth; WS `AUTH` |
| A3 | Email sent: "Check your email" | A2 -> enter email -> "Continue with Email" | CODE-ONLY (DOM present hidden) | yes | same | Firebase email link |
| A4 | Profile setup: "Found your first standard." | First login of an account without a name | WALKED `desktop-auth-profile-setup.jpg` | yes | `client-dom-markup.ts`, `client-auth-ui/`; `client-auth-setup-style.css` | WS `SET_PROFILE`, `ERROR` (name taken) |
| A5 | Busy modal: "Securing session" | Every login, over A1 | WALKED `phone-auth-busy-modal.jpg` | yes | `client-auth-busy/` logic in `client-auth-ui/`; `style.css` | WS `AUTH`, `INIT`, `LOGIN_PHASE`, `LOGIN_QUEUED`, `LOGIN_QUEUE_PROGRESS`; GET `/__deploy_status.json`; POST `{api}/sector/waitlist` |
| A6 | Map loading / reconnect overlay | Socket drop, deploy, slow sync | CODE-ONLY (needs a disconnect or deploy) | yes | `client-map-loading-view/` | WS `SERVER_DEPLOYING` |
| A7 | Join-season overlay (join card, pending lobby, closed, waiting view) | Login when `needsSeasonJoin && joinSeasonOverlayOpen && !profileSetupRequired && !seasonWinner`; reopened with "Join this Sector Contest" | CODE-ONLY (local player was already in the season) | yes for join card; lobby only when a pending season is scheduled (unknown if prod does) | `client-join-season-overlay.ts`, `client-join-now-html/`, `client-season-lobby-panel.ts`, `client-sector-list/`, `client-join-season-waiting/`, `client-join-season-account`, `-late-join`, `-reopen` | WS `JOIN_SEASON`, `JOIN_SEASON_ACK`, `SEASON_LOBBY_UPDATE`; GET `{api}/sector/board` |
| A8 | Rally invite banner on A1 | Open `/r/:code` | CODE-ONLY | yes | `client-rally-links/` | GET `{api}/rally/links/{code}` |
| A9 | Guest save badge and panel: "Guest · Save your empire" | Playing as guest (after "Play now") | CODE-ONLY (guest account not created by instruction) | yes | `client-guest-save/` | Firebase account link |
| A10 | Analytics consent banner | Web production only, first visit (or `?analytics=ask`) | CODE-ONLY | yes (web only) | `client-analytics-consent/` | none |
| A11 | Global error guard: "Border Empires hit a problem loading" | Uncaught load error | CODE-ONLY | yes | `client-app/` error guard | none |

### 1b. HUD and full screens

| id | Name as shown | How reached (desktop / phone) | Proof | Prod today | Web source | Server |
|---|---|---|---|---|---|---|
| H1 | HUD (see section 3) | Always, in game | WALKED `desktop-hud-player1-tracker-flags-waystation-afc-offline.jpg`, `phone-hud.jpg` | yes | `client-hud-v2/*`; `client-hud-v2.css`, `-compact*.css` | WS `INIT`, player/tile updates |
| S1 | "Manifest" | Top nav "Manifest" / bottom tab "Manifest" | WALKED `desktop-manifest.jpg`, `phone-manifest.jpg` | yes | `client-hud-v2-manifest.ts`; `client-hud-v2-screens.css` | WS `CHOOSE_TECH` |
| S2 | "Towns" | Nav "Towns" / tab "Towns" | WALKED `desktop-towns.jpg`, `phone-towns.jpg` | yes | `client-hud-v2-towns*.ts`; `-screens.css`, `-economy.css` | WS `SET_TOWN_FOCUS` |
| S3 | "AFC Upgrades" / "Campaign Loadout" | Nav "AFC" / tab "AFC" | WALKED `desktop-afc.jpg`, `phone-afc.jpg`, `phone-afc-upgrade-expanded.jpg` | yes | hosted legacy `#panel-domains` (`client-domain-*`, `client-dom-markup.ts`); `style.css`, `client-steampunk-panels-style.css` | WS `CHOOSE_DOMAIN` |
| S3b | Resource pick modal: "Clockwork Stipend" | S3 -> expand "Clockwork Stipend" -> "Install upgrade" | WALKED `phone-trickle-pick-modal.jpg` | yes | `.trickle-pick-overlay` (trickle pick modal module) | WS `CHOOSE_DOMAIN` with resource |
| S4 | "Diplomacy" (empire list) | Nav "Diplomacy" / tab "Diplomacy" | WALKED `desktop-diplomacy-list.jpg`, `phone-diplomacy-list.jpg` | yes | `client-hud-v2-diplomacy*.ts` | none |
| S5 | Diplomacy deal: "Deal with {House}" | S4 -> tap a met empire card; also rival token; also tile action "Diplomacy" | WALKED `desktop-diplomacy-deal.jpg` | yes | `client-hud-v2-diplomacy*.ts`, `client-diplomacy-trade/` | WS `ALLIANCE_*`, `TRUCE_*`, `RESOURCE_TRADE_*`, `DIPLOMACY_GIFT`, `FORCE_TRUCE` |
| S6 | Diplomacy messages | S5 -> "Messages" | WALKED `desktop-diplomacy-messages.jpg` | yes | `client-house-threads/` | WS `HOUSE_THREAD_*` |
| S7 | "The Duke's Seat" (Ranks) | Nav "Ranks" / tab "Ranks"; also "Victory race" chip | WALKED `desktop-ranks.jpg`, `phone-ranks.jpg` | yes | `client-hud-v2-ranks*.ts` | leaderboard / victory updates over WS |
| S8 | "Chronicle" (drawer on desktop, half sheet on phone) | Nav "Chronicle" / tab "Chronicle"; auto-opens on login when there is news | WALKED `desktop-chronicle-yours.jpg`, `-ahead.jpg`, `-world.jpg`, `-updates.jpg`, `phone-chronicle-sheet-and-afc-placement-bar.jpg` | yes | `client-hud-v2-chronicle*.ts`, data from `client-activity-dashboard/*` and `client-changelog/` | activity feed over WS |
| S8b | Chronicle "Show" viewer bar | S8 -> "Show" on a row. Desktop: camera pans, drawer stays. Phone: sheet closes, bar appears | WALKED `desktop-chronicle-show-row.jpg`, `phone-chronicle-show-viewer-bar-and-toast.jpg` | yes | `client-hud-v2-chronicle*.ts`, `-compact*.ts` | none |
| S9 | "Your Empire" (own profile) | Crest button (first nav item) / first tab | WALKED `desktop-profile-self.jpg`, `-scrolled.jpg`, `phone-profile-self.jpg` | yes | `client-hud-v2-profile*.ts`; `client-hud-v2-profile.css` | profile data over WS; share needs `{api}` token |
| S10 | "Profile" (other empire) | S5 -> "Profile ▸"; Ranks rows; tile action | WALKED `desktop-profile-other.jpg` | yes | same | same |
| S11 | Town screen: "{Town name}" | Tap own town tile, or S2 row | WALKED `desktop-town-screen.jpg`, `-focus-open.jpg`, `phone-town-screen.jpg` | yes | `client-hud-v2-town*.ts`, `-build-list.ts`; `-town-battle.css`, `-town-focus.css` | WS `SET_TOWN_FOCUS`, build commands, `RUSH_BUY`, `CANCEL_STRUCTURE_BUILD` |
| S12 | Battle screen ("ASSAULT" / "BATTLE IN PROGRESS" / "RESOLVED") | Tap an enemy tile you can attack -> "Launch Attack"; also from combat rows | CODE-ONLY (no enemy in reach locally) | yes | `client-hud-v2-battle*.ts`; `-town-battle.css` | attack commands, combat result events |

### 1c. Panels, dialogs, sheets

| id | Name as shown | How reached | Proof | Prod today | Web source | Server |
|---|---|---|---|---|---|---|
| P1 | "Economy" | Tap Coin or Food chip | WALKED `desktop-panel-economy-and-rally-link.jpg`, `phone-panel-economy.jpg` | yes | hosted legacy side-panel section (`client-dom-markup.ts`, economy html modules); `client-hud-v2-economy.css` | none |
| P2 | "Empire Integrity" | Tap Integrity chip | WALKED `desktop-panel-integrity.jpg` | yes | hosted legacy section (defensibility/integrity html) | none |
| P3 | "Manpower" | Tap manpower orb | WALKED `desktop-panel-manpower.jpg`, `phone-panel-manpower.jpg` | yes | hosted legacy section | none |
| P4 | "Settings" hub and 5 pages | Gear / sliders icon in top bar; Esc with nothing open | WALKED `desktop-settings-hub.jpg`, `-account.jpg`, `-gameplay.jpg`, `-gameplay-scrolled.jpg`, `-notifications.jpg`, `-diagnostics.jpg`, `-credits.jpg`, `phone-settings-hub.jpg` | yes | `client-hud/client-hud-settings-panel.ts`, `client-hud-debug.ts`, `client-email-notifications`, `client-renderer-switch` | WS `SET_AUTO_SETTLE_PREFS`; email prefs HTTP |
| P5 | "Update your empire" | P4 Account -> "Edit Name, Colour & Crest"; S9 -> "EDIT CREST" | WALKED `desktop-profile-edit-overlay.jpg` | yes | `client-hud/client-hud-profile-edit-overlay.ts` | WS `SET_PROFILE` |
| P6 | "Report a Bug" | P4 Diagnostics -> "Report Bug"; A5 after 8 s; A6 | WALKED `desktop-bug-report-dialog.jpg` | yes | bug report dialog module | POST `/api/bug-reports` |
| P7 | "Suggest an Improvement" | P4 Diagnostics -> "Suggest Improvement" | WALKED `desktop-suggest-improvement-dialog.jpg` | yes | same | POST `/api/suggestions` |
| P8 | "Rally link" card | P4 -> "Invite friends" (URL becomes `/rally/new`) | WALKED partly (signed-out copy only) `desktop-panel-economy-and-rally-link.jpg` | yes | `client-rally-links/` | POST `{api}/rally/links` |
| P9 | "Delete your account" dialog | P4 Account -> "Delete account" | CODE-ONLY (not opened by instruction) | yes | `client-account-deletion/` | `{api}/account/deletion` |
| P10 | Photo mode | P4 -> "Photo mode"; lens menu -> "Photo mode"; Ctrl+P | CODE-ONLY (not entered) | yes | photo mode in `client-hud/` | none |
| P11 | Admin settings section | P4 hub, only for admins (`player.canToggleFog`) | CODE-ONLY | only for admin accounts | `client-hud/client-hud-admin-settings.ts` | WS `REQUEST_REVEAL_MAP`, `SET_FOG_DISABLED` |
| P12 | Cosmetics card in Settings | P4, only if the account owns a paid cosmetic | CODE-ONLY | only when the shop has sold something; shop is off in prod, so effectively no | `client-cosmetics` | WS `SET_COSMETIC` |

### 1d. Tile selection

| id | Name as shown | How reached | Proof | Prod today | Web source | Server |
|---|---|---|---|---|---|---|
| T1 | Tile bar (desktop bottom bar; phone bottom sheet that replaces the tab bar) | Tap any tile | WALKED variants: neutral `desktop-tile-neutral-land-and-confirm-pill.jpg`, unexplored `desktop-tile-unexplored.jpg`, own frontier `desktop-tile-own-frontier.jpg`, `phone-tile-sheet-own-frontier.jpg`, own town with flag `desktop-tile-own-town-flag-menu.jpg`. Sea and hills seen, no separate file. CODE-ONLY variants: fogged, mountain, ally, insurgent, enemy, dock, AFC tile, monuments | yes | `client-hud-v2-tile-dock.ts`, `-action-bar.ts`, `-tile-facts.ts`, `-tile-views.ts`; logic `client-tile-action-logic.ts:190`, `client-action-flow.ts:1307` | expand, garrison, build, attack commands |
| T2 | "Build" sidebar / full sheet | T1 -> "Build ▸" | WALKED `desktop-tile-build-sidebar.jpg`, `phone-build-sheet.jpg` | yes | `client-hud-v2-build-list.ts` | build commands |
| T3 | "Aether" sidebar | T1 -> "Aether ▸" | WALKED `desktop-tile-aether-sidebar.jpg` | yes | `client-hud-v2-aether-list.ts` | ability commands |
| T4 | "Combat reports" sidebar | Flag tile -> "Combat reports ▸" | WALKED `desktop-tile-combat-reports.jpg` | yes | `client-hud-v2-tile-views.ts` | none |
| T5 | Tap confirm pill (floating next to the tile) | Desktop only, tap a tile with a default action | WALKED `desktop-tile-neutral-land-and-confirm-pill.jpg` | yes (desktop only) | `client-tap-confirm-button` | expand/attack command |
| T6 | Confirm card ("Abandon this tile?", "Stage Muster?" and others) | Tile actions that need a yes | WALKED `desktop-confirm-abandon-territory.jpg`, `desktop-confirm-stage-muster.jpg` | yes | `client-break-pact-sheet` (`showBreakPactSheet`), class `effort-confirm-card break-pact-card` | per action |
| T7 | "Garrison Many" bar | Own frontier -> "Garrison Many…" | WALKED `desktop-garrison-many.jpg` | yes | garrison-many module in tile flow | garrison commands |
| T8 | Muster orders sheet: "Orders · flag (x, y)" | Flag tile -> Flag menu -> "Orders" | WALKED `desktop-muster-orders-sheet.jpg` | yes | `muster-orders-card` module | muster order command |
| T9 | March targeting banner | Flag menu -> "Attack…" | WALKED `desktop-march-targeting-banner.jpg` | yes | `#march-targeting-hint` | muster attack command |
| T10 | Attack effort sheet | Enemy tile -> "Launch Attack" | CODE-ONLY (no enemy) | yes | `client-effort-confirm-sheet`, `client-launch-attack-effort.ts` | attack command |
| T11 | Multi-select: "Tile Selection" | Desktop only, shift+drag | CODE-ONLY | yes (desktop only) | selection module in `client-action-flow.ts` | batch garrison/attack |
| T12 | AFC call-down placement bar | AFC recovery -> "Choose landing site"; Build -> "Call down replacement AFC" | WALKED `phone-chronicle-sheet-and-afc-placement-bar.jpg` | yes | `#placement-overlay` | AFC call-down command |

### 1e. Overlays, cards, toasts

| id | Name as shown | How reached | Proof | Prod today | Web source | Server |
|---|---|---|---|---|---|---|
| O1 | Tracker ("Needs you", "DEV SLOTS", "Flags") | Always on desktop; folded line on phone | WALKED `desktop-hud-player1-needs-you-afc-upgrade-ready.jpg`, `phone-tracker-unfolded.jpg` | yes | `client-hud-v2-tracker.ts`, `-next-step.ts`, `-food-shortage.ts` | none |
| O2 | Lens menu and resource legend | Lens button by the minimap | WALKED `desktop-lens-menu-and-tutorial-guide.jpg`, `desktop-lens-resources-legend.jpg` | yes | `client-hud-v2-overlays.ts` | none |
| O3 | "Map" overview and "World" map | Phone: lens button -> "Map" sheet -> "World". Desktop: click minimap expands world map | WALKED `phone-map-overview.jpg`, `phone-world-map.jpg` | yes | `client-minimap/`, `client-world-map/` | none |
| O4 | Tutorial guide card: "Guide · {chapter}" | Automatic for every player each season until finished or skipped; relaunch with "?n/17" button or Settings -> "Restart guide" | WALKED `desktop-lens-menu-and-tutorial-guide.jpg` | yes | `client-tutorial-guide/tutorial-guide-steps.ts:118` | none |
| O5 | Capture card toast ("Action failed", "Research", ...) | Any rejected or notable action; 12 s | WALKED `desktop-hud-ai3-action-failed-toast.jpg`, `phone-chronicle-show-viewer-bar-and-toast.jpg` | yes | capture card module | WS `ERROR`, command rejections |
| O6 | AFC recovery: pill "AFC offline" and modal "Your last AFC has been lost" | When the last AFC is lost | WALKED `desktop-afc-recovery-modal.jpg`, `phone-afc-recovery-modal.jpg` | yes | `#afc-recovery-ui`, AFC recovery module | call-down command, `REDEPLOY_HOUSE` |
| O7 | Waystation toast and card "WAYSTATION ACTIVATED" | Own a waystation tile with a reward | WALKED `desktop-hud-player1-tracker-flags-waystation-afc-offline.jpg`, `desktop-card-waystation-activated.jpg` | yes | `client-map-screen-overlays`, `#waystation-activation-overlay` | waystation activate command |
| O8 | Town nameplates and other map DOM labels | Always over the map | WALKED (in HUD shots) | yes | `client-map-screen-overlays` | none |
| O9 | Offer dock ("Accept", "Counter", "Decline") | Another empire sends an offer | CODE-ONLY | yes | `client-diplomacy-offer-dock` | WS `*_REQUEST` events |
| O10 | AI envoy card: "First contact" | First meeting with an AI empire | CODE-ONLY | yes | fullscreen card queue | diplomacy events |
| O11 | Fullscreen cards: town captured, unlock celebration ("Nice"), occupation survey ("Town survey completed", "Got it") | Matching events | CODE-ONLY | yes | fullscreen card queue modules | event stream |
| O12 | Persistent alerts, battle warning banner, siege strike announcement | Being attacked / siege events | CODE-ONLY | yes | alert modules in `client-hud/` | combat events |
| O13 | Relic dialog, salvage sheet | Tap relic site / salvage-ready tile | CODE-ONLY | yes | relic and salvage modules | relic/salvage commands |
| O14 | Discovery tip pins ("!") and hint callouts, integrity drop tip | First time a thing is met, with "Show Hints" on | CODE-ONLY (none fired in walk) | yes | `client-hud-v2-hints.ts`, hud-explain | none |
| O15 | Respawn overlay: "Your empire fell" / "New start" / "Empire recovery notice" | After elimination and respawn | CODE-ONLY | yes | `client-respawn-overlay.ts`, `client-respawn-notice/`, `client-respawn-report.ts` | respawn events |
| O16 | Landing wait card: "Your empire fell" + "Redeploy" | `houseLandless` | CODE-ONLY | yes | `client-landing-wait/` | WS `REDEPLOY_HOUSE` |
| O17 | Season-end overlay: "Sector Contest Concluded" | `seasonWinner && !seasonEndDismissed` | CODE-ONLY | yes (once per contest) | `client-season-end-overlay.ts`, `client-season-end-overlay/`, `client-season-end-score-graph.ts` | WS `SEASON_WINNER_CROWNED`, `START_NEW_SEASON`, `SEASON_START_VOTE_UPDATE`, `SEASON_ROLLOVER_READY`, `SEASON_ROLLOVER` |
| O18 | Last Contest Recap | `?recap=last` or link after rollover | CODE-ONLY | yes | `client-last-contest-recap.ts` | GET `{api}/seasons/last-recap` |
| O19 | Charge reward overlay ("Collect", "Continue", "Skip") | House Charge fulfilled at contest end | CODE-ONLY | yes | `client-charge-reward` | charge events |
| O20 | Renderer prompts: "3D is running slow on this device", "3D map unavailable — showing the 2D map" | Slow or failed 3D | CODE-ONLY | yes | `client-renderer-switch` | none |
| O21 | Galaxy overlay (launcher "✧") | Only accounts with outposts or stipends and no planets | CODE-ONLY | only for those accounts (count unknown) | `client-galaxy-view/` | GET `{api}/hq/galaxy/me` |
| O22 | Space View with Duke, Senate, fleet, action cards (launcher "✦" / "⌂") | Only planet owners (past contest winners) | CODE-ONLY; inner UI not enumerated | only for planet owners (count unknown) | `client-space-view/`, `client-space-cards/`, `client-duke-panel`, `client-senate-panel`, `client-fleet-panel/client-fleet-panel-html.ts` | `{api}/hq/*` |
| O23 | Scout drone HUD: plan dock ("✕", drone "N/8", "↶", "Tap fog" / "Go" / "Add" + flight time, note "Stop moved · range limit from your nearest AFC", or "· range limit" on a later leg), flight pill (drone + "3m 04s"; offer "Explore 8/8", empty "Explore next in 3h 58m") and landing report card (find chips "Tiles", "Towns", "Dock", "Tower", resources, "Empire", "Insurgents", "Nothing new", "⟲ Turned back · <name> border", "✕") | Tap fog (or the "Explore" pill) with an active AFC to plan, "Go" to launch; the pill shows while the drone flies; the card for 90 s after it lands. Tile Explore row sends EXPLORE straight off | CODE-ONLY (no local account has an AFC: server answers `SCOUT_NO_AFC`) | yes | `client-hud-targeting-overlay.ts` (`renderScoutDroneHud`), `client-scout-drone/` (`-hud`, `-dock`, `-plan`, `-picking`, `-state`, `-icons`, `-find-labels`, `-find-places`, `-explore-action`, `explore-offer-window`) | WS `SCOUT_DRONE` in; `EXPLORE {x, y, waypoints}`, `SCOUT_REPORT_SEEN {id}` out |

### 1f. Separate pages

| id | Name | How reached | Proof | Prod today | Source | Server |
|---|---|---|---|---|---|---|
| X1 | Standalone account deletion page | `/delete-account.html` | CODE-ONLY | yes | `packages/client/delete-account.html`, `client-account-deletion/client-account-deletion-page.ts` | `{api}/account/deletion` |
| X2 | Public House page | `/house.html?h=` or `/h/:code` | CODE-ONLY | yes | `packages/client/house.html`, `client-public-house/` | public house HTTP |
| X3 | Legal pages | Links on A1 and in Settings | CODE-ONLY | yes | `packages/client/public/terms.html`, `privacy.html`, `support.html`, `legal.css` | none |
| X4 | Admin app | `/admin` | CODE-ONLY | admins only | `packages/client/admin.html`, `packages/client/admin-app/` | admin routes |
| X5 | Native update prompt, Apple sign-in, password fields | Native wrappers only | CODE-ONLY | native only | `client-native/`, `client-native-update/` | store / Firebase |

---

## 2. Screen detail

### A1 Title
Order: eyebrow "A month-long Sector Contest" | h1 "Border Empires" | "Land your AFC on a frontier planet and grow your House from a single AFC to a multiplanetary dukedom and lead the rebellion against the Court." | three points: "DEVELOP" "Build an economy that keeps working while you're away." / "DEFEND" "Hold your borders against a hundred rival Houses." / "NEGOTIATE" "Swear fealty, demand it, or gang up on the leader." | gold button "Play now" | "Free to play. No sign-up needed." | outline button "Sign in or create an account" | "By continuing, you agree to our Terms of Service and Privacy Policy" (links `/terms.html`, `/privacy.html`).
Background: blurred live-looking map with town nameplates. Desktop: points in a row of three. Phone: points stacked.

### A2 Sign-in step (hidden DOM in A1)
"Back" | "Sign in to your empire" | "Choose your preferred method" | "Play now" | divider "Or sign in" | "Continue with Google" | "Continue with Apple" (iOS native only) | "Continue with Twitch" | "Continue with Discord" | divider "Or" | email input placeholder "your@email.com" | "Continue with Email" | "No password needed. We'll send you a secure link." | debug line `#auth-debug-route` ("Backend gateway • WS ... • Host ...", hidden in normal use).
Native-only hidden controls: inputs "Display name", "Password", buttons "Log In", "Create Account", "Forgot password?".

### A3 Email sent
"Check your email" | "We've sent a magic link to {email}" | "Try a different email".

### A4 Profile setup
"Found your first standard." | "Choose the name and color other empires will remember." | input placeholder "Display name" with counter "0/24" | "Nation color" with 6 swatches + "Custom" | "Enter the map" | "One last step before the campaign begins."
States: busy "Preparing your banner..."; name taken "That name is already taken. Try: {suggestion}".

### A5 Busy modal
Eyebrow "Securing session". Titles/copy in order of a login: "Securing session" / "Checking your saved session..."; "Verifying identity..." / "Your Google session is being verified. (1s elapsed)"; "Downloading your world..."; "Building your map..."; then map prep lines "Setting up graphics...", "Shaping the land...", "Placing towns and structures...", "Preparing shaders...", "Drawing your map..." with "Step k of 5. About Ns left."
Extras: lore quote with attribution "— Duke Alvra Sable, The Sable Recollections"; login queue position text; "Report bug" after 8 s; "Retry" after 60 s; season-full message with "Join the waitlist for the next Sector Contest"; deploy wait with countdown.

### A6 Map loading / reconnect
Titles: "Server update in progress", "Realtime simulation unavailable", "Disconnected from server", "Connecting to server...", "Map sync stalled", "Syncing empire...", "Loading nearby land...", "Loading world...". Buttons: "Retry now", "Reload", "Report bug".

### A7 Join-season overlay
- Join card: "Sector open"; primary button one of "Land now" / "Land with a reserved place" / "This sector is full" / "Joining... setting up your empire"; "Wait for the next contest"; list "Sector Contests now".
- Pending lobby: "Beta Sector Contest", "Sector Contest starts soon", countdown, roster, "Join the Discord", "Bring a friend →".
- Closed: "No landing site left".
- Waiting view: "Waiting for the next contest", tabs "Sectors" / "Standings".
- Account footer; reopen button on the map "Join this Sector Contest".

### S1 Manifest
Header: "Manifest" | "Research · paid in coin" | "◁ Map" with "Esc" | "Next 40 Coin · 1 / 42".
Grid: columns are tiers I to V with headers "AFC I ✓ · 6", "Opens AFC II · 13", "· 11", "· 3", "· 9". Rows are lanes "Economy", "Manpower", "War", "Aether" (each collapsible). Node = tag (CREW / MOD / CHTR / DOSS) + name + icons of what it unlocks + ✓ when commissioned. Connector lines between prerequisites.
Nodes seen (42): Hyperfeed Seedstock, Industrial Tooling, Titanium Forge, Umbrite Rigging, Reserve Custody Cadre, Aether Resonance Core, Prospector Crew, Hydroworks Engineering Crew, Incubation Corps, Umbrite Synthesis, Trade Circuit Charter, Imperial Tender Warrant, Bastion Master-Die, Siege Lens Foundry, Hive Mind Module I, Hive Mind Module II, Titanium Synthesis, Tuned Separation Process, Provincial Stewardship Corps, Dread Tower Cadre, Thunderplate Induction, Census Office, Neural Assembly Core, Reserve Lattice, Ancillary Control Core, Population Registry, Titanium Levy, Counterphase Core, Transposition Array, Aetherward Coil, Geoform Engine, Augury Office, Tideway Lattice, Stratospheric Dockyard, Resonance Grid, Catalyst Fabricator, Imperial Exchange, Sovereign Siege Engine, Aegis Dome, Astral Dock, Matterwright Retort, Frontier Export Charter.
Legend: "Commissioned" / "Available" / "Locked".
Detail card (desktop right, phone bottom): title e.g. "Industrial Tooling Module" | "AFC Module · Economy · Tier I" | unlock chips "Manufactory", "Reclamation Works" | "Manufactory: build from a town's Build tab" | "Reclamation Works: build on a garrisoned precursor salvage tile" | "No requirements" | when poor "Need 39 more Coin · +10.0/day" | "Next after this: 70 Coin" | button "Commission · 40 Coin".
Phone: lanes scroll sideways; detail card pinned above the tab bar.

### S2 Towns
"Towns" | "Food, growth and buildings" | "1 town". Sortable columns "Town", "Coin/day ▼", "MP", "Pop", "Growth", "Slots", "Focus" (phone drops Slots and puts the focus icons on a second line). Row: "Silrest Bower" / "Settlement" | "10.0" | "50 /refill" | "1,034 / 10,000" | "+1.6 /min" | "—" | four focus icon buttons with titles "Balanced (active): Baseline: no bonus, no cost", "Growth (tap to preview): Growth +20% · MP −10% · Coin −10%", "Levy (tap to preview): MP +20% · Coin −10% · Growth −10%", "Commerce (tap to preview): Coin +20% · MP −10% · Growth −10%". Row tap opens S11.

### S3 AFC Upgrades
"AFC Upgrades" | "Your landing base · upgrades for coin". Panel "Campaign Loadout" | "0 of 5 upgrades installed" | badge "None ready" or "1 ready" | "Scout drone · 8/8" | "Upgrade I · Choose one" then expandable cards (＋/−):
- "Frontier Doctrine" "Garrison speed +50% | Development slots +1"
- "Dwarf Kingdom" "Fort build speed +50% | First 3 Forts need no TITANIUM slot"
- "Dewildernisation" "Attack vs Insurgents +50%"
- "Mercantile Charter" "First 3 towns growth +25% | First 3 towns coin +50%"
- "Clockwork Stipend" "Pick one on confirm: +1 free slot of chosen resource"
Expanded card: title, summary, long text ("Imperial machinery allocates dedicated logistics slots for one chosen resource (titanium, umbrite, or crystal), regardless of the map."), "Coin 40", button "Install upgrade" (busy "Installing..." with "Confirming the current installation..."), "One choice per tier. Installing closes the other choices at this tier for this campaign."
Nav badge "1" on AFC and tracker line "AFC upgrade ready" when one can be afforded.

### S3b Resource pick modal
"Clockwork Stipend" | "Pick one resource. The chosen resource will grant a free logistics slot — this choice is locked the moment you confirm a domain." | "TITANIUM +1 slot" "Forge & fort upkeep" | "UMBRITE +1 slot" "Outpost upkeep & army logistics" | "CRYSTAL +1 slot" "Research, Aether Towers" | "Cancel". Cancel gives toast "Research" / "Domain pick cancelled — no resource selected."

### S4 Diplomacy list
"Diplomacy" | "Fealty and truces". Section "Empires you've met · 1" (empty: "No empires met yet"). Section "Not met yet · 20" | "Find their land to meet them". Card: crest, house name, "MET" or "NOT MET", "1 garrisoned tile", green dot (online/AI active). Desktop grid is wide; phone is 3 per row.

### S5 Diplomacy deal
Sub-nav: "◁ All empires" | "House Cinderfell" | "1 garrisoned tile · you have 15" | "Messages" | "Profile ▸".
Head: "DIPLOMACY" | "Deal with House Cinderfell" | "Right now: Cautious. ..." | "By nature: Merchant · Cheaper truces, gifts go further" | reason chips e.g. "+5 Our borders don't meet".
Left column "Yours": TREATIES "Truce 12h", "Truce 24h", "Swear fealty", "Demand fealty"; GOODS "Coin" "You have 1"; "RESOURCE SUPPLY SLOTS · 7 DAYS FROM ACCEPTANCE" rows e.g. "Food 5 spare".
Middle "In this deal": empty "Nothing in the deal yet." | "Pick a truce, Swear fealty or Demand fealty, or add goods from either side." | message input placeholder "Optional" | "Suggest gift" | "Send offer" | "Cancel".
Right column "House Cinderfell's": "Coin" "Has 1"; Food, Titanium, Crystal, Umbrite, Sedative biota, Precursor salvage each "0 spare".
Below: "Supply agreements in use: 1/16" | "Active agreements" | "Delivering · 6d 23h left · Ends {date}" | "You supply: 1 FOOD" | "You receive: none" | "Binding: only war between you ends it early."

### S6 Messages
Sub-nav shows "◁ Deal". Buttons "Report", "Block". Message bubbles, system lines ("You offered a resource trade"). Input placeholder "Message", "Send". Footer "No abuse or harassment. Report or block a House that breaks this. Terms".

### S7 The Duke's Seat
"The Duke's Seat" | "Victory race" | banner "Hold any path past the line for 24h". Axis "Start" ... "Win line". Five path tracks, each with crest tokens placed by progress, "{House} leads", "{n}/{target}", "You · {n}/{target}":
- "Town Control" "Need 202 towns"
- "Economic Ascendancy" "Need 55% of world gross coin income and at least 1,000 gross coin/day"
- "Resource Monopoly" "Need 80% control of one resource type"
- "Maritime Supremacy" "Need 28 garrisoned docks (55% of world docks)"
- "Diplomatic Dominance" "Need 63,502 realm-controlled land tiles (66%) and be the realm's top liege"
Desktop side column: "Your closest path" | "Economic Ascendancy" | "1%"; "Standings" "power score" rows 1 to 10 with "You" marked. Phone: tracks are vertical stacks, side column moves below.

### S8 Chronicle
Head: "Chronicle" | "What happened · game updates" | "Esc" "✕". Tabs "YOURS", "AHEAD", "WORLD", "UPDATES" (unread badge, e.g. 57).
- YOURS: "Since you last looked" ("You were away 3d 3h" after a longer absence) / "Gained 21 tiles."; "YOUR RESULTS SINCE YOU LAST LOOKED"; group headers "TODAY"; rows "09:09 ▲ +2 tiles claimed (368, 160)" with "Show"; "Last 24 hours" chips "claimed", "lost", "towns lost", "built". Empty: "No activity in the last 24 hours".
- AHEAD: "WORTH DOING NOW" rows: "+2,570 manpower bonus" / "Refill resumes below 150" / "Manpower ›"; "Your development slots are idle" / "No build or garrison waiting: start one" / "Towns ›". "YOUR CHARGES" (once dealt): each kept charge with its progress / "Charges ›". Empty queue: "Nothing is underway. Queue a build or an expansion before you go, and it will be here."
- WORLD: "This Sector Contest" | "You #10"; top-5 chips; stories "Fastest Expansion", "Fiercest Fighting".
- UPDATES: date groups ("DEC 14") with expandable entries (▸/▾). Source: `client-changelog/client-changelog-data.ts`.
Phone viewer bar after "Show": "‹" | "+2 tiles claimed (368, 160)" "2 of 5" | "›" | "LIST" | "✕".

### S9 Your Empire
"Your Empire" | "Stats · House Charges". Hero: crest with "EDIT CREST" | name | "YOUR EMPIRE" | "#1" "RANK" | "SHARE PROFILE".
"HOUSE CHARGES": "Your House's sealed charges arrive once your AFC has landed."
"HOUSE CHARGES" once dealt: "Manage charges" (opens S-Charges, glows 6 s after its note), "Secret goals near your landing · hold them at season end", each kept charge with "Held since Wed 21:29" / "Broken ..." / "Not held", "You can still change which 2 you keep." Built: `hud_screen_profile.gd` + `charge_manage.gd`.

### S-Charges House Charges
Built as `hud_screen_charges.gd` (a bare screen: desktop = dimmed map, 1040 px hand, title + "?" + "Close", top bar hidden by `Hud.CHROME_HIDE`; phone = side-panel sheet). "House Charges" + "?" (help popover), the Keep popover ("Keep 2 of 7, until ..." hint + "Keep these 2") or the "Charges kept. Find them in your profile." tip, the deck of cards (`charge_card.gd`: title bar + pips, emblem, kind + "Rare · +2 Domain", objective, progress, hint, held status, the House letter, "TAP TO KEEP"/"KEPT" + "Show on map"). Bubble (`charge_bubble.gd`): "Your House has handed you N sealed charges. Keep K." "See charges ›", docked "x/K held", "Showing: <title>" "‹ Back to cards", crest note "You can find your charges again here". State `charge_state.gd`, words `charge_text.gd`, `charge_letters.gd`. Test: `--charges-test=<json> [--charges-open | --charges-focus=<id prefix>]` (local server only pushes HOUSE_CHARGES after an AFC lands).
"THIS SECTOR CONTEST" tiles: SCORE (15; "Tiles 1 · Coin 6.0 · Manifests 8"; "Frontier scores once garrisoned"), GARRISONED TILES, NET COIN / DAY, MANIFESTS, MANPOWER CAP, ATTACK, DEFENSE.
ATTACK and DEFENSE panels: "Base" / "Total" / "No bonuses yet"; footnote "Forts, siege, terrain, effort and a rival lacking a weapons factory count per battle."
CAREER rows; "? How rating works". TROPHIES "No Sector Contest wins yet". GALACTIC HOLDINGS "None". PACTS "None". CHARGE CARDS "No charge cards yet. Fulfil a House Charge and hold it until a Sector Contest is decided to earn one."

### S10 Profile (other)
"Profile" | "◁ Diplomacy" "Esc". "House Cinderfell" | "NO PACT" | "#9" "RANK" | "DIPLOMACY ▸" | "LAND NOT ON YOUR MAP YET". Shows GROSS COIN / DAY in place of net; no attack/defense panels.

### S11 Town screen
Left (phone: top): "◁" {name} "▷" (previous/next town) | "Settlement · Standard Town" | "Growth to Town" "1,034 / 10,000" bar | "Town in ~3.9d" "+1.59/m" | tiles: COIN "+10/day" "Fed"; MANPOWER CAP "+150" "Base town · +50 per refill"; FOOD UPKEEP "0 slots"; BUILD PLOTS "—" "Grow to a Town for a support ring".
"TOWN FOCUS" collapsed: "Balanced" "Baseline: no bonus, no cost". Expanded: "Next refill 1h 49m"; options "ACTIVE Balanced" "No change"; "Growth" "Growth +20% MP −10% Coin −10%"; "Levy" "MP +20% Coin −10% Growth −10%"; "Commerce" "Coin +20% MP −10% Growth −10%"; preview row "COIN 10/day | MP 50/refill | TOWN IN ~4.0d"; "Tap a focus to preview it"; "Confirm locks it until your next refill"; "All towns vs Balanced ±0 MP/refill · ±0 Coin/day".
"Town bonuses": "Standard Town" "No terrain bonus".
Right (phone: below): "Build" | "{town} (x, y)" | tabs with counts, e.g. "Military · 5", "Town Support · 4", "Infrastructure · 5", "Monuments · 6" (with no AFC only "Military · 1", "Infrastructure · 2").
- Military: "Fortify" ("Fortify this tile — pick a tier. A Palisade (1.35x) needs no tech; Forts (2.5x and up) stop failed attacks from costing the origin tile."), "Build Sky Dock" ("Requires Stratospheric Dockyard Module →"), "Build Resonance Grid", "Build Aether Tower" ("Requires Aether Resonance Core →"), "Siege" ("Requires Umbrite Rigging Module →").
- Town Support: "Build Ancillary Depot", "Build Vivarium", "Build Titanium Weapons Factory", "Build Umbrite Weapons Factory".
- Infrastructure: "Build Relay Beacon" ("50 manpower • instant"), "Call down replacement AFC" ("Need 20 gold"), "Build Hydroworks", "Build Ambaric Transformer", "Build Ministry Hall".
- Monuments: "Build Imperial Exchange", "Sovereign Siege Engine", "Aegis Dome", "Astral Dock", "Census Directorate", "The Titanium Levy" (each "Place the final ... after finishing three parts." and "Requires ... Dossier →").
Disabled reasons seen: "Need a free FOOD slot", "Call down a new AFC to continue construction".
Bottom bar: "Raise flag" (or, with a flag: "Attack…", "Orders", "Disband Flag") | "◁ Map · Esc".
Not seen: a grown Town with support ring and build plots, running builds with countdown, rush-buy, cancel.

### S12 Battle screen (code)
Three states: preview "ASSAULT", live "BATTLE IN PROGRESS", result "RESOLVED". Needs an attackable enemy tile. Enumerate from `client-hud-v2-battle*.ts` before porting.

### P1 Economy
"Economy" | "Close". Coin block: "Coin" "51" "+10.0/day" | "EARNED" "Towns +10.0/day" (also "Other +0.1/day") | "UPKEEP" "None". Food block: "Food" "0 / 5 used" "5 free" | "FROM" "Fish sites ×2 +4" "Agrarian Works ×2 +2" "Committed exports −1" | "USED BY" "Nothing yet". Empty food: "None yet" / "Garrison a grain or fish site" with "Find on map".
"Trade commitments": "House Cinderfell · 6d 23h left" | "−1 FOOD slot" | "Ends 24/12/2026, 08:58:02" | "Review trade".
Desktop: right-docked panel. Phone: full sheet under the top bar.

### P2 Empire Integrity
"Empire Integrity" | "Compact garrisoned land · more coin and growth" | "EMPIRE INTEGRITY" "100%" | "+15% INCOME" | "Great shape: ..." | "Show weak tiles (1)" | expandable "What is an "open side"?" with rows "Your land", "Garrisoned", "Open sides", "Walls (water + mountain)", "Tile-to-tile borders" | "Where does the % come from?" with "Shape", "Too little garrisoned", "A perfect blob your size would have", "You score 100% if you stay at or below", "You actually have" | "How to make it better (3 tips)" | "Income & growth effect" with "Income effect +15%", "Growth effect +10%".

### P3 Manpower
"Manpower" | "Expand, garrison, build, attack · refills every 4h" | "MANPOWER" "2125/150" | "+50 per batch" | "BONUS · REFILL RESUMES BELOW 150" "+1,975" | "? How manpower works" | "CAP MODIFIERS" "Settlement +150" | "REGEN MODIFIERS (PER BATCH)" "Settlement +50" | "ACTIVE MUSTER FLAGS" row "(363, 158)" "150 / 150" "No target within range — retrying in 6s." "Drew 0 in 10m · full" (empty: "No active muster flags.").

### P4 Settings
Hub: "Settings" | "Close" | "Signed in as player-1." | cards "Account" "Name, empire colour and privacy"; "Gameplay" "Sound, hints, photo mode, auto-garrison, map renderer"; "Notifications" "Choose which notifications you receive"; "Diagnostics & Support" "Connection status, downloads, report a bug"; "Credits" "Who makes Border Empires" | buttons "Photo mode", "Invite friends", "Join the Discord", "Log Out". Desktop: centred dialog. Phone: full sheet.
- Account: "‹ Back" | "Account" | "Signed in as ..." | swatch + name | "Edit Name, Colour & Crest" | "Privacy policy" | "Support" | "Usage statistics (Google Analytics and our sign-up statistics): off" "Turn on" | "Delete account" "Permanent. This can't be undone."
- Gameplay: "Background Music" toggle + volume slider | "Show Hints" "Tips that explain new things the first time you meet them." "Restart guide" | "Photo Mode" "Hides the top bar, minimap and panels for a clean screenshot. Shortcut: Ctrl+P. Press Esc or the on-screen button to bring the HUD back." "Enter Photo Mode" | "Auto-garrison" "Spends manpower to garrison these tiles as soon as they're yours. Off means nothing garrisons until you click." groups: TOWNS "Towns & docks" "Also garrisons the plain tiles around a grown town."; FOOD "Farm", "Fish"; STRATEGIC RESOURCES "Titanium", "Umbrite", "Crystal"; LUXURY RESOURCES "Sedative biota", "Precursor salvage" | "Auto-improve" "Builds the resource's improvement on every garrisoned tile…" toggles "Farm / Hydrogarden", "Sedative biota / Cultivation Estate", "Precursor salvage / Reclamation Works" | "Map Renderer" "Currently: 3D map." "Switch to 2D map" "Switch to the lighter 2D map if the game runs slowly on this device. Switching reloads the page."
- Notifications: "Email Notifications" "Choose which gameplay emails Border Empires can send to your account's email address." checkboxes "Fealty Offers", "Oath Breaks", "Truce Offers", "Truce Ending", "Attacks", "Aether Purges", "Tower Hijacks", "New Sector Contest", "Manpower Full", "Empire Fell" (each with a one-line description).
- Diagnostics & Support: "Copy Debug Info" | rows "Backend", "Bridge", "Bootstrap", "Accept p95", "Season", "Runtime", "Snapshot", "Tiles · Msgs", "Client build", "Server build", "ws url", "Firebase", "UID", "Email", "Providers", "Player", "Render FPS", "Zoom" | "Download Disconnect History", "Report Bug", "Suggest Improvement".
- Credits: "Border Empires" | "Created by Benjamin Waye." | "Made by Waypoint Studios." | "Thanks to everyone who plays, reports bugs and shares ideas on the Discord."

### P5 Update your empire
"Update your empire" | "Once per Sector Contest." | "Name · 1 change left" input, hint "Blank keeps name" | "Nation color" "Colour · 1 change left" 6 swatches + "Custom" | "House crest" "Crest · 1 change left" "Shown to every House. Looks only." | crests "Letter", "Cog", "Anchor", "Tower", "Lighthouse", "Airship", "Spanners", "Gear-wing", "Key", "Compass", "Kraken", "Stag", "Hammer" | "Cancel" | "Save Changes".

### P6 / P7 Report and suggest
P6: "Report a Bug" | "×" | "Describe what went wrong. Recent client and server logs are attached automatically. Your description may be posted publicly in our issue tracker, so don't include personal details." | textarea placeholder "What happened? What did you expect?" | "0/1000" | "Cancel" | "Submit Report".
P7: "Suggest an Improvement" | "Share an idea to make the game better. ..." | placeholder "What would you like to see added or improved?" | "Cancel" | "Submit Suggestion".

### P8 Rally link card
Signed-out copy seen: "Rally link" | "Sign in, then this page will create your rally link." | "✕". The minted-link state needs a real token (code only).

### T1 Tile bar variants
Common: title "{TERRAIN or town name} (x, y)" | ownership subtitle | "✕" | primary gold button | secondary buttons | minor text actions | "Details ▾".
Ownership help text under the subtitle: "Unclaimed. Nobody owns it. Claim it to turn it into frontier." / "Frontier. Yours, but it has no real defense yet…" / "Garrisoned. Fully part of your empire…".
- Neutral land: "FOREST (206, 35)" | "Unclaimed" | gold "Build Relay Beacon" "80 m.p. (10 expand + 20 garrison + 50 build) • 12s total" | "Aether ▸" | minor "Expand To". Desktop also shows pill T5.
- Sea: "SEA (207, 28)" | "Open sea" | "Details ▾".
- Unexplored: "Unexplored" | "(198, 33)" | chip "Unexplored — terrain unknown" | gold "Explore" "8/8" | "Details ▾" ("This tile has not been explored yet.").
- Own frontier: "GRASSLAND (365, 160)" | "Your frontier" | "Stage Muster" | "Build ▸" | "Aether ▸" | minor "Build Relay Beacon" (disabled reason "Call down a new AFC to continue construction"), "Garrison", "Garrison Many…", "Abandon Territory" | checkbox "Garrison towns, docks and the tiles around them automatically from now on".
- Own town with flag: "Silrest Bower (363, 158)" | "Your garrisoned land" | facts "MUSTER 150 / 150 manpower", "ORDER Advance", "TOWN Settlement", "COIN 10.0/day" | status "No target within range — retrying in 9s. (150/150 staged)" | "Flag ▾ (Advance)" menu: "Attack…", "Orders (Advance)", "Disband Flag (Returns 150 MP)", "Combat reports ▸" | "Build ▸" | "Aether ▸" | "Details ▾". Tapping an own town also opens S11.
- Code-only variants and their actions (`client-tile-action-logic.ts:190`): fogged; mountain ("Remove Mountain"); own AFC rows, "Survey Sweep", monuments, toggles, upgrades, "Remove", "Upgrade Settlement to Town"; Fortify tiers "Palisade", "Fort", "Titanium Bastion", "Thunder Bastion"; Siege tiers "Siege Battery", "Siege Tower", "Dread Tower"; dock "Cross the sea"; ally; insurgent; enemy ("Launch Attack", "Attack Connected Region (N)", "Diplomacy", "Reveal Empire", "Reveal Empire Stats", "Siphon", "Break Truce").
Phone: same content as a bottom sheet that covers the tab bar; no T5 pill.

### T2 to T12
- T2 Build: "Build" | "(x, y)" | "✕" | tabs with counts | rows = icon, name, description, cost line or disabled reason. Phone: full-height sheet.
- T3 Aether: "Aether" | "(206, 35)" | "✕" | row "Aether Wall" "Free • 20m duration • up to 3 borders • 1 tower shot".
- T4 Combat reports: "Combat reports (363, 158)" | "No combat reports yet. This flag's battles will appear here when they resolve."
- T5 pill: "Expand To" | "2 expand — 20 manpower (10 per tile), ~23s".
- T6 confirm cards: "Abandon this tile?" | "Gives up (365, 160)." | "• The tile goes neutral. Finished buildings go to whoever claims it next; Siege Batteries, Relay Beacons and unfinished builds are lost." "• Ground cut off from your empire by this can be lost with it." "• This can't be undone." | "Cancel" | "Abandon". And "Stage Muster?" | "Raises a muster flag on (365, 160)." | "• Moves up to 150 manpower from your pool onto this tile over time." "• Disband Flag returns it to your pool." "• Tap the flag, then Attack… or Orders to fight with it." | "Cancel" | "Stage Muster". Same card is used for remove, pact break, supply trade and waypoint confirms (code).
- T7: "Garrison Many" | "1 selected · 20 manpower" | "Tap tiles to select or deselect." | "Confirm" | "Cancel".
- T8: "Orders · flag (363, 158)" | status line | options "Stay", "Hold the border", "Clear nearby", "Take towns", "Inflict losses" | description | "EFFORT PER ATTACK" "Normal 60 MP" / "Extra 90 MP" / "Double 120 MP" | info text | "SPEND" slider "Up to 100 MP" | "Cancel" | "Set orders".
- T9: "Tap the tile the flag at (363, 158) should march to (up to 30 tiles)" | "Cancel".
- T11 (code): "Tile Selection", "Garrison (N)", "Launch Attack (N)".
- T12: "Call down AFC · 20 gold · choose a tile, then confirm" | "Cancel" | "Confirm".

### O4 Tutorial guide
Card: "Guide · A foothold" | "Tap a marked food tile, then Expand To (0/4 slots)" | "Expand To takes the land on the way to it." | "Look for Grain, Fish" | progress "9/17" | "Show me" | "Skip" | "Skip guide" | minimise. Launcher when minimised: "?7/17", title "Open guide (7 of 17 done, 10 left)".
Step titles from code: "Drag the map to look around", "Zoom in and out (scroll or pinch)", "Tap (the marked) unexplored ground, then Explore and Go", take a town, take food, reach a beacon, "Tap your manpower gauge", "Open Manifests", "Commission the Industrial Tooling Module", "Open AFC and install the Founding Concession", food slot build, first build, diplomacy steps, "Open the Chronicle", "Pick how to finish the guide" with "First battle" / "Grow your town", end "That's the basics." Buttons across steps: "Skip guide", "Minimise guide", "Show me", "Finish", "Later", "Close".

### O5 to O7
- O5 toast: title + body + "✕" + timer bar. Seen: "Action failed" / "An operational AFC is required to continue construction. Call down a replacement or garrison your captured AFC."; "Research" / "Domain pick cancelled — no resource selected." Other titles in code: "Action blocked", "Insufficient coin".
- O6 pill: "AFC offline" | "Requires 20 gold". Modal: "HOUSE RECOVERY · FABRICATION OFFLINE" | "Your last AFC has been lost" | "Call down a new AFC to continue construction." | "Until it lands, your AFC provides no gold or manpower. Your surviving forces and other holdings remain operational." | "Replacement cost" "20 gold" | "Delivery time" "60 seconds" | when poor "Requires 20 gold. Earn income from surviving holdings, continue fighting, or withdraw and redeploy." | "Choose landing site" | "Continue fighting" | "Withdraw and redeploy".
- O7 map toast: "Waystation" | "Reward available" | "Activate". Card: "WAYSTATION ACTIVATED" | "(364, 158)" | "✕" | "The waystation's quartermaster opened the strongbox and sent its contents to your treasury." | "+50 Coin".

### O17 Season end (code)
"Sector Contest Concluded" | "Contest Victor" | tabs "Final Standings", "Victory Paths", "Statistics", "Score Graph", "House Charges" | next-contest button (several states) | "Look Around".

---

## 3. HUD inventory

### Desktop (1440x900)
| Where | Element | Shows | Opens |
|---|---|---|---|
| Top left, row 1 | Coin chip | "Coin 1 +10.0/day" | P1 Economy |
| Top left, row 1 | Food chip | "Food 0 free" | P1 Economy |
| Top left, row 1 | Integrity chip | "Integrity 100%" | P2 |
| Top left, row 1 | Gear "⚙" | - | P4 Settings |
| Top left, row 2 | Crest button | player crest | S9 |
| Top left, row 2 | "Manifest", "Towns", "AFC" (badge count), "Diplomacy", "Ranks", "Chronicle" | active one highlighted | S1, S2, S3, S4, S7, S8 |
| Left, under nav | Tracker | "Needs you · 2" list ("AFC upgrade ready"; "Flag (363, 158) stalled" / "No target in range"); "DEV SLOTS ◇◇◇ 0/3 · 3 free ▾" (title "Garrisons and builds running at once", aria "Development slots 0 of 3 in use"); "Flags · 1" row "⚑ (363, 158) · Advance 150 / 150" + status | Rows jump to the screen or tile |
| Top right | Victory race chip | "Victory race" / "Nobody holding a path" | S7 |
| Top right, under it | Rival tokens | crest + "House Cinderfell" + "NO PACT" (met empires only) | S5 |
| Bottom left | Minimap canvas + label "Minimap (x, y)" | world, your view | click moves camera / world map O3 |
| Bottom left, on minimap | Lens button | aria "Map lens" | O2 menu: "Terrain", "Diplomacy", "Resources", "Photo mode" |
| Bottom left, above minimap | Tutorial guide card or "?n/17" launcher | O4 | - |
| Bottom centre | Tile bar T1 (only with a tile selected) | - | T2, T3, T4 |
| Bottom centre | Pill "AFC offline · Requires 20 gold" (only with no AFC) | - | O6 modal |
| Bottom right | Manpower orb | "Manpower 2,720" "Capacity 150" "+2.5k bonus" | P3 |
| Bottom right, above orb | Confirm cards T6, capture toasts O5 | - | - |
| Right edge | Docked panels P1 to P3, Chronicle drawer S8 | - | - |
| Over map | Town nameplates ("Silwatch Weald 1k ▲"), waystation toast, tip pins, construction countdowns, resource corner badges | - | tile select |
| Resource lens | Legend: "Grain", "Fish", "Titanium", "Crystal", "Umbrite", "Sedative biota", "Precursor salvage", "Explored land" | - | - |
Keyboard: Esc closes the top layer; Esc with nothing open opens Settings; Ctrl+P photo mode; shift+drag multi-select.

### Phone (390x844)
| Where | Element | Shows | Opens |
|---|---|---|---|
| Top bar (one row, 4 cells) | Coin (icon only) | "51" | P1 |
| Top bar | Food (icon only) | "5" "free" | P1 |
| Top bar | Integrity | "Integrity" "100%" | P2 |
| Top bar | Sliders icon | - | P4 |
| Under bar, left | Folded tracker line | "▸ 2 need you · Dev 0/3 · ⚑ 1" | unfolds to "▾ Tracker" with the same blocks as desktop |
| Under bar, right | Victory race chip | "Victory race ›" / "Nobody holding a path" | S7 |
| - | Rival tokens | not shown on phone | - |
| - | Minimap | not shown on phone | - |
| Bottom left, above tabs | Lens button | - | O3 "Map" sheet: "Map" "Tap a place to go there" "your view" "World" "Photo mode" "✕" and lens row "Terrain / Diplomacy / Resources" |
| Bottom left, above lens | Pill "AFC offline · Requires 20 gold" | - | O6 |
| Bottom right, above tabs | Manpower orb | "2,125" "Cap 150" "+1.9k bonus" | P3 |
| Bottom tab bar (7) | crest, "Manifest", "Towns", "AFC" (badge), "Diplomacy", "Ranks", "Chronicle" | active tab gold | S9, S1, S2, S3, S4, S7, S8 |
| Bottom | Tile sheet T1 replaces the tab bar while a tile is selected | - | T2 full sheet, T3, T4 |
| Bottom | Chronicle viewer bar S8b sits above the tab bar | - | - |
Screens are full-bleed between top bar and tab bar with "◁ Map" top right. Panels P1 to P4 are full sheets with "Close". Chronicle is a half-height sheet. No floating confirm pill (T5).


## 3b. Map layer (3D)

What the web draws IN the true-3D map (`packages/client/src`, wired from `client-map-3d/client-map-3d.ts` and `client-map-3d/client-map-3d-fx-cast-overlays.ts`), audited 2026-12-17. No layer below is behind a production flag: the only switches are `?renderer=2d` (turns the whole 3D layer off), the `fxQualityGovernor` (lowers particle detail, never turns an effect off) and qualityTier (monorail train count). Not listed because they are dev/admin only: `?towndemo`/`?fortdemo`/`?structuredemo` demo tiles, `?reveal=1` synthetic population tiles, the admin map reveal, the ownership debug layer and the pool-drop counter (diagnostics). Many cast effects play only on the caster's own client right after a successful send (no server reply drives them).

Status: **ported** / **partly** (what is missing) / **missing**. Godot files are under `apps/godot-client/scripts/`.

### Effects and animations

| Id | Web source | Draws | Trigger | Godot | Status |
|---|---|---|---|---|---|
| M1 | `client-map-3d-afc-drop-fx/`, `client-afc-join-drop/` | Join-time AFC falls from orbit: streak, burn, touchdown flash, ring, shockwave, smoke, power-on glow | own `tile.afc.activatedAt` < 30 min old, not yet played, map unobstructed 1.2 s and AFC on screen | `afc_join_drop.gd`, `afc_drop_fx.gd` | partly (no arm/bay unfold: Godot has only the deployed `afc.glb`; footprint forest/mountain not held until touchdown) |
| M2 | `client-map-3d-afc-module-delivery-fx.ts` | Module drops onto its AFC socket | `TILE_DELTA_BATCH` adds to own `tile.afc.modules` | `fx_module_delivery.gd`, `fx_casts.gd` | ported (the drop, flash and rings land on the new module's socket via `BldAfc.socket`; the smoke bank wraps the AFC) |
| M3 | `client-map-3d-aether-purge-fx/` | Aether Lance strike burst | caster: `AETHER_LANCE` sent | `fx_cast_aether_purge.gd` + `fx_recipe_aether_lance.gd` via `fx_casts.gd` | ported |
| M4 | `client-map-3d-survey-sweep-fx/` | Sweep pulse ring at the tower | caster: `SURVEY_SWEEP` sent | `fx_cast_survey_sweep.gd` + `fx_recipe_survey_sweep.gd` | ported |
| M5 | `client-map-3d-survey-sweep-ping-overlay.ts` | 12 s pings on found resources/towns | `SURVEY_SWEEP_RESULT.pings` | `fx_survey_pings.gd` | ported |
| M6 | `client-map-3d-siphon-fx/` | Siphon drain on target | caster: `SIPHON_TILE` sent | `fx_cast_siphon.gd` + `fx_recipe_siphon.gd` | ported |
| M7 | `client-map-3d-retort-recast-fx/` | Recast flare tinted by resource | caster: `RETORT_RECAST` sent | `fx_cast_retort.gd` + `fx_recipe_retort_recast.gd` | ported |
| M8 | `client-map-3d-reveal-empire-fx/` | Reveal pulse (also Astral Dock launch) | caster: `REVEAL_EMPIRE` / `ASTRAL_DOCK_LAUNCH` sent | `fx_cast_reveal_empire.gd` + `fx_recipe_reveal_empire.gd` / `fx_recipe_astral_launch.gd` | ported |
| M9 | `client-map-3d-reveal-empire-stats-fx/` | Intel-scan pulse | caster: `REVEAL_EMPIRE_STATS` sent | `fx_cast_reveal_stats.gd` + `fx_recipe_reveal_empire_stats.gd` | ported |
| M10 | `client-map-3d-monument-pulse-fx/` | Strike blast / gold levy rings | everyone: `SOVEREIGN_SIEGE_ENGINE_STRIKE_ANNOUNCEMENT`; caster: `IMPERIAL_EXCHANGE_LEVY` sent | `fx_cast_monument_pulse.gd` + `fx_recipe_siege_strike.gd` / `fx_recipe_exchange_levy.gd` | ported |
| M10b | none (Godot only, owner 2026-12-26) | The Worldbreaker itself firing: it turns to its target, the shell leaves the barrel, the recoil kicks the whole gun; a near shell is seen all the way to its target | `SOVEREIGN_SIEGE_ENGINE_STRIKE_ANNOUNCEMENT` with the engine in view | `fx_worldbreaker_gun.gd` + `worldbreaker_gun.gd` + `fx_recipe_siege_charge.gd` (models: `tools/siege-gun-bake.mts`) | Godot only; the web keeps its still model |
| M11 | `client-map-3d-aegis-lock-fx/` | 30-tile shield dome, 15 min | caster: `AEGIS_LOCK` sent | `fx_cast_aegis_field.gd` + `fx_recipe_aegis_lock.gd` / `fx_recipe_aegis_dome.gd` | ported |
| M12 | `client-map-3d-camera-shake-fx/` | Camera shake | `SOVEREIGN_SIEGE_ENGINE_STRIKE_ANNOUNCEMENT` | `fx_camera_shake.gd` | ported |
| M13 | `client-map-3d-bombard-fx/` | Sky Dock shell hits/misses | `SKY_DOCK_BOMBARD_RESULT.tiles` | - | ported: `fxw_recipe_bombard.gd`, `fxw_layer.gd` (`SKY_DOCK_BOMBARD_RESULT`; test `--fxw-test=bombard`) |
| M14 | `client-fx-physics/` (ability + siege-fire recipes), `client-map-3d-fx-script-layer/`, `client-map-3d-fx-particles/` | Particle recipes; siege muzzle blast, shell arc, Dread beam | each cast above; new battle in range of an attacker siege structure | - | ported: `fxw_recipe_beam*.gd`, `fxw_recipe_siege.gd` + kit `fx_kit.gd`/`fx_script*.gd`; siege fire from `fxw_layer.gd` on a new battle (test `siege`/`tower`/`dread`) |
| M15 | `client-map-3d-scorch-marks/`, `client-scorch-marks/` | 24 h burnt-ground decals | `SCORCH_MARKS` (+ INIT backfill) | - | ported: `fxw_scorch_marks.gd` (test `scorch`) |
| M16 | `client-map-3d-unsettle-fx/` | Burst where a garrison is lost | `TILE_DELTA_BATCH` SETTLED -> FRONTIER, same owner | - | ported: `fxw_unsettle.gd` (test `unsettle`) |
| M17 | `client-town-tier-upgrade-fx/` | Town growth transition with dust | own `tile.town.populationTier` steps up | `sites.gd` swaps the model | ported: `fxw_town_growth.gd` (test `town`) |
| M18 | `client-waystation-holo-crates/` (open fx 3d) | Seal burst, crate ramp, reward rises | activated waystation cleared in `TILE_DELTA_BATCH` | `waystation_card.gd` (card only) | ported: `fxw_holo_open.gd` (web HOLO_CRATE_PARTS baked by `tools/fxw-bake.mts` into `fxw-holo-*.glb`, kit core/shaft/beam; test `holo`). Site held intact under the reward card; reduced motion holds the open pose. Site and door fade out via `transparency` (plus squeeze) |
| M19 | `client-salvage-delivery-fx/` | Dropship lands, Ancillaries march out | `economicStructure` loads-shipped count rises | - | ported: `fxw_salvage_delivery.gd` + `fxw_salvage_timeline.gd` (test `salvage`). web dropship hull baked as `fxw-dropship.glb`; reduced motion holds the hover. hull fades on climb-out via `transparency` |
| M20 | `client-map-3d-floating-text/`, `client-muster-capture/` | Rising "+N/-N manpower", capture-shock text | `MUSTER_CAPTURED`/`MUSTER_LOST`; town capture | `orders_battle.gd` | ported: `fxw_floating_text.gd` (test `muster`, `shock`) |
| M21 | `client-battle-warnings/client-battle-flash-3d.ts` | Red wash + ring on a lost tile | own tile changes owner | `orders_map.gd` `flash_lost` | ported: `fxw_battle_flash.gd` |
| M22 | `client-capture-aftermath/`, `client-map-3d-wreck-overlay.ts`, `client-map-3d-fort-breach/` | Wrecks, fort rubble, smoke, war scars, breached fort | `tile.captureHoldUntil`, `razedWreckUntil`, `warScarUntil` | `combat_map_aftermath.gd` | built, partly verified |
| M23 | `client-map-3d-popup-marine/`, `client-map-3d-capture-overlays.ts`, `client-map-3d-capture-hold-garrison.ts`, `client-map-3d-planetary-defense-engagement.ts` | Marine squads fight on battle tiles; squad holds captured tiles; patrols step aside | `state.activeBattles` from `TILE_DELTA` combat, `captureHoldUntil` | `combat_map_marines.gd`, `combat_map_squad_pool.gd`, `combat_map_marine_pose.gd` | built, partly verified |
| M24 | `client-map-3d-border-dust-fx/` | Dust in the beam at a border-contact seam | border-contact seams | `reach_border.gd` (colour only) | `ambient_border_dust.gd` (built; MultiMesh + shader) |
| M25 | `client-map-3d-village-fx.ts` | Chimney smoke; dark smoke on captured towns | owned `tile.town` | - | `ambient_village_smoke.gd` (built) |
| M26 | `client-map-3d-expand-crew/` | Marching expand soldiers on claim plates | EXPAND in flight, outgoing muster attack | `orders_map.gd` (plates) | `ambient_expand_crew.gd` (built) + `orders_map.gd` plates |
| M27 | `client-map-3d-frontier-decay-pulse.ts` | Pulsing tint on decaying frontier | `tile.frontierDecayAt` | - | `ambient_frontier_tint.gd` (built) |
| M28 | `client-map-3d-barbarian-frontier-tint.ts` | Tint spreading as barbarians take a tile | barbarian `ownerId` change | - | `ambient_frontier_tint.gd` (built) |

### Markers and overlays

| Id | Web source | Draws | Trigger | Godot | Status |
|---|---|---|---|---|---|
| M29 | `client-map-3d-attack-overlay.ts` | Red plate + pulsing X | `incomingAttacksByTile` | `orders_map.gd`, `orders_map_kit.gd` | ported |
| M30 | `client-map-3d-muster-overlay.ts`, `-muster-banner/`, `-muster-progress-badge.ts`, `-muster-fill.ts` | Banner, soldiers, % ring | `tile.muster` | `orders_map.gd`, `orders_map_kit.gd`, `orders_map_crowd.gd` | partly (no crest, regalia, cloth wind) |
| M31 | `client-map-3d-muster-transit-overlay.ts`, `-muster-boat-overlay.ts` | Company marching hop by hop; troop boat on sea lanes | `musterTransitByCommand`, outgoing attacks | `combat_map_transit.gd`, `combat_map_boats.gd` | ported (squad and boat leg seen) |
| M32 | `client-map-3d-waypoint-flag/`, `-march-target-markers/` | Waypoint pennants, red March-To flags | `state.waypoint`, `tile.muster.mode MARCH` | `orders_map.gd` | ported |
| M33 | `client-map-3d-settle-overlay/` | Tint, frame, wandering people | settle in progress | `orders_map.gd`, `orders_map_crowd.gd` | partly (no hill drape) |
| M34 | `client-map-3d-construction/`, fort/relay-beacon construction in their overlays | Scaffold, parts, crew, pod/drone flights; fort rises in phases; beacon band by band | `status` under_construction/removing | `orders_map.gd`, `orders_map_crowd.gd` (own-build crew), `bld_forts.gd` (fort rises/falls in 4 bands, upgrade stays standing), `bld_sites.gd` (Relay Beacon rises in 4 bands, redrawn on schedule), `bldx_sites.gd` + `shaders/bldx_cut*.gdshader` (every other economic structure phase-gated by the web's own height cut), `bldx_pods.gd` / `bldx_pod_flight.gd` / `bldx_pod_draw.gd` / `bldx_pod_layers.gd` (the AFC's parts pod and courier drone) | ported (economic structures show only the bands built so far, by the web's own methods: the district kit, mines and resource networks by the district shader's height cut (`bldx_sites.gd`, `shaders/bldx_cut*.gdshader`); the Hydrogarden by the web's piece-by-piece gate, baked by running the web's structure builder at each band (`tools/bldx-hydro-bake.mts` -> `bldx_hydro_cuts.gd`, `bldx-hyd-*` pieces, the aether column growing with the build). The Aether Tower, Siege Battery, Trade Nexus and Umbrite Weapons Factory stand whole while building, as on the web. Crew, crates and pods are drawn for every visible site whoever owns it (`OrdersState.sites`, capped at 96 as on the web); a fort uses `FORT_CONSTRUCTION_LAYOUT` (stack and crew inside the walls). At each new phase the owner's home AFC prints a pod and its drone flies it to the stack, which stands empty until it lands. Verified with `--bld-test=build|build3|hydro|pod|other`) |
| M35 | `client-map-3d-frontier-claim-plate(s)` | Stripes draw in over a claim | EXPAND / outgoing attack | `orders_map.gd` | ported |
| M36 | `client-map-3d-placement-overlay/`, `-beacon-placement-overlay/` | Placement range square, invalid ring; beacon reach ring by ring | `buildingPlacement`, `afcRecovery` | `orders_select_hub.gd`, `orders_place.gd`, `beacon_reach_overlay.gd` | `orders_place.gd` (AFC 3x3, beacon invalid 11x11, Hydroworks 21x21 + Hydrogarden wash; built) |
| M37 | `client-map-3d-selection-range-overlays/`, `-observatory-range/`, `-sky-dock-range/` | Range rings round a selected tower, hydroworks, Sky Dock, reach anchor, dock | `state.selected` | - | `ambient_range_rings.gd` (built) |
| M38 | `client-map-3d-crystal-targeting-overlay/` | Valid-target plates | `crystalTargeting` | `orders_map.gd`, `orders_targeting.gd` | ported |
| M39 | `client-map-3d-arrow-overlay.ts`, `-win-chance-paint-overlay.ts`, `-shield-area-overlay.ts` | Attack arrow, "XX%" labels, shielded planes | `state.arrowGesture`, `winChancePaint` | `combat_map_arrow.gd` | ported (arrow and win-chance labels seen, desktop and phone) |
| M40 | `client-garrison-many/` (3d, tile highlight) | Filled squares on selected tiles | `garrisonMany` | `orders_select_hub.gd`, `orders_select_many.gd` | ported |
| M41 | `client-map-3d-map-guide-overlay.ts`, `-onboarding-checklist-highlight.ts` | Guide rings, flag order marks, House Charge circles | `onboardingHighlightTiles`, scout finds, House Charge | `social_guide_card.gd` (2D), `hud_screen_chronicle_finds.gd`, `charge_marks.gd` (House Charge rings, rough "where to look" circles, area tint + outline, Monumental City wash; `charge_area.gd`, `charge_guide.gd`, `charge_fit.gd`) | `ambient_order_marks.gd` (flag order marks, 3D); partly: House Charge marks not built (no charge deck / focus UI in Godot) |
| M42 | `client-map-3d-unfed-badge-overlay/` | Resource badge on dormant structures/towns | dormant structure, `tile.town.isFed` | `map_labels_plate.gd` ("Unfed" on plates) | `ambient_badges.gd`, `ambient_badge_art.gd` (built; towns keep plate "Unfed") |
| M43 | `client-map-3d-observatory-cooldown-badge-overlay/` | Bobbing hourglass over own tower | `tile.observatory.cooldownUntil` | - | `ambient_badges.gd` (built) |
| M44 | `client-map-3d-prospect-clue/` | Per-clue props on a tile | `tile.prospectSignature` | - | `ambient_prospect_clue.gd` (built) |
| M45 | `client-relic-overlay/relic-hints-3d.ts` | Survey signatures on unexplored ground | `state.relicMapHints` | - | `ambient_relic_hints.gd` (built; canvas-painted Ti/Cr/Um plates) |
| M46 | `client-map-3d-incursion-overlay/` (removed from the web client 2027-01-01 at the owner's request) | Two-colour hatch on rival-held reach | `tile.reachOwnerId` | `reach_border_tiles.gd`, `reach_border_hatch.gdshader`, `reach_incursion_front.gd` | ported: hatch + spiked front line (breach FX beyond the default spikes style not ported: ember/ink/veil are admin-only) |
| M47 | `client-map-3d-insurgent-insignia-overlay.ts` | Raised-fist mark on Insurgent frontier | Insurgent FRONTIER tiles | `combat_map_insignia.gd` | built, partly verified |
| M48 | `client-map-3d-frontier-supply-overlay.ts` | Supply ribbons, cut-tile rings | frontier supply model | `combat_map_supply.gd`, `combat_map_supply_model.gd` | ported (cut ring seen; ribbon is faint at rest as on the web) |
| M49 | `client-map-3d-defensibility-overlay.ts`, `-tile-intel/` | Weak-tile planes and pips | "Show weak tiles" | `weak_overlay.gd` | ported |
| M50 | `client-map-3d-dock-route-overlay.ts`, `-dock-route-sync.ts`, `-dock-landing-overlay/` | Dashed sea routes of the selected dock; landing tiles with chevrons | selected dock end of `mapMeta.dockPairs` (both docks seen), hostile landings | `dock_route_overlay.gd` (routes) | partly (landing tiles missing) |
| M51 | `client-map-3d-scout-drone/` | Drone, plan, range ring, finds | `scoutDroneFlight` | `orders_scout_map.gd`, `orders_scout_drone.gd`, `scout_drone_*.gd` | ported |
| M52 | `client-map-3d-name-decal/` | Names inked on the ground | always | `map_labels_ground.gd` | ported |
| M53 | `client-map-3d-queued-marker-pool.ts`, `line-marker-pool.ts` | Outlines for queued / in-flight actions | `actionQueue`, `developmentQueue`, waypoint path | `orders_map.gd`, `combat_map_queued.gd` | ported (in-flight outlines seen) |
| M54 | `client-map-3d-aether-protection-overlay.ts` | Shield wash and edges | selection or crystal targeting on protected tiles | - | `ambient_aether_shield.gd` (built) |

### Buildings and world

| Id | Web source | Draws | Trigger | Godot | Status |
|---|---|---|---|---|---|
| M55 | `client-map-3d-town-overlay*` | Town per tier, growth shaders | `tile.town.populationTier` | `live_game.gd` -> `sites.gd` (`town-*.glb`) | `town_anim.gd` + `town_anim*.gdshader` (spin/steam/flicker on re-baked `.anim.bin`; built); growth = M17 |
| M56 | `client-town-district/`, `client-map-3d-structure-overlay/`, `-structure-*.ts` | District and other structures; links, refinery goods, dormant state | `tile.economicStructure` | `sites.gd` (`structure-*.glb`), `bld_fort_breach.gd` (breached fort while the capture hold lasts), `bld-mine`/`bld-crystal-mine` baked from the web's infrastructure models (`bld-bake.mts`; MINE structures and refined Titanium/Gems fields, `bld_sites.gd`); dormant badge is M42 (`ambient_badges.gd`); `bldy_district.gd` (buildDistrictNetwork: socket, corridor route, buried lines), `bldy_supply.gd` (refinery supply lines over the owner's land), `bldy_links.gd` (pipe, two brass rails, lit core, junction posts as MultiMeshes, rebuilt 0.4 s after the deciding tiles change; buried lines only for the selected town), `bldy_goods.gd` (surface via `BldyLinks.surface_at`; crates ride a working line, 0.45 tiles/s, only while one shows); flag `--bldy-test=` (`bldy_test.gd`) | partly (fort breach, mines, district links, refinery lines and goods; not verified against the web side by side; per-building dormant look is M42; pipes and crates take the web's surfaceAt: the building seat within 0.49 tiles of a town or 0.42 of another district or refinery building, ground elsewhere; the seat is the Godot model height, the tile centre) |
| M57 | `client-map-3d-fabrication-complex.ts`, `-afc-*` | AFC body | `tile.afc` | `sites.gd` (`afc.glb`), `bld_afc_rig.gd` + `bld_afc.gd` (join drop: arms plant, bays slide out, modules dock after 0.3), `bld_afc_life.gd` (core breathes 1 to 1.14 over the static core; stands still under reduced motion) | `bldy_afc_finish.gd` (the web's brushed-metal roughness/relief texture on the AFC's four metals, triplanar because the glb has no UVs; also on the join-drop rig parts) | partly (finish built, relief toned down to stay quiet at play zoom; emitters do not orbit) |
| M58 | `*-module.ts` (22 late-game AFC modules) | Modules in the AFC sockets | `tile.afc.modules[]` | `bld_sites.gd` + `bld_afc.gd` (`bld-afc-module-<tech>.glb`, 22 + generic cartridge, in socket order), `bldx_modules.gd` + `bldx_mod_tracks.gd` (idle animations) | ported (the six modules that animate on the web move: Industrial Tooling spindle and drive wheel, Titanium Forge glow, Siege Lens core, Hive Mind scan ring, Hive Mind II signal ring and bridge pulse, Catalyst Fabricator port arcs; the other sixteen are still on the web too. Moving parts baked separately by `tools/bldx-bake.mts`, motion sampled from the web's own `update()`; 20 Hz, held still by the same `ScoutMotionGate` the unit and crew layers use (OS reduced motion plus the slow-device latch); verified with `--bld-test=mods`) |
| M59 | `client-map-3d-afc-hill-cut/` | Levelled pad under an AFC on hills | AFC on hill | `bld_pad.gd` (AFC footprint hill tiles take the terrain's own built-on flag, 0.3 hill height, hill texture re-baked once, coalesced), `leaf_trees.gd` `clear_pad` (no trees within 1.65 tiles of an AFC, as the web clears the 3x3 forest) | partly (3x3 hill tiles lowered with the existing built-on rule, not the web's smooth 1.65 to 1.85 radius fade; forest clearing done) |
| M60 | `client-map-3d-fort-overlay.ts`, `-fortification-instances.ts`, `-fort-perimeter-wall.ts` | Forts with gate/facing; perimeter wall | `tile.fort`, `siegeBattery` | `bld_forts.gd` (walls/towers per tier, walls open toward same-owner standing forts), `bld_fort_breach.gd` | ported (perimeter wall along covered territory edges not built: owner rule "no territory walls") |
| M61 | `client-map-3d-siege-tower-*`, `-siege-machine-overlay.ts`, `client-battle-overlay/client-siege-battle-targets.ts` | Siege towers/battery aim, beam, recoil | `siegeBattery` + battles in range | `sites.gd` (static), `bld_sites.gd` (battery and tower turn to the battle they fire on for the 3 s aim window, `BldSites.aim` called from `fxw_layer.gd`; idle battery faces nearest rival tile within 6); shot, beam and smoke are M14 (`fxw_recipe_*`) | partly (aim ported; no model recoil kick) |
| M62 | `client-map-3d-relay-beacon-overlay.ts`, `-relay-receiver.ts` | Beacon mast, receiver dish, on-fort stacking | RELAY_BEACON | `sites.gd`, `bld_sites.gd` (beacon stacked in a fort stands full size inside the walls) | ported (no construction bands) |
| M63 | `client-map-3d-ambaric-transformer-*` | Aether Tower, dimmed when inactive, network | `tile.observatory` | `sites.gd`, `bld_sites.gd` (`bld-observatory-dim.glb` when inactive), `bld_aether.gd` (conduit, rails and light nodes between lit towers within 2.7 tiles) | partly (links static: no travelling pulses, no 3-tower cluster marker; pair rule is mutual nearest-3, not the web's scan order) |
| M64 | `client-map-3d-umbrite-extraction-rig.ts` | Rig on a refined Umbrite deposit | refined UMBRITE | `bld_sites.gd` + `bldy_refinery.gd` (`bld-umbrite-rig.glb` on each settled tile of a working refinery's field; Titanium/Crystal refineries show `bld-mine`/`bld-crystal-mine`), `bld_deposit.gd` (bare deposit hidden under it) | `refinery_rules.gd`, `refinery_rules_eval.gd`, `refinery_rules_choice.gd` (the shared `refineries/` rules ported line for line: fields, reach, evaluation, exclusivity, wire status, field choice, local evaluation), `bldy_refinery_view.gd` (client status: local for the owner, wire only as fallback, as `refinery-client-status.ts`), `bldy_refinery.gd` (rigs per processed tile, re-read for refineries near a change); Town screen `build_catalog_refinery.gd` (`gives` and `options` on the same rules); tests `tests/refinery_rules_test.gd` (74 checks: the cases of the three TS test files plus the Gives wording) | ported (`orders_refinery_sheet.gd` now lists `BuildCatalogRefinery.options`, so the Town build screen, the Change-field sheet and the map share one rule set) |
| M65 | `client-map-3d-resource-overlay.ts`, `-titanium-deposit.ts`, `-umbrite-deposit.ts`, `-umbrite-grove/` | Deposits, umbrite trees | `tile.resource` | `props.gd`, `wld_sites.gd`, `bld_sites.gd` + `bld_deposit.gd` (refined swap) | ported (raw deposits; a working refinery's field swaps to the mine / rig model) |
| M66 | `client-map-3d-farmland/`, `client-map-3d-fishing/` | Crop field, fishing site (public/models glbs) | FARM / FISH | `props.gd`, `wld_fishing.gd` | ported (fishing site faced to its water; no crop fields, owner rule) |
| M67 | `client-map-3d-dock-overlay.ts`, `client-map-3d-harbour/` | Quay, slipways, harbour props | `tile.dockId` | `live_game.gd` (`dock.glb`), `wld_harbour.gd` | ported (quay on both ends, slipways on beaches, dock facing as the web) |
| M68 | `client-map-3d-town-support-tile/` | Corner marks round the selected town's ring | selected town | `wld_town_support.gd` | ported |
| M69 | `client-map-3d-waystation-overlay.ts` | Waystation | `tile.waystation` | `wld_sites.gd` | ported (sealed/opened waystation; the watchtower sites were removed from the game on 2026-12-23) |
| M70 | `client-relic-overlay/relic-map-overlay.ts`, `relic-core-overlay.ts`, `relic-core-geometry.ts`, `relic-aged-material.ts`, `client-map-3d-muster-banner/muster-banner-cloth-material.ts` | Relic site: weathered ziggurat on a foundation, owner banner (hoists 1.6 s on owner change), live lights when garrisoned, "Depleted" plate; minimap relic badges | `tile.naturalWonder` with `relicVersion` 1 (land), owner, SETTLED | `wld_relics.gd`, `minimap_relics.gd`, `shaders/wld_relic_aged.gdshader`, `shaders/wld_relic_cloth.gdshader`, `relic-core.glb` / `relic-flagpole.glb` (baked by `export-models.mts` from the web geometry) | ported. Natural wonders are NOT in the game (owner 2026-12-17): the nine wonder models, parts and effects were removed; only relicVersion 1 tiles show a site, all nine relic types alike (Concordance Resonator included). Foundation = highest of the 4x4 corners; remembered sites draw ungarrisoned. Differs: the cloth has no sheen, High-noble design or House crest (the relic banner uses neither); the aged-stone wear is a Godot shader port, not the baked vertex colours alone |
| M71 | `client-map-3d-remembered-buildings.ts`, `client-map-3d-fogged-mist/` | Frozen last-seen buildings; slate wash on fogged land | visibility `fogged` | `wld_fog_wash.gd`, `terrain_fog.gdshaderinc` + `leaf_tree` / `rock_*` shaders (fogged_tex) | ported (frozen buildings, slate wash, trees and peaks tinted #9aa4af; seen on screen with 96 injected FOG tiles; rocks/peaks not individually checked) |
| M72 | `client-map-3d-planetary-defense-*` | Camp, banner, patrols | Insurgent SETTLED tiles | `live_game.gd`, `insurgent_patrols.gd`, `combat_map_insignia.gd` | ported (camp, banner, patrols, fist mark) |
| M73 | `client-map-3d-monorail/`, `client-map-3d-road-overlay/` | Maglev guideways and trains between towns | town links | `wld_monorail.gd`, `wld_road_net.gd`, `wld_mono_*.gd` | partly (guideway, pylons, gates, decks, trains with field/halo/thrust glow, ground shadow ribbon; no hill cut: rail follows the hill surface) |
| M74 | `client-map-3d-aether-wall-*`, `-aether-bridge-pylon-*` | Wall and bridge pylons | `activeAetherWalls/Bridges` | `orders_map_aether.gd` | ported (wall seen on screen via `--wld-inject=wall:x,y`; bridge pylons not shot) |
| M75 | terrain: `client-map-3d-heightfield/`, `-terrain-textures/`, `-hills*`, `-mountain-*`, `-snow-mask.ts`, `-rivers/`, `-shore/`, `-water-surface.ts`, `-forest.ts`, `-trees/` | Ground, hills, mountains, snow, water, forests | world | `terrain.gd`, shaders, `props.gd`, `leaf_trees.gd`, `rock_*.gd` | ported (own shaders; mountains by a different technique, owner pick); land tiles are 100% land as on the web: shore shaping only in sea tiles (`world_shore.gd`, `shore_cut`) |
| M76 | `client-map-3d-atmosphere.ts`, `-building-envmap/`, `-contact-shadow/` | Sky, reflections, blob shadows | always | `main.gd` sky + shadow maps | ported (metal parts reflect the sky: reflected light on; real shadows instead of blob shadows, owner look call) |
| M77 | `client-unexplored-storm/`, `-storm-noise-texture/` | Storm over unexplored land | visibility `unexplored` | `terrain_fog.gdshaderinc`, `water.gdshader` | ported |
| M78 | `-ownership-*`, `-territory-paint/`, `-settled-edge-glow/`, `-ownership-shore.ts` | Owner fill, frontier hatch, edge glow, shore tint | `ownerId`, `ownershipState` | `territory.gd`, `terrain_overlay.gdshaderinc`, `lens_overlay.gd` | partly (no shore tint: the web's tint follows its curved beach fringe geometry; territory look is owner-tuned, so left for the owner) |
| M79 | `client-reach-overlay*`, `-aether-survey-line/`, `-border-contact-render/` | Reach border pylons, contact beam | reach sets | `reach_border*.gd` | ported |

Gap summary (2026-12-17): 14 ported, 25 partly, 40 missing. The biggest gaps are the cast effects (M3 to M16, no FX/particle system yet), combat on the map (M22, M23, M31, M39, M61) and logistics (M48, M50). Every Godot building is a static glb baked from the web factory, so animation, construction phases, dormant, remembered and breach states (M55 to M63) need either per-state bakes or procedural ports.

---

## 4. Not reachable / do not port (deletion-ready)

Method: static import graph from `src/main.ts` over `packages/client/src` (2,716 non-test files; 2,571 reachable; 145 not). Importers were then listed per file, including `packages/storybook/src`. Confidence: CERTAIN = no import path from any real entry; LIKELY = imported, but only runs behind a flag that is off in production or a state nothing sets; UNSURE = needs an owner call.

No server route or shared type was found that exists only for a CERTAIN item, unless stated.

### 4a. CERTAIN: no import path from any entry point

| Path (under `packages/client/src/`) | Who imports it | Stories / tests that go with it | Note |
|---|---|---|---|
| `client-fleet-panel/client-fleet-panel.ts` | only `client-fleet-panel.test.ts` | that test | Confirms the candidate: `mountFleetPanel` is never mounted. Keep `client-fleet-panel-html.ts`: it is used by `client-space-view/client-space-view-fleet-fetch.ts`, `client-space-map-3d/client-space-fleet-overlay.ts`, `client-space-fleet-hull-mesh.ts` and `packages/storybook/src/ui/space-view/FleetHulls.stories.ts`. Fleet panel rules in `client-steampunk-panels-style.css` may then be dead too (not checked rule by rule). |
| `client-changelog/client-changelog-data-earlier-*.ts` (85 of 100 files) | nobody | none found | Old changelog data. 15 `earlier` files are still imported; delete only the 85 in `/private/tmp/claude-501/s/506459384505/scratchpad/unreachable.txt`. |
| `client-map-3d-diorama/` (21 files + 4 tests) | only each other; top file `diorama-slice.ts` has no importer in the client | `packages/storybook/src/map/diorama/DioramaSlice.stories.ts`; tests for erosion, height, massif, rock-sculpt, slice-map | **Deleted 2026-12-17**, with its story and `public/textures/diorama/`. The four files the Godot mountain bake needs (rock-sculpt, massif, noise, erosion) moved unchanged to `apps/godot-client/tools/rock-source/`. |
| `client-map-3d-*-inspect.ts` (11 files: ancillary-control-core, bastion-master-die, catalyst-fabricator, hive-mind, hive-mind-ii, matterwright-retort, neural-assembly-core, reserve-lattice, thunderplate-induction, titanium-synthesis, umbrite-synthesis) | only their own tests | 1 to 2 tests each; no stories | |
| `client-structure-info-catalog/structure-review-svg.ts`, `structure-review-model.ts`, `structure-overlay-route.ts`, `mesh-projection-svg.ts` | each other, plus `installation-art.ts` and `harbour-overlay-svg.ts` (both dead) | tests (1 to 3 each); `packages/storybook/src/map/structures/town-district-identity-review.ts` mentions structure-review | A dead cluster. Remove together. |
| `client-siege-models/installation-art.ts` | only its test | `packages/storybook/src/map/structures/SiegeInstallations.stories.ts` | |
| `client-map-3d-harbour/harbour-overlay-svg.ts` | only its test | 1 test | |
| `client-town-district/district-fixtures.ts`, `district-icon-svg.ts`, `district-silhouettes.ts` | tests; `refinery-fixtures.ts` and `network-icon-svg.ts` (both dead) | `packages/storybook/src/map/structures/TownDistrict.stories.ts`, `town-district-benchmark.ts`; 7 + 1 + 2 tests | Fixtures feed stories and tests only. |
| `client-refineries/refinery-fixtures.ts` | only tests (8) | `packages/storybook/src/fixtures/refinery-world.ts` | Test/story fixture. Delete only if those go too. |
| `client-resource-networks/network-icon-svg.ts` | only tests (2) | none | |
| `client-duke-panel/client-duke-fixtures.ts` | only tests (11) | `packages/storybook/src/ui/space-view/DukeButtons.stories.ts` | Fixture: keep while the Duke tests exist. Listed so nobody ports from it. |
| `client-waypoint-planner/client-waypoint-planner-fixtures.ts` | only tests (2) | none | Fixture. |
| `client-diplomacy-trade/client-diplomacy-terms-html.ts` | only `client-diplomacy-trade.test.ts` | that test | |
| `client-fx-physics/ability-recipes/fx-arcane-burst.ts` | only tests (3) | none | |
| `client-outpost-aura-tile/client-outpost-aura-tile.ts` | only its test | 1 test | Whole folder. |
| `rally-preview/rally-preview-html.ts` | only its test | 1 test | No server or script imports it; the rally link preview head is not injected by anything in this repo that was found. Whole folder. |
| `client-hosted-sectors/client-hosted-sectors-test-support.ts`, `client-network-init-message/client-network-test-harness.ts` | tests only | - | Test helpers, not product code. Keep with their tests. |
| Folders that hold only tests: `client-domain-html/` (4), `client-legal-pages/`, `client-map-3d-fort-construction/`, `client-map-3d-relay-beacon-construction/`, `client-map-3d-sky-dock-range/`, `client-map-3d-structure-builder-gate/`, `client-action-flow/`, `client-auth-busy/`, `client-domain-progress-card/` | - | - | Check each before deleting: several are tests filed in a folder while the module under test lives at `src/` root (for example `client-action-flow.ts`). Delete only those whose tested module is gone. UNSURE per folder. |

NOT dead although unreachable from `main.ts` (separate entries): `client-account-deletion/client-account-deletion-page.ts` (delete-account.html); `client-public-house/client-public-house-page.ts`, `-view.ts`, `.css` (house.html); `client-native/client-native-entry.ts`, `client-native-shell.ts`, `client-native-style.css`, `client-native-update/client-native-update.ts` (native entry).

### 4b. LIKELY: imported, but off in production

| Path | Gate and production value | Server side that exists only for it | Stories / tests | Note |
|---|---|---|---|---|
| `client-hosted-sectors/*`, `client-sector-map/*`, `client-sector-land-intent`, "Fund a new sector" entry, open-sector entry | `VITE_HOSTED_SECTORS`: "1" staging, "" production (`scripts/deploy-client-hetzner.mjs:29-31`); forced off in native | `apps/sector-control`, `/hosting/*` routes, `HOSTING_ENABLED` (refused in prod by `deploy/bin/deploy:32`) | tests in the folders | Live on staging, where real players are. Owner decision, not dead code. Do not port now. |
| `client-cosmetic-shop/*`, "Rise to Count" / "Claim a title" entry points, Settings cosmetics card | `VITE_WEB_SHOP`: "1" staging, "" production; forced off in native | shop/purchase routes; `packages/client/public/shop/` | tests in the folder | Same. Also `/purchase-terms.html` is linked but missing from `packages/client/public/` (only in `docs/legal-drafts/`). |
| Legacy activity dashboard UI in `client-activity-dashboard/client-activity-dashboard.ts` | `takeOverLegacyDashboard` (`chronicle-runtime.ts:178-182`) hides it whenever HUD v2 is on, which is always | none | tests | Only the UI part is dead. The 11 sibling data modules feed the Chronicle (S8). Do not delete the folder. |
| Onboarding checklist bubble: `client-onboarding-checklist/*` | removed whenever the tutorial guide is enrolled, which is every player | none | tests | Whole folder likely removable after checking `client-onboarding-relay-beacon-recommendation.ts` users. |
| Treasury sheet: `openTreasury` in `client-hud-v2/client-hud-v2-compact.ts:28` and `client-hud-v2/client-hud-v2-sheet.ts` (`createHudV2Sheet`) | `openTreasury` has no caller; it is the only user of `createHudV2Sheet` | none | sheet tests | Phone Coin chip opens the Economy panel instead (walked). |
| Legacy side-panel sections `towns` (`client-town-list/*`) and `development` (`client-development-panel/client-development-html.ts`) | nothing sets these as active panel under HUD v2; their HTML is still built every frame, hidden | none | tests | Check `client-town-list-manpower.ts` and `-slots.ts` for reuse by v2 before deleting. |
| Legacy `#victory-alert-banner` button; dock-navigator ◀/▶ row; inline per-tile block `client-runtime-loop.ts:515-660` (`roadNetworkBuiltAt >= 0` is always true, so it never runs) | dead branches inside live files | none | - | Remove branches, not files. |
| `client-debug-season-end-overlay` | console-only helper | none | - | Dev tool. |

### 4c. UNSURE: reachable only through an edge case

| Path | How it can still appear | Note |
|---|---|---|
| Legacy "tech" panel: `client-tech-tree-html/*`, `client-manifest-tabs/*` | `client-tech-update-state.ts:98` sets `activePanel = "tech"` when research completes | Looks like a leak past HUD v2, not a designed screen. Not seen in the walk. Fix the leak, then these are dead. |
| Legacy "leaderboard" panel | `client-network.ts:1840` on `SEASON_WINNER_CROWNED`, visible after "Look Around" | Same kind of leak. |
| Legacy "feed" / "Alerts" panel | admin accounts only | |
| `client-space-cards/*` | Refutes the candidate. It is NOT behind a URL flag: `space-cards-flag.ts` reads `be.spaceCards` and returns true unless it is "0"; `?space=legacy` turns the cards off, `?space=cards` turns them back on. Mounted by `client-space-view/client-space-view.ts`. | Live for planet owners. Do not delete. The older panel-only Space View is the part behind the URL switch. |
| 2D canvas renderer | fallback when 3D fails, or by player choice | Live. Listed because a Godot port will not need it. |
| URL-only debug params: `photo`, `photoX/Y/Zoom`, `reveal`, `towndemo`, `fortdemo`, `structuredemo`, `siegetower`, `tilebudget`, `backend`, `devPlayerId` | typed by hand | Dev tools. Do not port. |

### 4d. Do not port from these even though they render something
- Storybook stories in `packages/storybook/src` (town district, siege installations, refinery world, Duke buttons, fleet hulls) use fixtures, not player data.
- Any `*-fixtures.ts` file.
- Anything in 4b while its flag is off.

---

## 5. Open questions for the owner

1. Hosted sectors and the web shop are on for staging players and off in production. In or out of the Godot scope?
2. Space View (Duke, Senate, fleet, cards) and the Galaxy overlay are only for accounts with planets or outposts. How many production accounts have them? Space View's inner UI is not enumerated here and needs its own pass if it is in scope.
3. Does production ever schedule a pending season, so that the lobby variant of the join overlay (A7) is seen?
4. Legacy "tech" and "leaderboard" panels can still pop up (research complete; season winner). Bug to fix, or wanted?
5. Esc with nothing open opens Settings. Wanted?
6. `/purchase-terms.html` is linked from the shop but is not in `packages/client/public/`.
7. Is `VITE_ADMIN_EMAIL` set on the production build runner? The deploy script does not set it. Admin UI depends on the server flag `canToggleFog` either way.
8. Does every production deploy write `/__deploy_status.json`? The busy modal's deploy countdown depends on it.
9. Native-only pieces (Apple sign-in, password fields, update prompt): in Godot scope, given the platforms are Android, iOS and Steam?
10. Is the 2D renderer fallback needed in Godot at all?
11. The AFC screen is the legacy "Campaign Loadout" panel hosted inside HUD v2, with older styling and wording ("domain" appears in the pick modal and the cancel toast). Port as is, or redesign first?
12. Screens not seen live and needing a richer world before porting: battle (S12), enemy/ally/dock/AFC tile variants, grown Town with support ring, offer dock, AI envoy, season end, respawn. A production-shaped local clone would let these be walked.
