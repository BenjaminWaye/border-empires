// Wire/domain shape of a tile's muster flag, shared by game-domain (the
// authoritative tile schema), the simulation (tickMuster/maybeAdvanceFire/
// maybeMarchFire), and the client (HUD panel, tile menu, on-map alert) —
// extracted out to one place so the three copies of this shape (which had
// already drifted: the wire type here was missing capLevel that game-domain
// and the client both carried) can't silently diverge again.
export type MusterState = {
  momentum?: import("./afc-specializations/afc-momentum.js").AfcFlagMomentum;
  ownerId: string;
  amount: number;
  mode: "HOLD" | "ADVANCE" | "MARCH";
  targetX?: number;
  targetY?: number;
  setAt?: number;
  updatedAt: number;
  // Number of "Expand Capacity" upgrades purchased on this flag — see
  // musterFlagCap (shared/config.ts).
  capLevel?: number;
  // ADVANCE/MARCH auto-fire status for UI feedback (see syncMusterStatus in
  // apps/simulation/src/runtime-muster-tick/muster-auto-fire-shared.ts).
  // true while an attack this flag funded is in flight; absent/undefined for
  // HOLD or whenever there's nothing meaningful to report.
  inFlight?: boolean | undefined;
  // Number of active actions funded by this flag. `inFlight` remains the
  // backwards-compatible boolean used by older clients.
  inFlightCount?: number | undefined;
  // Epoch ms of this flag's next auto-fire search attempt, when idle and
  // cooling down (not in flight). Absent for HOLD mode.
  nextActionAt?: number | undefined;
  // The enemy tile currently under attack, set alongside inFlight so the
  // client can show "Fighting at (x,y)" instead of just "Fighting".
  fightX?: number | undefined;
  fightY?: number | undefined;
  // Set alongside a cooldown nextActionAt when the last auto-fire search
  // found nothing attackable at all within ADVANCE_MAX_RANGE_TILES (as
  // opposed to finding a target that's just outside the throttle distance,
  // which still cools down but has a real target coming) — lets the client
  // say "No target within range" instead of a generic "Planning next move"
  // that implies a fight is imminent when none is.
  noTargetInRange?: boolean | undefined;
  // Set alongside a cooldown nextActionAt when there's a reachable enemy
  // tile within range but this flag doesn't have enough manpower staged to
  // afford attacking it (including the amount === 0 case) — distinct from
  // noTargetInRange, which means no target exists at all regardless of
  // funding. Lets the client say "Not enough manpower for the nearest
  // target" instead of the generic cooldown text.
  insufficientManpower?: boolean | undefined;
  // The nearest enemy tile this ADVANCE flag won't save up for: its required
  // manpower exceeds this flag's cap (musterFlagCap, a high-tier fort
  // typically) and more than the flag holds, so waiting could never fund it. The
  // flag skips it and keeps attacking what it can afford; the client uses
  // this to tell the player which tile is being skipped and that Expand Capacity would let the flag take it.
  unfundableTarget?: { x: number; y: number; required: number } | undefined;
  // MARCH only, set alongside a cooldown nextActionAt (the fight's resolvesAt): every step toward the target
  // is held up by a fight already under way -- the closer tile, or the launch tile beside it, is being fought
  // over (by anyone). The flag waits for it; the client says "Waiting for the fight at (x, y)" instead of "No
  // target within range" (apps/simulation/src/runtime-muster-tick/runtime-muster-march.ts).
  blockedByFight?: { x: number; y: number } | undefined;
  // MARCH only, alongside a cooldown nextActionAt: the march was sent against one House and the only step
  // closer is land of another House (Insurgents excepted). It never attacks a House the player didn't target,
  // so it waits and the client says whose land is in the way.
  routeBlockedBy?: { x: number; y: number; ownerId: string } | undefined;
  // Regiments on (regiments/regiment-flag-sizing.ts), alongside insufficientManpower on a human flag: the tile
  // it is saving regiments for and how many it needs -- for land the defender's regiments guard, only a range
  // from the defence's rough size, so the player never learns the exact count.
  regimentWait?: import("./regiments/regiment-flag-sizing.js").RegimentWait | undefined;
  // Regiments on: the regiments that marched to this flag, each with its own strength (regiments/flag-regiments.ts).
  // Their strength is part of `amount`; an attack's losses come off the ones it sent, and Disband walks them home.
  regiments?: import("./regiments/flag-regiments.js").FlagRegiment[] | undefined;
  // Regiments on, a human's flag: how many regiments it was given. It replaces lost ones and rests worn ones to stay
  // at that number while its player is away (apps/simulation/src/regiments/regiment-flag-supply.ts).
  keepRegiments?: number | undefined;
  // Regiments on, a human's flag: it needs more regiments than the House's homes can give it, so it skips that target
  // (unfundableTarget) for one it can take, until a home has room again.
  supplyFull?: boolean | undefined;
  // HOLD, set when a MARCH ended because its target can never be reached (no land route from this flag: open sea
  // or mountains, or a route longer than the march cap): where it was marching and when it stopped. Cleared by the
  // next SET_MUSTER. The client explains the stop and won't offer the same march from this flag again. A human
  // flag with this mark stops refilling from the pool (apps/simulation/src/runtime-muster-tick/muster-fill-pause.ts).
  marchStopped?: { x: number; y: number; at: number } | undefined;
  // HOLD, set when the flag finished its orders on its own: a MARCH that took its target (x, y), or an ADVANCE
  // order that cleared its area (no x, y). The flag keeps what it holds but stops refilling from the pool
  // (human flags, like marchStopped: muster-fill-pause.ts), and the client says it is awaiting orders until the
  // player gives it new ones or clears it. Cleared by the next SET_MUSTER.
  awaitingOrders?: { at: number; x?: number | undefined; y?: number | undefined } | undefined;
  // Regiments on, a player's MARCH: the army took a tile and stands on it with its flag (owner 2026-12-31; apps/
  // simulation/src/regiments/regiment-march-move.ts). It attacks nothing on its march until `regroupUntil` (epoch ms).
  regroupUntil?: number | undefined;
  // The tile the flag stood on before its last such move and when it left, so the client can follow it.
  movedFrom?: { x: number; y: number; at: number } | undefined;
  // Manpower/min this flag is currently accruing at, computed by tickMuster
  // (musterFillRatePerMin / the count of flags still filling * depotMult *
  // wonderMusterRateMult, quantized to ~3 decimals); 0 for a paused flag (stopped
  // short or awaiting orders, muster-fill-pause.ts). Lets the client
  // interpolate smooth progress between sparse server ticks instead of
  // showing frozen amounts that jump every sweep. Absent when a flag hasn't
  // been through tickMuster yet (e.g. just set) — the client falls back to
  // its existing two-sample derived rate estimate in that case.
  ratePerMin?: number;
  // docs/replenishment-update-plan.md D6: the player's chosen commitment for
  // whatever attack this flag's ADVANCE/MARCH auto-fire launches, above the
  // required floor (raises win odds -- see commitOddsMultiplier in
  // frontier-combat.ts). Threaded into the auto-fired ATTACK's own
  // commitManpower field by maybeAdvanceFire/maybeMarchFire, the same field a
  // manual attack now carries. Absent means "just the floor", identical to
  // today's behavior.
  commitManpower?: number;
  // ADVANCE only: true once the flag has had something to work on (an attack
  // launched, or a hostile tile in range it is closing on). A human ADVANCE flag
  // that is `clearing` and then finds nothing hostile left in range reports
  // "area cleared" and returns to HOLD; one that never engaged keeps waiting
  // at a quiet front, as ADVANCE always has. See muster-advance-fire.ts.
  clearing?: boolean | undefined;
  // The flag's standing orders (muster-orders/muster-orders.ts): BORDER on HOLD, TOWNS or LOSSES on
  // ADVANCE; absent is the plain mode. Kept across a SET_MUSTER that sends none and keeps the mode.
  focus?: import("./muster-orders/muster-orders.js").MusterFocus | undefined;
  // LOSSES: the House the flag goes after; it attacks no one else. TOWNS: the House it is digging
  // into, pinned by the tick once it first takes that House's land (muster-order-targets.ts).
  focusOwnerId?: string | undefined;
  // The most manpower the flag stages for its orders (below its cap), so the rest of the pool stays free.
  spendCap?: number | undefined;
  // Legacy: "Hunt Planetary Defense", removed with Planetary Defense camps
  // (docs/planetary-defense-camps-plan.md). The server never sets it any more
  // and ignores it; a flag saved mid-hunt advances as a plain ADVANCE and drops
  // the field when it returns to HOLD. Kept on the type for saved flags.
  hunt?: boolean | undefined;
};
