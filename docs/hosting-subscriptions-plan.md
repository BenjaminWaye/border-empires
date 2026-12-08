# Hosting subscriptions

Status: owner decisions 2026-12-08; replaces the one-time hosted-sector
purchase and split funding of [`hosted-sectors-plan.md`](hosted-sectors-plan.md)
(§4 purchase flow, §12 funding bar, §13 terms). Staging only, like the rest
of hosted sectors.

## 1. Owner decisions (2026-12-08)

- **USD 10 a month** replaces the USD 20 one-time hosted sector. The public
  sector stays free.
- **Everyone in a hosted sector subscribes**: hosting one and playing in one
  both need an active subscription.
- **One live sector per subscriber**: a subscriber hosts one sector at a
  time. When it ends or is closed they may host another.
- **Five players in three days**: a hosted sector that does not have 5 human
  members, its host included, within 3 days of opening is closed and its
  server deleted. Nothing is refunded: there is no per-sector payment.
- **Server cap**: never more live hosted servers than active subscriptions.
- **Removed**: the one-time purchase, the funding bar (split funding), its
  per-sector withdrawal and refunds.
- Players without a Planet who are in a hosted sector as well as the public
  one get the galaxy button to the Sector Map (`sector-map-plan.md` §6.1).

## 2. How it works

### Subscribing

The account page of the hosting service ("My sectors") offers **Subscribe,
USD 10/month** while the account has no active subscription, and **Manage
subscription** while it has one. Subscribe opens Stripe Checkout in
subscription mode (price `STRIPE_SUBSCRIPTION_PRICE_ID`); Manage opens the
Stripe customer portal, where the player cancels or changes their card.

The hosting service stores one row per account: Stripe customer and
subscription ids, status, and the end of the paid period. Stripe's
`customer.subscription.created`, `.updated` and `.deleted` events keep it
current; `checkout.session.completed` links the customer to the account.
**Active** means Stripe status `active` or `trialing` and the paid period
not over. A cancelled subscription stays active until its period ends.

### Hosting

A subscriber with no live sector picks map size, map type, visibility and a
star, as today, and presses **Host**. There is no checkout: the order goes
straight to `creating`, and the server is made as before. It is refused when:

- the account has no active subscription (`SUBSCRIPTION_REQUIRED`);
- the account already has a live sector (`ALREADY_HOSTING`);
- live servers (sectors `creating` or `open`) already equal active
  subscriptions (`HOSTING_FULL`: "Every hosting slot is in use. Try again
  later.").

### Playing

Entering a hosted sector (a ticket, `issueTicket`) and joining one (invite
or landing in an open sector) need an active subscription. With
subscriptions on, an open sector's server is created like a private one:
it needs a ticket and has no guest seats. "Open" then means listed on the
Sector Map and joinable without an invite: the hosting service gives any
subscriber a ticket, which makes them a member. Guests cannot land.
Open sectors made before subscriptions were switched on keep their
ticketless servers. Side effect: the gateway's Discord summary is off for
ticket-only servers, so these sectors do not post to Discord; a gateway flag
would be needed to change that. A member whose
subscription lapses keeps their House, as when a player leaves for another
sector, but cannot enter until they subscribe again.

### Five players in three days

The reconciler checks each open sector. Once 3 days have passed since it
opened, a sector with fewer than 5 human members (host included) is closed:
members are emailed, the server is deleted, the star released, and the
sector moves to `deleted`. Its host may host again at once.

### The cap when subscriptions fall

The cap is checked only when a sector is created. Sectors already running
when subscriptions drop below live servers keep running until they end, are
idle-closed (7 days with no visit) or fail the five-players rule.

## 3. Not decided yet (defaults used, owner to confirm)

1. **Withdrawal (EU/EEA/UK 14 days).** A subscription is a digital service.
   Default: the player agrees at checkout that the service starts at once
   and accepts paying for the days used if they withdraw; withdrawal is
   handled by hand in Stripe. The Terms of Sale
   (`legal-drafts/purchase-terms.html`) must be rewritten for a subscription
   before it is sold to the public.
2. **A lapsed host.** Default: their sector keeps running (above).
3. **iOS.** Apple requires in-app purchase for subscriptions sold on the web
   too (GDD §8 App stores); hosted sectors stay web-only until that is built.
4. **The galaxy credit** a hosted win earns stays as it is.

5. **Refunds and chargebacks on a subscription invoice** change nothing by
   themselves; access ends when Stripe ends the subscription.
6. **Tax.** Checkout asks Stripe to work out tax and needs a billing
   address, as the one-time purchase does, so the USD 10 price must be set
   tax-inclusive in Stripe (or automatic tax dropped).
7. **A hosted sector whose server cannot be made** within 24 hours is
   cancelled (nothing to refund) and its slot freed.

## 4. Order of work

1. Hosting service: subscriptions table and Stripe subscription events,
   subscribe and manage routes, hosting without payment, the subscription
   gate on hosting, joining and tickets, the cap, the five-players rule.
2. Client: Subscribe / Manage in My sectors and on the Sector Map's host
   card, the gate messages, Fund a new sector renamed Host a sector.
3. Remove the one-time purchase, funding bar and per-sector withdrawal from
   both, once 1 and 2 are on staging.
4. Terms of Sale and privacy text for the subscription (owner, before any
   public sale).

## 5. Staging setup

Create a USD 10 monthly price in the Stripe test account (tax behaviour
inclusive) and put its id in `/etc/border-empires/hosting-secrets.env` as
`STRIPE_SUBSCRIPTION_PRICE_ID` (not a secret, kept with the others for one
place); setting it turns subscriptions on. Add the three
`customer.subscription.*` events (created, updated, deleted) to the webhook
endpoint, which already receives `checkout.session.completed`. Turn on the
Stripe customer portal in the test account. Checkout returns to
`/?hosted=subscribed` or `/?hosted=subscription-cancelled`; the portal to
`/?hosted=subscription`. `/hosting/health` shows `subscriptionsEnabled`.
