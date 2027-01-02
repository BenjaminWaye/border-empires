// End-of-visit forecast (docs/visit-as-a-turn.md §2.4): what will happen while the player is away, built only
// from state the client already holds and the same estimates other screens show (manpower refills, the town
// screen's growth estimate, the victory hold clock). It promises nothing it can't see: queued work that has
// not started gets a count, not a time. Pure; client-visit-forecast-state.ts reads ClientState into the input.

export type ForecastKind = "flags" | "attacks" | "builds" | "paused" | "queue" | "planned" | "expansions" | "manpower_batch" | "manpower_full" | "town_ready" | "manifest" | "hold_own" | "hold_rival" | "truce_end";

export type ForecastItem = {
  kind: ForecastKind;
  text: string;
  /** Time until it happens; undefined for things with no known time (queued work). */
  inMs?: number;
  /** A tile to show on the map. */
  focus?: { x: number; y: number };
  /** A HUD screen that has the detail (data-hud-v2-open). */
  open?: string;
};

export type ForecastInput = {
  /** Builds and garrisons holding a development slot now. */
  active: ReadonlyArray<{ label: string; x: number; y: number; remainingMs: number; paused?: boolean }>;
  /** Builds and garrisons waiting for a slot that the server holds: they start whether or not the game is open. */
  queued: number;
  /** Manpower the next garrison in line needs, when the pool is short of it: a free slot alone won't start it. */
  queuedNeedsManpower?: number;
  /** Entries planned past the server's queue: kept in this browser only, so they start only while the game is open. */
  planned: number;
  /** The player's muster flags that are marching or advancing (a HOLD flag only waits, so it is not "underway"). */
  flags?: ReadonlyArray<{ x: number; y: number; mode: "MARCH" | "ADVANCE"; targetX?: number | undefined; targetY?: number | undefined; fightX?: number | undefined; fightY?: number | undefined }>;
  /** The player's own attacks already sent: fighting, marching to the fight, or parked until their flag fills. */
  attacks?: number;
  /** Queued Expand To targets, how many are waiting for manpower, and how many are held up otherwise (no way there, stuck). */
  expansions: { total: number; paused: number; held?: number };
  manpower: {
    current: number;
    cap: number;
    /** Time until the pool reaches the cap (msUntilManpowerFull); undefined while it is not refilling. */
    fullInMs: number | undefined;
    nextBatchInMs: number | undefined;
    /** What the next batch adds, when the server's figure is still current. */
    nextBatchGain: number | undefined;
  };
  /** Own towns still growing toward a tier they can't buy yet, with the town screen's own time estimate. */
  towns: ReadonlyArray<{ name: string; x: number; y: number; nextTier: string; readyInMs: number }>;
  /** Time until the coin for the next Manifest is there; undefined when it already is, or coin isn't coming in. */
  manifestInMs?: number | undefined;
  /** Victory holds that are running. */
  holds: ReadonlyArray<{ pathName: string; holderName: string; mine: boolean; remainingMs: number }>;
  truces: ReadonlyArray<{ name: string; endsInMs: number }>;
};

export type VisitForecast = {
  /** Soonest first; things without a time last. */
  items: ForecastItem[];
  /** The earliest thing worth coming back for. */
  returnIn?: { inMs: number; reason: string };
};

/** Town rows are capped so a wide empire does not bury the manpower and hold lines. */
export const FORECAST_TOWN_CAP = 3;
/** Nothing sooner than this is suggested as a time to come back: the player is still here. */
export const MIN_RETURN_MS = 15 * 60_000;

/** "40s", "45m", "7h 40m", "2d 3h": short enough for a phone row. */
export const formatAhead = (ms: number): string => {
  const seconds = Math.ceil(Math.max(0, ms) / 1000);
  if (seconds < 60) return `${Math.max(1, seconds)}s`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 24 * 60) return minutes % 60 === 0 ? `${minutes / 60}h` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  const hours = Math.round(minutes / 60);
  return hours % 24 === 0 ? `${hours / 24}d` : `${Math.floor(hours / 24)}d ${hours % 24}h`;
};

