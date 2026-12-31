import { MANPOWER_REFILL_WINDOW_MS, wrappedChebyshevDistance } from "@border-empires/shared";
import { formatHoursMinutes, msUntilManpowerFull } from "../client-manpower-gauge/client-manpower-refill.js";
import { manpowerInfoHtml, manpowerNextBatchHtml } from "../client-manpower-panel-info/client-manpower-panel-info.js";
import { fillDurationText } from "../client-muster-fill-eta/client-muster-fill-eta.js";
import { musterFlagDrainText, musterFlagDrawText } from "../client-muster-drain/client-muster-drain.js";

export type ManpowerPanelMusterFlag = {
  x: number;
  y: number;
  amount: number;
  /** This flag's own cap (musterFlagCap with its capLevel), so every screen shows the same "x / cap". */
  cap?: number | undefined;
  /**
   * MARCH with a commitment: the manpower the strike fires at (the badge's figure). Shown instead of the cap, which
   * follows the manpower cap and grew mid-march when a captured town raised it (first-15 playtest round 3: "1170"
   * became "1530", and a saved lower commitment never showed).
   */
  strike?: number | undefined;
  /** Manpower this flag drew from the pool in the last 10 minutes (client-muster-draw-log.ts). */
  drawnRecently?: number | undefined;
  /** Manpower/min this flag is drawing from the pool right now; 0 when full or the pool is empty. */
  refillPerMin?: number | undefined;
  /** MARCH: time until its strike, as far as this map shows (client-march-eta.ts). */
  strikeInMs?: number | undefined;
  mode: "HOLD" | "ADVANCE" | "MARCH";
  targetX?: number | undefined;
  targetY?: number | undefined;
  inFlight?: boolean | undefined;
  inFlightCount?: number | undefined;
  nextActionAt?: number | undefined;
  fightX?: number | undefined;
  fightY?: number | undefined;
  /** The in-flight action is a MARCH claim of neutral land, not a fight (see musterFightIsClaim). */
  fightClaim?: boolean | undefined;
  noTargetInRange?: boolean | undefined;
  insufficientManpower?: boolean | undefined;
  unfundableTarget?: { x: number; y: number; required: number } | undefined;
  /** MARCH: the fight already under way that holds up the next step (MusterState.blockedByFight). */
  blockedByFight?: { x: number; y: number } | undefined;
  /** MARCH: another House's land is the only way on (MusterState.routeBlockedBy). */
  routeBlockedBy?: { x: number; y: number; ownerId: string } | undefined;
  /** HOLD after a march that could never arrive (MusterState.marchStopped). */
  marchStopped?: { x: number; y: number; at: number } | undefined;
  /** HOLD after the flag finished its orders; it keeps what it holds but stops refilling (MusterState.awaitingOrders). */
  awaitingOrders?: { at: number; x?: number | undefined; y?: number | undefined } | undefined;
  clearing?: boolean | undefined;
  /** Standing orders (MusterState.focus): a Hold the border flag fights, and a flag on orders grows itself. */
  focus?: "BORDER" | "TOWNS" | "LOSSES" | undefined;
  /** The spending limit set with its orders (MusterState.spendCap); a march ignores it. */
  spendCap?: number | undefined;
};

/** A Hold/Advance flag with a spending limit, or on orders (it grows itself): a bigger cap is no fix. */
export const musterHeldByOrders = (flag: Pick<ManpowerPanelMusterFlag, "mode" | "focus" | "spendCap">): boolean =>
  Boolean(flag.focus) || (flag.mode !== "MARCH" && Boolean(flag.spendCap));

/**
 * Turns a flag's mode + auto-fire status (inFlight/inFlightCount/nextActionAt/fightX/Y/
 * noTargetInRange/insufficientManpower, synced from the server — see
 * syncMusterStatus in apps/simulation) into the one-line status text shown
 * in the tile menu, HUD panel row, and on-map alert label, so a player
 * glancing at any of those three surfaces sees the same story: the flag is
 * fighting, waiting because nothing's in range, waiting because it can't
 * afford its nearest target, or just counting down to its next search — not
 * just "Advancing"/"Holding".
 */
