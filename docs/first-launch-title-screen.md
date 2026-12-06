# First launch: title screen

Status: implemented 2026-12-06 (web and native share it).

## What players see

The sign-in overlay (`#auth-overlay`) opens on a **title step**: the game's
name, a one-line pitch, three points (Develop, Defend, Negotiate) and **Play
now** over an animated backdrop of Houses growing their borders. Under Play
now, **Sign in or create an account** switches to the **sign-in step**: the
provider list with a Back button and a single heading, and Play now as the
last, outlined button. Choosing sign-in is remembered in `localStorage`
(`border-empires:auth-landing-step`), so a returning player who signs in
opens straight on the provider list. The "sent" (magic link) and "setup"
(name and colour) modes are unchanged.

- Code: `packages/client/src/client-auth-landing/` (markup, step switching,
  map model and canvas painter, styles).
- The pitch line is the owner's wording (2026-12-06). The three points and
  "Free to play" follow `gdd.md` §1–2 and §8.
- The backdrop runs only while the overlay shows the login panel (not the
  loading card, the name/colour setup or the magic-link screen) and pauses in
  a hidden tab. Hidden, it frees its canvas. It caps itself at 2,400 tiles,
  redraws only when the width changes, and with reduced motion draws one
  finished map.
- Short phones (≤ 640px tall) drop the three points so both buttons fit.
- While the title step shows, `<html data-auth-title>` is set. The web
  analytics prompt uses it to sit compactly at the top on phones (bottom on
  wider screens), so it never covers Play now.
- A browser where a real account signed in before (`be_returning_account`)
  opens on the sign-in step, where Play now is the last, outlined button.

## Why this shape (research, 2026-12-06)

- **Guest first, account later.** Mobile games such as Clash of Clans and
  Brawl Stars start without a login and offer an account (Supercell ID) later
  for recovery and other devices; Unity and Hive recommend the same
  anonymous-then-link flow, asking after the tutorial or at a moment of
  value. One cited benchmark puts drop-off at a login screen around 20%.
  `guest-play-plan.md` already made Play now the primary button.
- **No gating carousel.** Swipe-through intro slides are mostly skipped and
  long first flows lose users at every screen (Adapty, State of Onboarding
  2026). The pitch sits on the title screen itself, one tap from play.
  Teaching belongs in play (the first-15 work), as Apple's onboarding
  guidance for games also recommends.
- **Sign-in one tap away for returning players**, and remembered, so the
  title step does not add a step for them.

Most sources are vendor blogs and not controlled studies. Treat them as
direction, and measure: the acquisition funnel
(`client-acquisition-funnel`) already records guest starts and sign-ups.

## Not done yet

- No real gameplay art: the backdrop is drawn, not a screenshot. A marketing
  screenshot or short clip would sell the game better on the web.
- No separate marketing page for search (features, FAQ, store badges). The
  title screen serves both borderempires.com and the apps.