const count = (n: number): string => n.toLocaleString("en-US");

const RETURN_REASON: Partial<Record<ForecastKind, string>> = {
  builds: "your slots are free again",
  manpower_batch: "the next manpower batch lands",
  manpower_full: "manpower is full",
  town_ready: "a town can be upgraded",
  manifest: "you can afford your next Manifest",
  hold_own: "your hold is about to complete",
  hold_rival: "a rival's hold is about to complete",
  truce_end: "a truce ends"
};

/** Flags shown one per row before the rest fold into a count. */
export const FORECAST_FLAG_CAP = 3;

const flagText = (flag: NonNullable<ForecastInput["flags"]>[number]): string => {
  const at = `Flag (${flag.x}, ${flag.y})`;
  const fighting = flag.fightX !== undefined && flag.fightY !== undefined ? `, fighting at (${flag.fightX}, ${flag.fightY})` : "";
  if (flag.mode === "MARCH" && flag.targetX !== undefined && flag.targetY !== undefined) return `${at} is marching on (${flag.targetX}, ${flag.targetY})${fighting}`;
  return `${at} is advancing on nearby enemies${fighting}`;
};

/**
 * Fights and marches first: they are what is moving right now (2026-11-28 playtest: Ahead said "Nothing is
 * underway" while a march and a flag were active, because only builds, expansions and refills were listed).
 */
const combatItems = (input: ForecastInput): ForecastItem[] => {
  const flags = input.flags ?? [];
  const items: ForecastItem[] = flags.slice(0, FORECAST_FLAG_CAP).map((flag) => ({ kind: "flags", text: flagText(flag), focus: { x: flag.x, y: flag.y } }));
  const more = flags.length - FORECAST_FLAG_CAP;
  if (more > 0) items.push({ kind: "flags", text: `${more} more flag${more === 1 ? " is" : "s are"} marching or advancing` });
  const attacks = input.attacks ?? 0;
  if (attacks > 0) items.push({ kind: "attacks", text: `${count(attacks)} attack${attacks === 1 ? " is" : "s are"} under way` });
  return items;
};

const workItems = (input: ForecastInput): ForecastItem[] => {
  const items: ForecastItem[] = combatItems(input);
  const running = input.active.filter((slot) => !slot.paused);
  const paused = input.active.length - running.length;
  const only = running[0];
  if (running.length === 1 && only) {
    // Overdue and waiting on the server's word: no made-up second count.
    const when = only.remainingMs > 0 ? `finishes in ${formatAhead(only.remainingMs)}` : "is finishing";
    items.push({ kind: "builds", text: `${only.label} at (${only.x}, ${only.y}) ${when}`, inMs: only.remainingMs, focus: { x: only.x, y: only.y } });
  } else if (running.length > 1) {
    const last = Math.max(...running.map((slot) => slot.remainingMs));
    items.push({ kind: "builds", text: `${running.length} builds and garrisons finish within ${formatAhead(last)}`, inMs: last });
  }
  if (paused > 0) items.push({ kind: "paused", text: `${paused} build${paused === 1 ? " is" : "s are"} paused by an attack on the tile` });
  if (input.queued > 0) items.push({ kind: "queue", text: `${count(input.queued)} more queued: ${input.queuedNeedsManpower ? `the next waits for ${count(input.queuedNeedsManpower)} manpower` : "each starts when a slot is free"}` });
  if (input.planned > 0) items.push({ kind: "planned", text: `${count(input.planned)} more planned past the queue: ${input.planned === 1 ? "it starts" : "they start"} only while the game is open` });
  const { total, paused: waiting, held = 0 } = input.expansions;
  if (total > 0 && held >= total) {
    // None of them is claiming: "keep claiming" was false (first-15 playtest round 2). The tracker says why per row.
    items.push({ kind: "expansions", text: `${total} queued expansion${total === 1 ? " is" : "s are"} held up: see the tracker` });
  } else if (total > 0) {
    const parts = [...(waiting > 0 ? [waiting === total ? "waiting for manpower" : `${waiting} waiting for manpower`] : []), ...(held > 0 ? [`${held} held up`] : [])];
    const note = parts.length > 0 ? ` (${parts.join(", ")})` : "";
    items.push({ kind: "expansions", text: `${total} queued expansion${total === 1 ? " keeps" : "s keep"} claiming toward ${total === 1 ? "its target" : "their targets"}${note}` });
  }
  return items;
};