export const musterStatusText = (
  flag: Pick<
    ManpowerPanelMusterFlag,
    "mode" | "amount" | "x" | "y" | "targetX" | "targetY" | "inFlight" | "inFlightCount" | "nextActionAt" | "fightX" | "fightY" | "fightClaim" | "noTargetInRange" | "insufficientManpower" | "clearing" | "unfundableTarget" | "blockedByFight" | "routeBlockedBy" | "marchStopped" | "awaitingOrders" | "focus" | "spendCap" | "strikeInMs"
  >,
  nowMs: number = Date.now()
): string => {
  const status = `${musterBaseStatusText(flag, nowMs)}${marchTilesToGo(flag)}${flag.strikeInMs === undefined ? "" : ` Strikes in ~${fillDurationText(flag.strikeInMs)}.`}`;
  const skipped = flag.unfundableTarget;
  // The flag skipped its nearest tile because it costs more than the flag can
  // hold -- say so instead of silently attacking elsewhere. A flag on standing
  // orders grows itself to fit, so only its spending limit (or the manpower
  // cap) holds it back; any other flag can be grown with Grow Flag.
  if (!skipped) return status;
  const why = musterHeldByOrders(flag) ? "more than this flag may hold for its orders" : "more than this flag can hold — use Grow Flag";
  return `${status} Skipping (${skipped.x}, ${skipped.y}): needs ${Math.ceil(skipped.required)} manpower, ${why}.`;
};

/**
 * The server reports a MARCH flag's neutral EXPAND step through the same
 * fightX/fightY it uses for attacks, so the status read "Fighting at" while
 * the company walked over empty land (2026-11-12 playtest). A target this
 * client sees as unowned (or already ours) is a claim, not a fight; an
 * unseen target stays "Fighting" rather than guessing.
 */
export const musterFightIsClaim = (
  muster: { inFlight?: boolean | undefined; fightX?: number | undefined; fightY?: number | undefined },
  me: string,
  tileAt: (x: number, y: number) => { ownerId?: string | undefined; fogged?: boolean | undefined } | undefined
): boolean => {
  if (!muster.inFlight || muster.fightX === undefined || muster.fightY === undefined) return false;
  const tile = tileAt(muster.fightX, muster.fightY);
  if (!tile) return false;
  return tile.ownerId === undefined ? tile.fogged !== true : tile.ownerId === me;
};

/** " 4 tiles to go." while a march claims or fights its way: its figures moved with nothing to say how far it had got (run 12, pt-warlord). */
const marchTilesToGo = (flag: Pick<ManpowerPanelMusterFlag, "mode" | "inFlight" | "fightX" | "fightY" | "targetX" | "targetY">): string => {
  if (flag.mode !== "MARCH" || !flag.inFlight || flag.fightX === undefined || flag.fightY === undefined || flag.targetX === undefined || flag.targetY === undefined) return "";
  const left = wrappedChebyshevDistance(flag.fightX, flag.fightY, flag.targetX, flag.targetY);
  return left > 0 ? ` ${left} ${left === 1 ? "tile" : "tiles"} to go.` : "";
};

