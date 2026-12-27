# Account cosmetics

Status: canonical reference
Owner: Border Empires maintainers
Last verified: 2026-12-15

The product decisions are in [`gdd.md`](gdd.md) §8. This page describes what
is built and the rules new cosmetics must follow.

## The rule every cosmetic must pass

**Money never buys power.** A cosmetic changes only how something looks. It
must not change visibility, hit areas, or what a rival can read from the thing
it decorates.

| Thing | A rival must still read | So a cosmetic may change | And may not change |
|---|---|---|---|
| Muster flag | Owner (colour), ADVANCE or not (brighter cloth, faster wind), strength (soldier count) | The embroidery on the cloth; added ornament in gold and in the owner's colour | The cloth's outline, its wind, the owner colour as the field, how much of the field shows, the soldiers, the siege ring, the progress badge |
| Ancillaries (soldiers) | Owner (colour), how many stand and fall, their stance, shots, and a Titanium Weapons Factory (heavy armour) | The soldier model, on the same rig, clips and tint, up to about 12% taller (the Lancet guard's hood) | Their number, poses, timing, shot colour, Umbrite rounds, and the titanium look: **with a Titanium Weapons Factory every ancillaries look must have a titanium version** (bulky plate edged in bare metal, like the heavy armour), which `marineModelFor` picks, so a rival still sees that strength |

Added ornament must stay inside the tile, close to the standard plinth's
footprint, and within 15% of the standard flag's height
(`muster-banner-regalia-geometry.test.ts`), so a paid flag is grander but not
a taller beacon.

No design may cover more of the owner's colour than the standard look does.
Picking is by map tile, not by the drawn object, so no cosmetic affects a hit
area.

## What exists

| Id | Slot | Working title | Look |
|---|---|---|---|
| `ancillaries-lancet-guard` | `ancillaries` | Lancet guard | A House guard in a long coat and tall hooded helm, in the owner's colour, with a black faceplate split by a white sight slit and a compact lancet carbine with a blue-lit barrel, its pistol grip in the right fist and its butt in the left palm (the shared stances hold the hands as for a two-handed pistol grip, so no shouldered rifle fits them), baked into the model and skinned to the right hand. With a Titanium Weapons Factory: the same guard in titanium plate, with massive pauldrons, armoured forearms and greaves, every plate edged in bare titanium |
| `flag-high-noble` | `musterFlag` | High-noble standard | A gilded standard: a slowly turning aureole of gold rays inside a studded halo that turns the other way, round a glowing, pulsing gem in the owner's colour, with a soft gold glow behind it; gilded wings spread from the crossbar; two swallow-tailed streamers in the owner's colour from each end of the crossbar, edged and banded in gold, rippling in the wind; four tall gold posts topped with glowing gems and joined by gold chains inside a double gold rim on the plinth; a sheen that sweeps up the gold, glints that twinkle on it, and gold dust drifting up round the flag; and a gold-bordered damask cloth with a scalloped pelmet and a sun in splendour, its gold thread shining as metal with a glint running down it |
| `flag-void-legion` | `musterFlag` | Void Legion standard | Part of the Void Legion set ([Set skins](#set-skins)): matte black side bands traced in glowing aether circuitry, a dark gunmetal crossbar, a plinth ringed in cyan light |
| `buildings-void-legion` | `buildings` | Void Legion buildings | Part of the Void Legion set: towns, forts and harbours in matte black armour and gunmetal, seamed with cyan light |

The muster flag came first (owner decision, 2026-11-24): the muster flag,
soldiers and AFC are a House's own property. The owner then picked the Lancet
guard as a paid ancillaries look. A colour scheme and beacon skin are not
built.

Ids are stored and sent on the wire, capped at 24 characters: never rename
one. The labels above are what Settings shows; the shop sells products. The
catalogue is `packages/shared/src/cosmetics/cosmetics.ts`.

### What the shop sells

Owner decisions, 2026-11-25:

| Product id | Shop name | Price | Grants | Title |
|---|---|---|---|---|
| `title-count` | Claim the title of Count | USD 4.99, one-time | `flag-high-noble` and `ancillaries-lancet-guard` | Count |
| `set-void-legion` | Void Legion set | USD 7.99, one-time (`VOID_LEGION_SET_PRICE_USD_CENTS`), less the shares of pieces already owned (see [Set skins](#set-skins)) | `flag-void-legion`, `ancillaries-void-plate` and `buildings-void-legion` | None |
| `crest-phoenix`, `crest-dragon`, `crest-wolf`, `crest-sun-lion`, `crest-eclipse`, `crest-orrery`, `crest-storm-cog`, `crest-ouroboros` | "Phoenix crest" and so on | USD 0.99 each, one-time | That one crest (the product id is the crest's id) | None |

The paid crests were added on 2026-12-15 (owner request): see
[Paid crests](#paid-crests).

Products live in `COSMETIC_PRODUCTS` beside the catalogue. Ownership is still
stored per cosmetic, so a product is only a list of grants; taxes and other
currencies are the payment provider's.

**What the account already owns (owner decision, 2026-12-23).** Before it
makes an order, the hosting service asks the main gateway what the account
owns, however it got it: a waystation find, an earlier order or an admin
grant (`POST /cosmetic-ownership`, see [Granting](#granting)). Then
`cosmeticOrderAmountCents` (`packages/shared/src/cosmetics/cosmetics.ts`)
decides:

- A product whose every cosmetic is owned is refused with `ALREADY_OWNED`
  before any checkout. This covers a single look found in a waystation, and
  the Count bundle when both its pieces are owned.
- A set costs only the shares of its missing pieces (see
  [Set skins](#set-skins)). Any other product costs its full price.
- If the gateway does not answer within five seconds, or answers with
  anything but a list, the order is refused with `PAYMENT_UNAVAILABLE`
  ("try again"). No order or checkout is made and nothing is charged.

The amount is stored on the order (`amountCents`). Stripe Checkout, the
confirmation email, the reconciler and refunds all use that stored amount,
never the catalogue price. A grant still hands over every cosmetic the
product includes. Pieces the account already owned are recorded as extra
grants in `account_cosmetics_extra_grants`, so a refund of the order takes
back only what the order gave.

**The shop page ("The Court", web only).** Reworked 2026-12-23 (owner: "the
shop looks very crappy … the purchase experience feels kind of bad … there
are images missing"). Code in `packages/client/src/client-cosmetic-shop/`;
every state is in Storybook under UI/Panels/CourtShop.

- **Frame.** A dialog in the aether-age HUD style (ink panel, brass keylines,
  Cinzel headings, Space Mono prices; `client-cosmetic-shop.css`). The header
  stays put and only the body scrolls, with `overscroll-behavior: contain`
  and `touch-action: pan-y`; on phones (≤ 640px) the Court fills the screen.
  Escape, the × button or a press on the backdrop closes it.
- **Shelves** (`client-cosmetic-shop-catalogue.ts`): the Void Legion set as
  the featured hero (its pieces with thumbnails, ticked when owned, and its
  price, or the reduced price as **Complete the set**), the Count's title as
  a wide card, then cards for the aether-age looks, the Prism crests and the
  waystation crests. Each card shows a big picture, what it is, its price or
  Owned / Arriving / Checkout open / Soon, and "Found in waystations" where
  that applies. Nothing is bought from a shelf: a card opens its product's
  page. Loading shows placeholder cards; a failed load says so and offers
  Try again; while sales are shut a banner says buying opens soon.
- **Pictures** (`client-cosmetic-shop-previews.ts`). Every product has one: a
  crest is its insignia SVG in the buyer's House colour; every other look
  has a still in `packages/client/public/shop/` (`look-<cosmetic id>.webp`,
  `set-void-legion.webp`, and the Count's two `*-compare.webp` map shots),
  rendered on a transparent ground from the map's own models by the
  Storybook story Assets/ShopStills (regenerate there when a model changes).
  The stills are drawn in red, like the Count's. Shelves use stills only, so
  opening the Court opens no WebGL context; a product's page draws its live
  3D picture (one, or two for the Count and the set) over the still in the
  House colour, and the still stays where WebGL is missing or slow. A test
  fails if any product has no picture or any still file is missing.
- **A product's page** (`client-cosmetic-shop-detail.ts`): the big picture,
  what it is, its description (the catalogue's words; the Count and the set
  keep their stories in `client-cosmetic-shop-pitches.ts`: "Rise to Count",
  the title drawn on the player's own House name on a roster, the line that
  it commands nothing and wins nothing), what it includes with owned pieces
  ticked, and the purchase box. The purchase box shows the price (struck
  through full price when a set is partly owned), the two consent statements
  in their exact contract words as large tick boxes under "Two quick
  confirmations, needed for any digital item", and Pay, dimmed until both
  are ticked. Pressing Pay locks the box ("Opening secure checkout…") and
  every other way to buy until the checkout page opens or the order is
  refused, so nothing is bought twice. A refusal is shown in the box in plain
  words that say nothing was charged (`shopErrorMessage` in
  `client-cosmetic-shop-outcome.ts`: ALREADY_OWNED, which also reloads the
  shop; PAYMENT_UNAVAILABLE; SALES_CLOSED; EMAIL_NOT_VERIFIED; sign-in;
  updated terms; no connection), with both boxes still ticked to try again.
  Owned items show Owned and **Equip now** (Settings → Account for looks; the
  Edit Name, Colour & Crest dialog for crests); paid items show progress; an
  open checkout offers Continue payment at the amount that order charges.
- **After payment.** Stripe returns to `/?shop=paid&order=<id>`: the Court
  opens on a success page for that order's product, "Payment received" with
  progress while the payment is confirmed and handed over (the shop looks
  again every 4 seconds), then "… is yours" with **Equip now**. A cancelled
  checkout opens the shelves with "Payment cancelled. Nothing was charged."

The way in is **Rise to Count** on your own empire's profile and **Claim a
title** beside your own name on the contest roster
(`client-cosmetic-shop-entry.ts`: signed in, not a guest, not a Count, web
builds with `VITE_WEB_SHOP=1` only). A Count sees a Count badge on their own
profile instead. Settings has no shop button. Paid crests are also sold from
the crest picker (see [Paid crests](#paid-crests)).

**The title.** An account that owns everything a titled product grants holds
its title (`accountTitleFor`); revoking one of the cosmetics (a refund) takes
it away. "Count" is shown in gold small caps before the House name:

- on the contest lobby roster (`SEASON_LOBBY_UPDATE` and `INIT` roster
  entries carry `title`; `client-season-lobby-panel.ts`), and
- on the public House profile (`GET /public/house/:id` carries `title`;
  `client-public-house-view.ts`).

It is not shown in a match (leaderboard, tile owner, chat). The roster entry
is refreshed when the player next checks in or changes their flag, and the
public profile within its one-minute cache. Unknown titles are dropped by the
client (`isAccountTitle`).

On the contest roster (beside a Duke's purple name and crown) and on the
public profile, at phone width:

![Count on the contest roster](design/cosmetics/title-count-roster.png)
![Count on the public House profile](design/cosmetics/title-count-profile.png)

### Where it is drawn

| | True-3D | 2D canvas |
|---|---|---|
| Muster flag | Every visible flag: the cloth livery (`muster-banner-cloth-material.ts`, per-flag `aBannerDesign`) and the regalia (`muster-banner-regalia.ts`, with its geometry, materials and effects beside it) | Only the pennant on your own besieged flag, which gains a gold edge, sun and finial (`client-map-render-muster-siege-badge.ts`) |

Known gaps:

- **The 2D map draws no muster flag for rivals, standard or not**, so a rival
  on the 2D map does not see the High-noble standard. Drawing one would change
  what 2D players can read and is a gameplay decision, not a cosmetic one.
- It is built in code in the map's low-poly style, like the standard banner.
  A sculpted, textured model would need an artist and a model pipeline.
- The streamers cast no shadow, because they move in their shader.
- The look must not be mistaken for the earned Duke title. It uses no crown.
- Cost: about 3,800 triangles per High-noble flag, eight more draw calls for
  all such flags together, and two matrices per such flag per frame for the
  turning aureole and halo. Streamers, sparkles, glow, dust, the gold sheen and
  the cloth glint animate in their shaders. A standard flag costs nothing
  extra. Not profiled on a phone.
- The glow, sparkles and dust are drawn additively, so they show more at
  night. They sit on the flag's own tile, which a rival sees only with vision
  of it.

Review story: `Map/Combat/Muster/Flag Designs` in Storybook.

### Standard and High-noble, side by side

Captured from that story on 2026-11-24. The standard flag is the back row
(upper row in 2D).

![High-noble standards in front of standard flags, close up](design/cosmetics/muster-flag-high-noble-close.png)
![Five Houses: standard flags behind, High-noble standards in front](design/cosmetics/muster-flag-high-noble.png)

In ADVANCE both designs brighten the same way:

![The same flags in ADVANCE](design/cosmetics/muster-flag-high-noble-advance.png)

At map distance:

![Both rows from far away](design/cosmetics/muster-flag-high-noble-map-distance.png)

2D pennant:

![Standard and High-noble pennants on the 2D siege badge](design/cosmetics/muster-flag-high-noble-2d.png)

## The Lancet guard

| | True-3D | 2D canvas |
|---|---|---|
| Ancillaries | Every soldier a House fields: battles and skirmishes, capture-hold garrisons, marches from a muster flag, and its expand crew. `withSquadSkin` (`client-cosmetics.ts`) adds the owner's choice to the squad gear at each gear lookup in `client-battle-overlay.ts`, `client-map-3d-muster-transit-sync.ts` and `client-map-3d-expand-crew.ts`; `marineModelFor` picks the model | Not drawn: the 2D map draws no soldiers for anyone |

- Models: `packages/client/public/models/popup-marine-lancet-24bone.glb` and,
  for Houses with a Titanium Weapons Factory,
  `popup-marine-lancet-titan-24bone.glb` (each about 5,000 triangles,
  1.3 MB, like the heavy armour; the titanium one is baked with `--titan`). Built from a Meshy
  sculpt and carbine by `packages/client/scripts/bake-popup-marine-lancet-model.py`
  then `retarget-popup-marine-heavy-clips.py`; the asset test checks its rig,
  clips and size like the other two.
- Height 0.058 against the standard marine's 0.052 (owner request, 2026-11-24): about 12% taller, hood included. Soldiers are picked by tile, so this changes no hit area, and their count and spacing are unchanged.
- Loaded only once a House showing it is on screen. No extra cost per soldier
  over the heavy armour.
- Not drawn: salvage-delivery ancillaries (`client-map-3d-salvage-ancillaries.ts`)
  stay standard; they belong to no House's squad.
- Known flaws at close range: the back of the coat stretches a little when
  kneeling, and the Meshy sculpt's gold trim was too faint to keep.
- Lore reviewed; no canon change. Ancillaries are a House's remade bodies run
  by its AI (`lore/galactic-lore.md`); this is a guard livery on them, not a
  different kind of soldier.

Review stories: `Map/Combat/Popup Marines/Skirmish`, `Lancet Guard` and
`Lancet Guard Under Titanium`.

The standard marine and the Lancet guard, idle and running (viewer renders):

![Standard marine beside the Lancet guard](design/cosmetics/ancillaries-lancet-guard-vs-standard.png)

Kneeling and up close:

![The Lancet guard kneeling and standing](design/cosmetics/ancillaries-lancet-guard-close.png)

Heavy armour, the Lancet guard and the titanium Lancet guard:

![Heavy armour, Lancet guard, titanium Lancet guard](design/cosmetics/ancillaries-lancet-guard-titanium.png)

In the game's renderer, Lancet guards (blue) against standard marines (red),
and with a Titanium Weapons Factory blue's guards wear titanium plate:

![Lancet guards in a skirmish](design/cosmetics/ancillaries-lancet-guard-skirmish.png)
![The titanium Lancet guard against the Lancet guard](design/cosmetics/ancillaries-lancet-guard-under-titanium.png)

## House crests

Owner decision, 2026-11-27: build a crest picker now, free, so a House's
emblem stops being only its initial in a coloured square. Paid crests
followed on 2026-12-15.

**2026-12-22 (owner decision): aether-age insignia.** Every crest was redrawn
as a modern insignia: one line device of one weight on a 48-unit grid, set in
a flat cut-corner field of the House colour with a thin inner keyline, and no
gloss, bevel or drop shadow. The free crests took aether-age names; ids did
not change, so nobody lost a crest. The gilded relic crests became the
**Prism series** (below). The same insignia replaces the rounded coloured
square everywhere the HUD draws a House emblem.

- **Catalogue.** `packages/shared/src/cosmetics/crest-cosmetics.ts`, slot
  `crest`, 26 crests. The first 12 are free (`free: true`): Drive cog, Grav
  anchor, Relay spire, Beacon, Corvette, Crossed drivers, Thrust wing, Cipher
  key, Nav star, Void kraken, Stag and Forge hammer (until 2026-12-22: Cog,
  Anchor, Tower, Lighthouse, Airship, Spanners, Gear-wing, Key, Compass,
  Kraken, Stag, Hammer; same ids). The other 14 are paid: the eight Prism
  crests (below) and the six [found in waystations](#found-in-waystations).
  There is no crown, which would read as the earned Duke title.
- **Free cosmetics.** A `free` cosmetic is owned by every account without a
  grant: the gateway adds every free id to `COSMETICS_STATE.owned`
  (`ownedWithFreeCosmetics`) and accepts `SET_COSMETIC` for it without a
  stored grant. Free cosmetics are never written to `account_cosmetics_owned`
  and never count towards a title. Admin grant and revoke ignore a free id
  (they answer `ok` and change nothing), so a revoke cannot clear a free crest. A paid
  crest has no `free` and is granted, refunded and revoked like any other cosmetic.
- **Once per Sector Contest** (owner decision, 2026-11-27). Like the name and
  colour, a House can change its crest once per contest, the first pick from
  the letter included. The gateway records the contest of each crest change in
  `account_cosmetics_slot_changes` and refuses a second with `COSMETIC_LIMIT`
  ("Crest already changed this contest."); `COSMETICS_STATE.crestChangeUsed`
  tells the client. Name and colour use `nameChangedSeasonId` /
  `colorChangedSeasonId` on the profile row (`profile-change-allowance.ts`;
  `SET_PROFILE` and `SET_TILE_COLOR` both enforce the colour limit). The Edit
  dialog labels each field ("Name · 1 change left", "Crest · used"), disables
  a used one and lists every change, crest included, on the confirm.
- **Art** (2026-12-22). Devices: `CREST_DEVICES` in
  `packages/client/src/client-house-crest/client-house-crest-art.ts` (waystation
  ones in `client-house-crest-aether-art.ts`): path data on a 48-unit grid,
  drawn as one unfilled line with mitred corners, so the set reads as one
  family. The insignia round it is `client-house-crest-insignia.ts`: the
  cut-corner field `M15 2H49L62 15V49L49 62H15L2 49V15Z` (64 grid) in the House
  colour, an inner keyline, and the device in white (near-black on a very light
  House colour). The keyline marks the tier: faint white (28%) for a free
  crest, dashed aether cyan (`#7fe6ff`) for a waystation find, a foil edge for
  a Prism crest. The HUD's own House button is the exception (2026-12-27): it
  is filled with the House colour, so the cut corners blend away and a keyline
  would float as a stray octagon. The free and waystation keylines are hidden
  there (`client-hud-v2.css`); the Prism foil stays. The element holding it takes the class `house-emblem`
  (`client-house-crest.css`); `--insignia-weight` thickens the line on
  emblems of 24 px and under, and `--emblem-edge` / `--emblem-edge-dash` edge
  the field for a state (your own rank row, a truce). The Dragon, Sun lion and
  Kraken were simplified for 20 px (the Kraken read as a jellyfish).
- **Default crests** (owner decision, 2026-11-28, First-15 round 1). AI
  Houses and guest Houses showed only a letter. Now every AI House gets a
  crest at gateway boot and every guest at first login, from
  `defaultHouseCrestFor` (`packages/shared/src/cosmetics/default-house-crest.ts`):
  AIs take the catalogue in order (`ai-1` the cog, ..., `ai-13` the cog
  again), any other id a stable hash. The gateway stores it as the House's
  selection (`assignDefaultCrest` in `account-cosmetics-service.ts`), so it
  travels like a picked crest, and never replaces a crest already shown. It
  does not spend the once-per-contest crest change: a guest who saves their
  empire can still pick their own. Counters:
  `gateway_account_cosmetics_default_crests_assigned_total` and
  `gateway_account_cosmetics_default_crest_failures_total` (a failure is
  logged and the House keeps its letter; it never blocks a login). AI colour
  seeding pushes AIs that share a crest further apart, as it used to for a
  shared initial.
- **What a rival must still read.** The emblem's field stays the House
  colour, and the crest takes the place of the letter, never more space. On
  a muster flag the crest replaces the device inside the same square: the
  cloth's colour, outline, wind, ADVANCE cues and soldiers are unchanged. On
  the 16 px Chronicle emblem a crest is harder to tell apart than a letter;
  the House name always sits beside the emblem.
- **Choosing.** Name, colour and crest are set together in one dialog,
  "Edit Name, Colour & Crest" (`client-hud-profile-edit-overlay.ts`, crest
  part in `client-profile-edit-crest.ts`): a live preview of your emblem in
  the chosen colour and crest above the crest picker (owner, 2026-11-27).
  Open it by tapping the emblem on your own profile (tap your HUD emblem
  first to open the profile), or from Settings → Account. "Letter" clears the
  crest. Save sends `SET_COSMETIC` after any name or colour change, and the
  dialog stays open on "Saving…" until the gateway answers with
  `COSMETICS_STATE`; a `COSMETIC_*` refusal naming the `crest` slot (the
  gateway's `COSMETIC_*` errors carry `slot`) or no reply in 15 s is shown in
  the dialog. A crest-only change skips the once-per-contest confirmation,
  since a crest can change at any time; with a name or colour change, the
  confirmation lists only the name and colour. If the name or colour is
  refused, the crest is still saved and the dialog shows both outcomes
  ("Name taken · Crest saved"). The Settings cosmetics card no longer offers
  crests.

| Emblem | Shows the crest |
|---|---|
| Your HUD emblem (`client-hud-v2-nav.ts`) | Yes |
| Rivals strip (`client-hud-v2-rivals.ts`) | Yes |
| Diplomacy list and requests (`client-hud-v2-diplomacy.ts`) | Yes |
| Ranks race pins and standings (`client-hud-v2-ranks.ts`) | Yes; a House without a crest keeps its one or two letters |
| Chronicle rivals (`client-hud-v2-chronicle.ts`) | Yes |
| Battle sides (`client-hud-v2-battle.ts`) | Yes |
| Profile hero (`client-hud-v2-profile.ts`) | Yes |
| Public House web page (`client-public-house-view.ts`) | No: `GET /public/house/:id` does not carry the crest yet |
| Muster flags, true-3D | Every visible flag, yours and rivals': the crest is stitched on the cloth in place of the cog (or the High-noble sun) as a patch, its device inside the insignia's cut-corner outline (`crestSvgDocument(id, colour, "patch")`), in pale thread with a near-black outline on every House colour (`muster-banner-crest-thread.ts`; until 2026-12-22 a brass thread inside darkened cloth all but vanished on a yellow House). Crests are rasterised once into a 4×5 atlas (`muster-banner-crest-atlas.ts`); `aBannerCrest` per flag picks the cell. The cloth shader rounds the crest index before finding its cell (a varying arriving as 12.9999 used to put row-start crests, such as Airship, Compass, Phoenix and Eclipse, in the wrong cell and speckle the flag). A flag keeps its cog (or sun) until its crest's cell has loaded, and for good if the image fails twice. A flag with no crest keeps its cog. Relic banners keep the cog. A crest or flag change redraws the flags at once (`cosmeticsRevision` in `client-map-3d-rebuild-triggers.ts`) |
| Muster flags, 2D canvas | Your own besieged flag's pennant (the only muster flag 2D draws, see the known gap above) carries your crest's device, in a bold line, in place of the High-noble sun once tiles are drawn 48 px or larger (`client-map-render-muster-siege-badge.ts`); smaller, the pennant stays plain. Rivals' flags are not drawn on the 2D map for anyone |

Default crests for AI and guest Houses come only from the 12 free crests
(`FREE_CREST_COSMETIC_IDS`), in the same order as before, so no House is
given a paid crest and no existing guest's default changed.

### Paid crests

Owner request, 2026-12-15: sell unique crests for USD 0.99 each.

| Id | Name | Look |
|---|---|---|
| `crest-phoenix` | Phoenix | A phoenix rising, wings spread, trailing flame |
| `crest-dragon` | Dragon | A horned dragon's head, jaws open |
| `crest-wolf` | Dire wolf | A dire wolf's head, ears back, eyes narrowed |
| `crest-sun-lion` | Sun lion | A lion's head in a blazing mane |
| `crest-eclipse` | Eclipse | A dark moon crossing a burning sun |
| `crest-orrery` | Orrery | A world and its moons on their brass rings |
| `crest-storm-cog` | Storm cog | A thunderbolt in a great cog |
| `crest-ouroboros` | Ouroboros | A serpent devouring its own tail |

- **Same footprint as the free crests.** A paid crest sits in the same
  insignia, in place of the letter, on the House colour; it takes no more of
  the emblem and hides the House colour no more than a free one. It is
  stitched on muster flags through the same atlas.
- **Prism series** (owner decision 2026-12-22; from 2026-12-16 to 2026-12-22
  these eight were cast as animated gold relics set with stones). This covers
  the eight crests above; the six that can also be found in waystations carry
  the dashed keyline of a find instead (see
  [Found in waystations](#found-in-waystations)). `client-house-crest-prism.ts`,
  drawn by `insigniaSvg`, so it shows wherever the House's emblem does:
  - A foil edge round the field, a gradient of aether cyan, violet and gold
    (`#7fe6ff` → `#b48cff` → `#ffd27a` → `#7fe6ff`) that turns once every
    6 s. The field inside is still the House colour.
  - The device is stroked in the same foil under a white core, with a soft glow.
  - The turn starts from the wall clock, so the HUD redrawing an emblem does
    not restart it. Under `prefers-reduced-motion` the foil holds still.
  - Each SVG has its own gradient and filter ids (an emblem can be on screen
    many times). Cost: one SVG gradient animation per Prism emblem; nothing
    per frame in script.
  - **Crest moments** (owner go-ahead 2026-12-16, after research showed
    paid cosmetics sell best when a rival sees them at the moment of
    contact). When a House with a Prism crest takes a tile, its insignia rises
    over the tile with a burst in the crest's accent colour, for 2.6 s, then
    fades. Everyone watching that ground sees it: the attacker, and the rival
    who just lost it. A capture is spotted where tile updates merge
    (`client-tile-merge.ts`): a new capture-hold deadline that began in the
    last 8 s. A House's captures within 1.5 s share one moment, and at most 6
    play at once (`client-crest-moments/`). It is a DOM layer placed through
    the frame's projection, so it serves both the 2D canvas and true-3D. Free
    and waystation crests have no moment. Reduced motion: a still fade, no
    burst. It shows only what the map already shows.
  - True-3D muster flags: a Prism crest (`aBannerCrest` at or past
    `FIRST_PRISM_CREST_INDEX`) is stitched in prism thread, cyan, violet and
    gold running across it, faintly emitted and sheened so it shimmers on a
    dark map, inside the same near-black outline as every crest
    (`muster-banner-crest-thread.ts`).
  - 2D pennant: drawn in aether cyan (`crestImage(crest, AETHER_CYAN)`).
  - The Court sells them as the **Prism series**: tiles with 1px keylines,
    cyan corner ticks, tracked-caps names and a monospace price pill; the Pay
    step shows the insignia large with the crest's blazon.
- **Products.** `PAID_CREST_PRODUCTS` (in `COSMETIC_PRODUCTS`): one product
  per crest, id equal to the crest id, `priceUsdCents: 99`, granting just
  that crest, no title. Bought, confirmed by email and granted exactly like
  the Count bundle (`apps/sector-control/src/cosmetic-shop/`); a full refund
  or a lost dispute revokes the crest, and the House falls back to its
  letter.
- **Where it is sold** (web builds with the shop only, signed-in non-guest
  accounts; never in the apps, which show no prices):
  - **The crest picker** in Edit Name, Colour & Crest lists unowned paid
    crests after the others, dimmed, with a cyan "$0.99" pill. A
    press closes the dialog and opens the Court on that crest's page
    (`data-cosmetic-shop-open="<product id>"`). In the apps and for guests
    they are not listed at all.
  - **The Court** shows two crest shelves, Prism series and Waystation
    crests, each crest on the buyer's own House colour, with its price,
    "Owned" or "Arriving".
- **Wearing it.** A bought crest appears in the picker like a free one. It
  still counts as the once-per-contest crest change: a House that already
  changed its crest this contest can buy one now and wear it from the next
  contest. The gallery says so.

## Found in waystations

Owner decisions, 2026-12-21. A cheap tier of looks from the aether age, at
least one in every slot, each sold for USD 0.99 and also given out now and
then by waystations (`packages/shared/src/cosmetics/waystation-cosmetics.ts`;
catalogue entries carry `waystationDrop: true`).

| Slot | Looks |
| --- | --- |
| Crest | World Engine, Aether lance, Starship, Comet, Reactor core, Nova |
| Muster standard | Aether circuit standard, Warp chevron standard |
| Ancillaries | Void plate |

Owner decision, 2026-12-23: **Chrome vanguard withdrawn.** It was the
standard soldiers with only their dark kit in polished chrome, not good
enough to sell or to give out. Its id `ancillaries-chrome` is gone from the
catalogue: a staging account that found or bought it no longer lists it,
and one that wore it shows the default soldiers again
(`sanitizeCosmeticSelection`). It never reached production. The material
look it was built on (`popup-marine-look.ts`) went with it.

- **Marked as finds.** The six crests are drawn like the free crests, with a
  dashed aether-cyan keyline in the insignia (2026-12-22), never the Prism
  foil: the Prism series stays the richest crests. The standards and ancillary skins
  are simpler than the High-noble standard and the Lancet guard, which stay the
  Count's.
- **The drop.** When a player opens a waystation, they keep the waystation's
  own reward and may also be given one of these looks for good. The chance is
  5% (`WAYSTATION_COSMETIC_DROP_CHANCE`); the first waystation an account opens
  after this shipped always drops one, so every player learns these looks exist.
  At most two drops per account per Sector Contest
  (`WAYSTATION_COSMETIC_DROPS_PER_CONTEST`). Only a look the account does not
  own drops; an account that owns them all gets nothing extra. AI Houses never
  get a drop. A guest does: a guest's account keeps its id when the player
  saves their empire, so the look is kept, and the guest is told to save their
  empire to keep it. The player is told on the waystation's reward card
  (`client-waystation-cosmetic-found.ts`), or by a "Found: <look>" marker on
  the tile when no card shows.
- **Server side only.** The gateway decides and grants
  (`apps/realtime-gateway/src/waystation-cosmetic-drop/`): the roll and the
  pick are a hash of the contest, the account, the waystation and the moment it
  was opened, and the grant reference is `waystation:<contest>:<x>,<y>`, so a
  repeated event can never grant twice. An activation the gateway first sees
  more than 10 minutes after it happened is ignored. No client message can ask
  for a drop; the client is only told `COSMETIC_FOUND` afterwards.
- **Where they are drawn.**

  | | True-3D | 2D canvas |
  |---|---|---|
  | Crests | The HUD emblem and the muster flag atlas, stitched in pale thread, before the Prism crests in the atlas (`client-house-crest-aether-art.ts`) | The same emblem; drawn in white on your own besieged pennant |
  | Standards | Cloth livery designs 2 (Aether circuit: narrower side bands and a glowing cyan circuit trace along the hem) and 3 (Warp chevron: a chrome chevron with a sweeping glint, silver trim), in `muster-banner-waystation-designs.ts`. No regalia, and no more of the owner colour hidden than the standard livery | A trace or chevron mark on your own besieged pennant (`client-map-render-muster-pennant-marks.ts`) |
  | Ancillaries | Model keys `voidPlate`, `voidPlateTitan` (the Void Legion, models of their own, below). A squad with titanium always shows the titan version; Planetary Defense squads keep the sentry | The 2D map draws no soldiers, so nothing |

- **In the shop.** An "Aether-age looks" shelf: a card per look with its
  still, and on its page a live picture of that one look in the House colour,
  bought through the same page and checkout as crests. Settings → Account
  lists every owned look in its slot.
- **Not a loot box.** Nothing random is ever sold: the random drop is free,
  and a bought look is always the look you chose.

### The Void Legion (Void plate)

The Void plate look is a soldier of its own (2026-12-23, owner request: the
recoloured standard marine was too subtle; refined the same day to "AAA"):
a Void Legion trooper in matte black plate edged in polished gunmetal trim,
with recessed panel lines and a few thin aether-cyan (#5fd8ff) lights. The
helmet has a faceplate under an overhanging brow, a thin visor slit, a swept
crest and a comm unit on the right. The pauldrons are sloped, with a recessed
top panel and an aether rim under each; only the left one carries a swept fin.
The breastplate has a hexagonal aether core over two layered abdominal plates
and a belt with a buckle. Both hands wear armoured gauntlets. The knees have
caps, each greave one light seam, and the boots are armoured. The compact pack
has an emitter ring and two radiator vanes. The energy rifle has a chamfered
receiver, a top rail and sight, a hexagonal barrel shroud ringed by three
thin coils, a light line down each flank, a power cell, and a foregrip that
the left gauntlet closes on. The matte undersuit shows between the plates.
No gold. The House colour is on the breastplate, the pauldrons and fin, the
crest, the bracers, the pack's vanes and the thigh plates. The bracers and
vanes face the high battle camera, so a side reads at gameplay distance.

- Models: `packages/client/public/models/popup-marine-void-legion-24bone.glb`
  (about 7,000 triangles, 0.83 MB) and, for a House with a Titanium Weapons
  Factory, `popup-marine-void-legion-titan-24bone.glb` (about 6,700
  triangles, 1.33 MB). The titanium one is built on the heavy armour. It
  keeps that armour's bulk and its titanium edging, dulled to worn titanium,
  so a rival still reads the factory.
- Built by `packages/client/scripts/bake-popup-marine-void-legion-model.py`
  (`--titan` for the second) onto the checked-in standard marine or heavy
  armour:
  - The pieces are in `void_legion_parts.py` and `void_legion_rifle.py`.
  - The shell tools are in `void_legion_kit.py`. Every hard edge is
    chamfered, and dense body regions get 18-sided casings: boxes with every
    edge chamfered.
  - `void_legion_finish.py` drops the base faces hidden inside the armour,
    and the remesh webs that joined the hands to the hips and tore into
    spikes in the clips.
  - It skins each plate to the body, using the body's own weights, smoothed
    by position. A plate bends with the joint under it as one hard piece and
    moves with the light laid on it. The helmet and rifle are rigid. Each
    vertex has at most four bones, and the weights sum to 1.
  - It bakes ambient occlusion, edge wear on the trim, and the split between
    matte plate and polished trim into the existing colour and surface mask.
    The mask's metal channel also sets roughness, so the marine shader needs
    nothing new.
  - The left palm's place on the rifle, and which way is up, are read off the
    base's own aiming clips.
  - `splice_marine_mesh.py` puts the new mesh into the base `.glb`. The rig
    and clips are the base's, unchanged, so there is no retarget.
- The asset tests check four things:
  - the clips match the base's exactly;
  - the skinning is sane;
  - no edge stretches more than 8% of the height in any clip (the torn webs
    stretched 14%);
  - both the matte and the polished bands are present.
- Not a Meshy sculpt: Meshy refused new tasks on the owner's plan when this
  was made, so no Meshy credits were used. A Meshy sculpt can replace it
  later through the Lancet guard's pipeline.
- Same height, hit area, clips and soldier count as the standard marine.
- Known flaws at close range:
  - The armour is hard-surface modelling, not a sculpt, so its forms are
    built from faceted primitives.
  - The undersuit between the plates is the base marine's smooth remesh.
  - The gauntlets are casings over the base's fists, not modelled fingers.
  - Where the cull cuts the base body, a few jagged undersuit edges show
    between the plates.
  - The kneel's lower legs sit under the stage floor, so they were not
    inspected.
- Lore reviewed; no canon change.

Review story: `Map/Combat/Popup Marines/Void Legion` (beside the standard
marine, the Lancet guard and the heavy armour).

![The Void Legion before and after the refinement: close-ups, the run and kneel extremes, and a skirmish at battle-camera distance](design/cosmetics/ancillaries-void-legion.png)

## Set skins

Owner decision, 2026-12-23: a **set skin** is one themed look across
everything rivals see of a House -- its muster standard, its ancillaries and
its buildings -- sold together as one product
(`packages/shared/src/cosmetics/set-cosmetics.ts`). The first is the **Void
Legion**: matte black and dark gunmetal with glowing aether-cyan
(`#5fd8ff`/`#7fe6ff`) light seams. No gold: gold is the Count's.

- **Sold as a whole, found piece by piece.** The set is sold only as a set,
  for USD 7.99. Its two new pieces (`flag-void-legion`, `buildings-void-legion`)
  are not sold on their own; the third, `ancillaries-void-plate`, was already a
  USD 0.99 waystation look and still is. Every piece is in the waystation drop
  pool (`waystationDrop: true`), so a player can find the set for free.
  Ownership is per cosmetic, so an account that owns all three owns the set:
  the shop shows it as owned (`productStatus`), however the pieces came, and
  the hosting service refuses to sell it (`ALREADY_OWNED`).
- **Pay only for the missing pieces** (owner decision, 2026-12-23). Each piece
  has a fixed share of the set price (`pieceSharesUsdCents` on the set product
  in `set-cosmetics.ts`). The shares add up exactly to the price: standard 300,
  buildings 400 and Void plate 99 cents, 799 in all. An order costs the shares
  of the pieces the gateway says the account lacks. Buying still grants all
  three pieces. Void plate on its own stays USD 0.99.
- **Shown slot by slot.** Settings → Account lists each owned piece in its
  slot: Muster flag, Ancillaries, and the new **Buildings** slot
  (`COSMETIC_SLOTS`). A House can show the standard without the buildings, and
  so on. Rivals learn each other's choice through the existing
  `INIT.playerCosmetics` and `PLAYER_STYLE` path; nothing new is sent.
- **The rule.** Silhouettes, footprints and heights are those of the default
  look, so a fort still reads as a fort and every tier as its tier. The House
  colour stays where the default shows it: the flag's field, the plinth's
  enamel band and gems, the soldiers' plates and the territory tint. Purely
  visual.
- **Where it is drawn.**

  | | True-3D | 2D canvas |
  |---|---|---|
  | Towns (every tier, live and remembered under fog) | A further set of tier meshes per skin, made the first time a skinned town is on screen (`client-map-3d-town-overlay.ts`). They share the default bake's vertices with recoloured vertex colours (`town-skin-geometry.ts`, cached per skin and tier: a fixed domain), black armour finishes and the set's marble (cyan veins that glow faintly) on the base plate. Spin, steam, growth and marble hooks all still apply | Not drawn: the 2D town icon is unchanged |
  | Forts (Palisade, Fort, Titanium Bastion, Thunder Bastion) | Skinned meshes per (skin, tier), made on first use (`fort-skin-layer.ts`): the same wall and tower boxes with a gunmetal crown and foot, panel seams with lit nodes, vents, a light strip under the crown and a fainter one at the foot, light bands and slits on the towers (`fort-skin-geometry.ts`). Each tier keeps its own look: warm carbon and a dim light for the Palisade, matte black for the Fort, pale gunmetal for Titanium, the blackest with near-white light for Thunder. Construction rise and breaches work as on the default | Not drawn: the 2D fort ring is unchanged |
  | Harbour quay and slipways | The same merged pieces through a second set of meshes in black, gunmetal and cyan-lit materials, with the set's marble (`dock-skin-materials.ts`) | Not drawn |
  | Muster standard | Cloth design 4 (`muster-banner-waystation-designs.ts`): matte black side bands with a cyan light seam and a circuit trace with lit nodes, the hem circuit, gunmetal trim. The plinth and metalwork are drawn by `muster-banner-void-legion.ts` in place of the default: the set's marble, dark gunmetal crossbar and pole, and two cyan light rings with halos round the lip and ledge | A black band and glowing cyan seam on your own besieged pennant (`client-map-render-muster-pennant-marks.ts`) |
  | Ancillaries | The existing Void plate models (`voidPlate`, `voidPlateTitan`) | The 2D map draws no soldiers |

- **Light without bloom.** The map has no bloom pass. Skinned pieces emit
  their light above 1 from a per-vertex `skinGlow` (`skin-glow-material.ts`),
  so tone mapping pushes each strip's core towards white like a lit tube, and
  soft additive halo quads (bright at the strip, black at their edges) spill
  the light onto the armour round it. One extra unlit, no-depth-write draw per
  skinned piece type, sharing the piece's transforms; no render target or
  full-screen pass, and nothing unskinned changes.
- **Cost.** A House showing the default look costs nothing. Each skin and
  tier on screen adds its own draw calls (a skinned fort tier: 6 solid and 5
  halo draws; a town tier: as a default tier), hidden when empty.
- **In the shop.** The featured hero of the Court's shelves, in the set's own
  black and cyan, with a still of the diorama (`set-void-legion.webp`) and
  its three pieces. Its page draws the live diorama of a town, the standard,
  a squad and a fort in the buyer's colour (`client-cosmetic-shop-set-preview.ts`;
  soldiers at twice map scale so they read) and a live comparison of the
  plain and Void Legion standards: two small WebGL contexts, only on that
  page, freed when it is left. When some pieces are owned, the hero and the
  page say how many and offer **Complete the set** at the reduced price
  (`shopPriceCents`, with the same share table). The page only displays
  this; the hosting service decides the amount. An open checkout is
  continued at the amount that order charges.
- **Known gaps.** The siege machine (Siege Battery), the siege towers, town
  district buildings and the 2D town and fort icons are not skinned.

## Ownership and selection

- The account key is the gateway player id, which is the same in every Sector
  Contest on a server.
- Tables (gateway SQLite, created by `SqliteAccountCosmeticsStore.applySchema`):
  `account_cosmetics_owned(player_id, cosmetic_id, granted_at, grant_ref)` and
  `account_cosmetics_selected(player_id, slot, cosmetic_id, updated_at)`.
- An account with no row in `account_cosmetics_selected` shows the standard
  look.

**Each server has its own database, and a hosted sector is its own server.**
"Bought once, shown everywhere" therefore needs the hosted-sector work to
either grant on every server an account plays on or replace
`AccountCosmeticsStore` with a central store. Nothing here does that yet.

### Granting

`AccountCosmeticsService.grant(playerId, cosmeticId, grantRef)` in
`apps/realtime-gateway/src/account-cosmetics/account-cosmetics-service.ts` is
the only way an account comes to own a cosmetic. It is idempotent. `revoke`
takes a cosmetic back and returns everyone's view to the standard look. No
client message reaches either.

- **Web shop (hosting service, plan step 8e):** `POST /cosmetic-grants`
  on the main gateway, body `{"instruction"}`: a grant or revoke signed with the
  hosting service's ticket key and checked with `HOSTED_GALAXY_CREDIT_PUBLIC_KEY`
  (`account-cosmetics/hosted-cosmetic-grant-route.ts`). It names the buyer by
  sign-in uid, which the gateway resolves to its own player id through the auth
  bindings (409 `no_player` if the account has never played here), and the order
  id as `grantRef`. A grant is idempotent; a revoke takes back only cosmetics
  granted under that `grantRef`, never one the account owned before.
- **What the account owns (read-only, 2026-12-23):** `POST /cosmetic-ownership`
  on the main gateway, body `{"query"}`: `{ accountUid }` signed with the same
  ticket key, under its own audience (`cosmetic-ownership`, one-minute
  lifetime), so a question never passes for a grant and a grant never passes
  for a question (`account-cosmetics/hosted-cosmetic-ownership-route.ts`). The
  uid is resolved to the player id through the same auth bindings. The answer
  is `{ ok: true, owned }`: the account's granted cosmetics, with free ones
  left out. An account that has never played here gets `[]`. Unsigned or badly
  signed questions get 401 `bad_signature`. The hosting service asks it before
  every new order (`CosmeticGrantGateway.listOwned`).
- **Waystation drops:** the gateway grants a found look itself, with the
  grant reference `waystation:<contest>:<x>,<y>` (see "Found in waystations").
- **Testing and support:** `POST /admin/cosmetics/grant` and
  `POST /admin/cosmetics/revoke`, body `{"playerId", "cosmeticId", "grantRef"?}`,
  and `POST /admin/cosmetics/grant-product`, body
  `{"playerId", "productId", "grantRef"?}`.
  They accept only `Authorization: Bearer $ADMIN_API_TOKEN`; no player session,
  query-string token or Firebase sign-in is accepted.

### Client messages

| Direction | Message | Meaning |
|---|---|---|
| Client → gateway | `REQUEST_COSMETICS` | What do I own and show? Sent once per session, on the first HUD render with a live session, not at login |
| Client → gateway | `SET_COSMETIC {slot, cosmeticId \| null}` | Show this owned cosmetic; `null` is the standard look. Refused with `COSMETIC_NOT_OWNED` or `COSMETIC_INVALID` |
| Gateway → that client | `COSMETICS_STATE {owned, selected}` | Reply to both, and pushed when a grant or revoke lands |
| Gateway → everyone | `PLAYER_STYLE {playerId, cosmetics}` | A player's look changed; `{}` is the standard look |
| Gateway → joining client | `INIT.playerCosmetics` | The non-default looks of the players in the current world, the joining player and the pending contest's lobby. Absent when there is none |

Settings → Account shows a cosmetics card to every account: it always has
the House crest picker, plus a row per other slot the account owns something
for.

## Wire and memory cost

- A player who shows no cosmetic (no crest either) adds **no bytes** to
  `INIT` or to any broadcast.
- `COSMETICS_STATE.owned` always lists the 12 free crest ids (bought crests
  are listed with the other grants), about 200
  bytes, once per session to that player only.
- A non-default look is one short id per slot, about 45 bytes as JSON today. A
  change is one broadcast, serialised once and shared by every recipient.
- The gateway keeps one small object per account with a non-default look
  (`shown` in the service), loaded once at boot, in two sets with their own
  limits: accounts showing a paid cosmetic (5,000,
  `MAX_LOADED_COSMETIC_SELECTIONS`) and accounts showing only free crests
  (20,000, `MAX_LOADED_FREE_COSMETIC_SELECTIONS`), so free crests never push
  a paid look out. Past a limit a choice is still saved but other players see
  the old look, and a counter records it.
- `INIT.playerCosmetics` lists only the players this client can meet: the
  current world's players, the joining player and the pending contest's
  lobby (`init-cosmetics.ts`), so it grows with the world, not with every
  account the server has seen.
- Nothing is stored in the simulation, its checkpoints or its events.
- Metrics: `gateway_account_cosmetics_owned`, `_selected`, `_shown_accounts`,
  `_shown_free_only_accounts`, `_catalog_size` and `_shown_cap_rejections_total`.

## Account deletion

Both tables are `PERSONAL_TABLES` in
`scripts/account-deletion/erase-account-data.mjs`: the rows are deleted with
the account. Payment records are a separate matter for the payment work. See
[`agents/account-deletion.md`](agents/account-deletion.md).

## Adding a cosmetic

1. Add it to `COSMETIC_CATALOG`. A new slot also goes in `COSMETIC_SLOTS` and
   `PlayerCosmeticSelection`. Set `free: true` only if every account should
   own it without paying.
2. Give it a look in **both** renderers, or disclose the gap in the table
   above. A flag design needs an index in `BANNER_DESIGN_INDEX`, which is
   typed so a catalogue id without a look does not compile.
3. Check it against the rule table at the top, and add it to the side-by-side
   story.
4. Read [`lore/README.md`](lore/README.md): a look or name that says something
   new about the world needs a canon update.