const manpowerItems = (manpower: ForecastInput["manpower"]): ForecastItem[] => {
  if (manpower.current >= manpower.cap) return [];
  const items: ForecastItem[] = [];
  const { nextBatchInMs, nextBatchGain, fullInMs } = manpower;
  // One batch that fills the pool is the "full" line; the batch line would say the same thing twice.
  const batchFills = nextBatchInMs !== undefined && fullInMs !== undefined && fullInMs <= nextBatchInMs;
  if (nextBatchInMs !== undefined && nextBatchGain !== undefined && nextBatchGain > 0 && !batchFills) {
    items.push({ kind: "manpower_batch", text: `Next manpower batch +${count(Math.round(nextBatchGain))} in ${formatAhead(nextBatchInMs)}`, inMs: nextBatchInMs });
  }
  if (fullInMs !== undefined) items.push({ kind: "manpower_full", text: `Manpower full in ${formatAhead(fullInMs)}`, inMs: fullInMs });
  return items;
};

export const visitForecast = (input: ForecastInput): VisitForecast => {
  const towns = [...input.towns].sort((a, b) => a.readyInMs - b.readyInMs).slice(0, FORECAST_TOWN_CAP).map((town): ForecastItem => ({
    kind: "town_ready", text: `${town.name} can be upgraded to ${town.nextTier} in about ${formatAhead(town.readyInMs)}`, inMs: town.readyInMs, focus: { x: town.x, y: town.y }
  }));
  const holds = input.holds.map((hold): ForecastItem => hold.mine
    ? { kind: "hold_own", text: `Your ${hold.pathName} hold wins the Sector Contest in ${formatAhead(hold.remainingMs)} if it stands`, inMs: hold.remainingMs, open: "ranks" }
    : { kind: "hold_rival", text: `${hold.holderName}'s ${hold.pathName} hold wins the Sector Contest in ${formatAhead(hold.remainingMs)} unless it is broken`, inMs: hold.remainingMs, open: "ranks" });
  const truces = input.truces.map((truce): ForecastItem => ({ kind: "truce_end", text: `Truce with ${truce.name} ends in ${formatAhead(truce.endsInMs)}`, inMs: truce.endsInMs, open: "diplomacy" }));
  const manifest: ForecastItem[] = input.manifestInMs === undefined ? []
    : [{ kind: "manifest", text: `Coin for your next Manifest in about ${formatAhead(input.manifestInMs)}`, inMs: input.manifestInMs, open: "manifest" }];
  const items = [...workItems(input), ...manpowerItems(input.manpower), ...manifest, ...towns, ...holds, ...truces]
    .map((item, index) => ({ item, index }))
    .sort((a, b) => (a.item.inMs ?? Infinity) - (b.item.inMs ?? Infinity) || a.index - b.index)
    .map(({ item }) => item);
  // Slots are only free again when nothing is queued behind the running work and nothing is paused in a slot.
  const slotsFree = input.queued === 0 && input.planned === 0 && input.active.every((slot) => !slot.paused);
  // A hold about to decide the contest is a reason to stay, not to come back later.
  const holdImminent = input.holds.some((hold) => hold.remainingMs < MIN_RETURN_MS);
  const next = holdImminent ? undefined : items.find((item) =>
    item.inMs !== undefined && item.inMs >= MIN_RETURN_MS && RETURN_REASON[item.kind] !== undefined && (item.kind !== "builds" || slotsFree));
  const reason = next ? RETURN_REASON[next.kind] : undefined;
  return { items, ...(next && next.inMs !== undefined && reason ? { returnIn: { inMs: next.inMs, reason } } : {}) };
};