const musterBaseStatusText = (
  flag: Parameters<typeof musterStatusText>[0],
  nowMs: number
): string => {
  if (flag.mode === "HOLD" && flag.marchStopped) {
    return `Holding ${Math.floor(flag.amount)} manpower. No route to (${flag.marchStopped.x}, ${flag.marchStopped.y}).`;
  }
  if (flag.mode === "HOLD" && flag.awaitingOrders) {
    return `Awaiting orders. Holding ${Math.floor(flag.amount)} manpower.`;
  }
  // A Hold the border flag fights like an advancing one, so it reports the same way below.
  if (flag.mode === "HOLD" && flag.focus !== "BORDER") return `Holding ${Math.floor(flag.amount)} manpower at (${flag.x}, ${flag.y}).`;
  if (flag.inFlight) {
    const countSuffix = (flag.inFlightCount ?? 1) > 1 ? ` (${flag.inFlightCount} actions active)` : "";
    if (flag.fightClaim && flag.fightX !== undefined && flag.fightY !== undefined) return `Claiming (${flag.fightX}, ${flag.fightY})${countSuffix}.`;
    return flag.fightX !== undefined && flag.fightY !== undefined
      ? `Fighting at (${flag.fightX}, ${flag.fightY})${countSuffix}.`
      // A march between two known steps is on its way: it read "Fighting nearby" for minutes over empty land (fast playtest run 15, pt-predator).
      : flag.mode === "MARCH" && flag.targetX !== undefined && flag.targetY !== undefined ? `Marching toward (${flag.targetX}, ${flag.targetY})${countSuffix}.`
      : `Fighting nearby${countSuffix}.`;
  }
  // Hold the border with nothing to retake is its normal, quiet state, not a stalled search.
  if (flag.focus === "BORDER" && !flag.insufficientManpower) return `Holding the border with ${Math.floor(flag.amount)} manpower.`;
  if (flag.nextActionAt !== undefined && flag.nextActionAt > nowMs) {
    const remainingS = Math.max(1, Math.ceil((flag.nextActionAt - nowMs) / 1000));
    if (flag.routeBlockedBy) return `Blocked by another House at (${flag.routeBlockedBy.x}, ${flag.routeBlockedBy.y}). Pick a new target.`;
    if (flag.blockedByFight) return `Waiting for the fight at (${flag.blockedByFight.x}, ${flag.blockedByFight.y}) — ${remainingS}s.`;
    if (flag.insufficientManpower) return `Not enough manpower for the nearest target — retrying in ${remainingS}s.`;
    // A march keeps the reason its last search left until its first step is planned: "No target within range" read as a
    // failed order seconds after giving it (fast playtest run 15, pt-warlord).
    if (flag.noTargetInRange && flag.mode === "MARCH" && flag.targetX !== undefined && flag.targetY !== undefined) return `Planning the march to (${flag.targetX}, ${flag.targetY}) — ${remainingS}s.`;
    if (flag.noTargetInRange && flag.focus === "TOWNS") return `No enemy town in range — retrying in ${remainingS}s.`;
    if (flag.noTargetInRange) return `No target within range — retrying in ${remainingS}s.`;
    return `Planning next move — ${remainingS}s.`;
  }
  if (flag.mode === "MARCH" && flag.targetX !== undefined && flag.targetY !== undefined) {
    return `Marching toward (${flag.targetX}, ${flag.targetY}).`;
  }
  // A flag on Take towns / Inflict losses says what it is after, not "scouting for a target".
  if (flag.focus === "TOWNS") return `Pushing toward enemy towns with ${Math.floor(flag.amount)} manpower.`;
  if (flag.focus === "LOSSES") return `Hunting its target House with ${Math.floor(flag.amount)} manpower.`;
  if (flag.clearing) return `Clearing the area — ${Math.floor(flag.amount)} manpower staged.`;
  return `Advancing ${Math.floor(flag.amount)} manpower — scouting for a target.`;
};

/** "93 / 150": whole manpower over the flag's cap, the same figure the tracker shows; "759 / 711 to strike" for a MARCH commitment. */
export const musterFillText = (flag: Pick<ManpowerPanelMusterFlag, "amount" | "cap" | "strike">): string => {
  if (flag.strike !== undefined) return `${Math.floor(flag.amount)} / ${Math.floor(flag.strike)} to strike`;
  return flag.cap === undefined ? String(Math.floor(flag.amount)) : `${Math.floor(flag.amount)} / ${Math.floor(flag.cap)}`;
};

/** What the flag's bar fills toward: the strike's commitment when it has one, else its cap. */
export const musterFillGoal = (flag: Pick<ManpowerPanelMusterFlag, "cap" | "strike">): number | undefined => flag.strike ?? flag.cap;

const musterFlagsSectionHtml = (flags: ManpowerPanelMusterFlag[]): string => {
  const rows = flags.length
    ? flags
        .map(
          (flag) => `
            <button class="panel-btn economy-line muster-flag-row" type="button" data-muster-focus-x="${flag.x}" data-muster-focus-y="${flag.y}">
              <span>(${flag.x}, ${flag.y})<small>${musterStatusText(flag)}</small><small class="muster-flag-draw">${musterFlagDrawText(flag)}</small></span>
              <strong>${musterFillText(flag)}</strong>
            </button>
          `
        )
        .join("")
    : `<div class="economy-footnote">No active muster flags.</div>`;
  const drain = musterFlagDrainText(flags);
  return `
    <section class="card manpower-detail-card">
      <h4>Active muster flags</h4>
      ${drain ? `<div class="economy-footnote muster-flag-drain">${drain}</div>` : ""}
      ${rows}
    </section>
  `;
};

/**
 * "Manpower full in 3h 42min" — the personal, no-turns clock D1 calls for
 * (docs/replenishment-update-plan.md workstream A). Pure function of the
 * same manpower/manpowerCap/manpowerRegenPerMinute fields already on the
 * wire plus the player's refill schedule (derived from their id, see
 * client-manpower-refill.ts), so this needs no new server plumbing: it counts
 * whole refills the way the server credits them (effectiveManpowerAt).
 * A regen of 0 or less (the manpower-panel wire value is never 0 from a
 * genuine lack of towns — STARTING_CAPITAL_MANPOWER_REGEN_PER_MINUTE and
 * MANPOWER_REGEN_GLOBAL_FLOOR both keep it positive — so 0 here means the
 * Titanium Levy's regen freeze is active) reads as "paused", not a countdown
 * to Infinity.
 */
export const manpowerFullStatusText = (
  manpower: number,
  manpowerCap: number,
  manpowerRegenPerMinute: number,
  formatDuration: (ms: number) => string,
  nextRefillAtMs: number = Date.now() + MANPOWER_REFILL_WINDOW_MS,
  nowMs: number = Date.now(),
  nextBatchAmount?: number
): string => {
  const msUntilFull = msUntilManpowerFull(manpower, manpowerCap, manpowerRegenPerMinute, nextRefillAtMs, nowMs, nextBatchAmount);
  if (msUntilFull === 0) return "Manpower full.";
  if (msUntilFull === undefined) return "Regen paused.";
  return `Manpower full in ${formatDuration(msUntilFull)}.`;
};

export const renderManpowerPanelHtml = (args: {
  manpower: number;
  manpowerCap: number;
  manpowerRegenPerMinute: number;
  manpowerBreakdown: {
    cap: Array<{ label: string; amount: number; note?: string }>;
    regen: Array<{ label: string; amount: number; note?: string }>;
  };
  musterFlags: ManpowerPanelMusterFlag[];
  formatManpowerAmount: (value: number) => string;
  rateToneClass: (rate: number) => string;
  /** Epoch ms of the player's next refill (client-manpower-refill.ts); undefined before the player id is known. */
  nextRefillAtMs?: number | undefined;
  nextBatchAmount?: number | undefined;
}): string => {
  const current = args.formatManpowerAmount(args.manpower);
  const cap = args.formatManpowerAmount(args.manpowerCap);
  const regen = args.manpowerRegenPerMinute;
  // Regen lands once per refill window, so show what a batch pays rather than a per-minute rate that never visibly ticks.
  const regenText = `+${Math.round(Math.max(0, regen) * (MANPOWER_REFILL_WINDOW_MS / 60_000))} per batch`;
  // The callout already says "Full" / "Paused"; the footnote only adds how long until the cap, in hours and minutes rather than raw minutes.
  // Skipped until the refill schedule is known, like the callout, rather than guessing a full window away.
  const fullEtaText =
    args.nextRefillAtMs !== undefined && args.manpower < args.manpowerCap && regen > 0
      ? manpowerFullStatusText(args.manpower, args.manpowerCap, regen, formatHoursMinutes, args.nextRefillAtMs, Date.now(), args.nextBatchAmount)
      : "";
  const sectionHtml = (
    title: string,
    lines: Array<{ label: string; amount: number; note?: string }>
  ): string => `
    <section class="card manpower-detail-card">
      <h4>${title}</h4>
      ${lines
        .map(
          (line) =>
            `<div class="economy-line"><span>${line.label}${line.note ? `<small>${line.note}</small>` : ""}</span><strong>${line.amount >= 0 ? "+" : ""}${line.amount.toFixed(line.amount % 1 === 0 ? 0 : 1)}</strong></div>`
        )
        .join("")}
    </section>
  `;
  return `
    <div class="economy-panel">
      <section class="card manpower-summary-card">
        <div class="economy-detail-head">
          <div>
            <div class="economy-detail-kicker">Manpower</div>
            <strong>${current}/${cap}</strong>
          </div>
          <div class="economy-rate ${args.rateToneClass(regen)}">${regenText}</div>
        </div>
        ${manpowerNextBatchHtml({ manpower: args.manpower, manpowerCap: args.manpowerCap, manpowerRegenPerMinute: regen, nextBatchAmount: args.nextBatchAmount, nextRefillAtMs: args.nextRefillAtMs })}
        ${fullEtaText ? `<div class="economy-footnote manpower-full-eta">${fullEtaText}</div>` : ""}
        ${manpowerInfoHtml(args.nextRefillAtMs)}
        <button type="button" class="manpower-done-btn" data-hud-v2-done="press">I'm done</button>
      </section>
      ${sectionHtml("Cap modifiers", args.manpowerBreakdown.cap)}
      ${sectionHtml("Regen modifiers (per batch)", args.manpowerBreakdown.regen.map((line) => ({ ...line, amount: line.amount * (MANPOWER_REFILL_WINDOW_MS / 60_000) })))}
      ${musterFlagsSectionHtml(args.musterFlags)}
    </div>
  `;
};
