// One alert per battle between regiments this House fought (shared regiments/regiment-battle.ts), from the
// REGIMENTS push's `battles`: who won, how many rounds, and what each side lost, with Show on map. The server keeps
// the last few battles and resends them on every push, so battles already announced are remembered by id in
// localStorage (bounded) and not repeated.
import { REGIMENT_GARRISON_RADIUS_TILES, type RegimentBattleReport } from "@border-empires/shared";
import { showActionMarker } from "../client-action-markers/client-action-markers.js";
import { noteBattleEnd } from "../client-battle-banner/client-battle-banner.js";
import { pushFeedEntry, type FeedMutableState } from "../client-alerts/client-alerts.js";

const STORAGE_KEY = "be.regiments.battlesSeen";
const SEEN_KEPT = 30;

const readSeen = (): string[] => {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
};

const writeSeen = (ids: string[]): void => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ids.slice(-SEEN_KEPT)));
  } catch {
    // Storage blocked: an alert may repeat after a reload, which is harmless.
  }
};

const n = (value: number): string => String(Math.round(value));

const LUCK_EVEN = 0.1;

/**
 * Why it went this way, from this House's side: the odds before the dice, what moved the edge, whose luck
 * mattered and how it ended (playtest 2026-12-26: "battle reports don't say why I lost").
 */
export const regimentBattleWhyText = (battle: RegimentBattleReport): string => {
  const why = battle.why;
  if (!why) return "";
  const attacking = battle.side === "ATTACKER";
  const odds = Math.round((attacking ? why.winChance : 1 - why.winChance) * 100);
  const ours = attacking ? why.attackerLuck : why.defenderLuck;
  const theirs = attacking ? why.defenderLuck : why.attackerLuck;
  const luck = Math.abs(ours - theirs) < LUCK_EVEN ? "Luck even" : ours > theirs ? "Luck with you" : "Luck against you";
  const edge = attacking ? why.edge : 1 / Math.max(0.01, why.edge);
  // Each factor as this House felt it: the attacker's Fort ×0.67 is the defender's Fort ×1.5.
  const factors = why.factors.map((f) => `${f.label} ×${Math.round((attacking ? f.mult : 1 / Math.max(0.01, f.mult)) * 100) / 100}`);
  const edgeText = `edge ×${Math.round(edge * 100) / 100}${factors.length ? ` (${factors.join(", ")})` : ""}`;
  const ran = attacking ? battle.attackerStart - battle.attackerLoss : 0;
  const ended = why.ended === "GAVE_UP" ? "The attack gave up after the last round." : battle.won ? "Their morale broke." : `Your morale broke.${ran > 0 ? ` ${n(ran)} got away.` : ""}`;
  return `Odds ${odds}% · ${edgeText} · ${luck} (${ours.toFixed(2)} vs ${theirs.toFixed(2)}). ${ended}`;
};

/** The alert text for one battle, from this House's side. `foe`: the other House's name, when known. */
export const regimentBattleAlert = (battle: RegimentBattleReport, foe?: string): { title: string; text: string } => {
  const where = `(${battle.x}, ${battle.y})`;
  const theirs = battle.regiments > 0 ? `garrison ${n(battle.militia)}, ${battle.regiments} regiment${battle.regiments === 1 ? "" : "s"}` : `garrison ${n(battle.militia)}`;
  const rounds = `${battle.rounds} round${battle.rounds === 1 ? "" : "s"}`;
  if (battle.side === "ATTACKER") {
    return {
      title: battle.won ? `Battle won at ${where}` : `Battle lost at ${where}`,
      text: [`${rounds}. You lost ${n(battle.attackerLoss)} of ${n(battle.attackerStart)}. They lost ${n(battle.defenderLoss)} of ${n(battle.defenderStart)} (${theirs}).`, regimentBattleWhyText(battle)].filter(Boolean).join(" ")
    };
  }
  // One that fell guarding its home fills up again there: "destroyed" over "1 ready" read as two answers (six-player
  // playtest 2027-01-06, pt-grandparent).
  const refilling = battle.refilling ?? 0;
  const gone = battle.regimentsLost - refilling;
  const count = (n: number): string => `${n} regiment${n === 1 ? "" : "s"}`;
  const destroyed = `${gone > 0 ? ` ${count(gone)} destroyed.` : ""}${refilling > 0 ? ` ${count(refilling)} beaten, filling up again at home.` : ""}`;
  // Lost with the garrison alone: say what was missing (playtest 2026-12-27).
  const alone = !battle.won && battle.regiments === 0 ? ` No regiment was waiting within ${REGIMENT_GARRISON_RADIUS_TILES} tiles.` : "";
  return {
    // "Lost (430, 29) in battle" didn't say who took it (round 21, pt-warlord).
    title: battle.won ? `Held ${where}${foe ? ` against ${foe}` : ""}` : foe ? `${foe} took ${where}` : `Lost ${where} in battle`,
    text: [`${rounds}. You lost ${n(battle.defenderLoss)} of ${n(battle.defenderStart)} (${theirs}). They lost ${n(battle.attackerLoss)} of ${n(battle.attackerStart)}.${destroyed}${alone}`, regimentBattleWhyText(battle)].filter(Boolean).join(" ")
  };
};

/**
 * A battle's result on its tile: "Victory · lost 78 of 400". A win only reached the feed, which the new HUD doesn't
 * draw, so nothing on screen said a battle was won or what it cost (playtest 2026-12-27).
 */
export const regimentBattleMarkerLabel = (battle: RegimentBattleReport): string => {
  const attacking = battle.side === "ATTACKER";
  const word = attacking ? (battle.won ? "Victory" : "Beaten back") : battle.won ? "Held" : "Lost";
  const [loss, start] = attacking ? [battle.attackerLoss, battle.attackerStart] : [battle.defenderLoss, battle.defenderStart];
  return `${word} · lost ${n(loss)} of ${n(start)}`;
};

/** A result this recent still marks its tile; older ones (a reload, a reconnect) stay in the feed. */
const MARKER_FRESH_MS = 15_000;
const marked = new Map<string, { label: string; until: number }>();

/** The battle marker just raised on (x, y), so the fight's plain "Victory" doesn't replace it. */
export const recentBattleMarkerLabel = (x: number, y: number, nowMs = Date.now()): string | undefined => {
  const entry = marked.get(`${x},${y}`);
  return entry && entry.until > nowMs ? entry.label : undefined;
};

/** Coin just won on a tile: the server sends the fight's result, which has it, before the battle's report. */
const coinWon = new Map<string, { suffix: string; until: number }>();

/** Keeps a won fight's " · +35 coin" for the battle marker about to replace its own. */
export const noteBattleCoinWon = (x: number, y: number, suffix: string, nowMs = Date.now()): void => {
  for (const [key, entry] of coinWon) if (entry.until <= nowMs) coinWon.delete(key);
  if (suffix) coinWon.set(`${x},${y}`, { suffix, until: nowMs + MARKER_FRESH_MS });
};

const takeCoinWon = (battle: RegimentBattleReport, nowMs: number): string => {
  if (battle.side !== "ATTACKER" || !battle.won) return "";
  const key = `${battle.x},${battle.y}`;
  const entry = coinWon.get(key);
  coinWon.delete(key);
  return entry && entry.until > nowMs ? entry.suffix : "";
};

const markBattle = (battle: RegimentBattleReport, nowMs: number): void => {
  for (const [key, entry] of marked) if (entry.until <= nowMs) marked.delete(key);
  const attacking = battle.side === "ATTACKER";
  // A tile lost in battle has its own alert; the banner is for the fights you started and the ones you held.
  if (attacking || battle.won) {
    noteBattleEnd({
      x: battle.x, y: battle.y, end: !attacking ? "held" : battle.won ? "won" : "lost", place: "", coin: 0,
      loss: attacking ? battle.attackerLoss : battle.defenderLoss,
      theirs: attacking ? battle.defenderLoss : battle.attackerLoss,
      ...(battle.why ? { odds: attacking ? battle.why.winChance : 1 - battle.why.winChance } : {})
    }, nowMs);
  }
  const label = regimentBattleMarkerLabel(battle);
  marked.set(`${battle.x},${battle.y}`, { label, until: nowMs + MARKER_FRESH_MS });
  showActionMarker(battle.x, battle.y, `${label}${takeCoinWon(battle, nowMs)}`, nowMs);
};

/** Pushes an alert for each battle not announced before, and marks its tile; returns how many. */
export const announceRegimentBattles = (state: FeedMutableState & { playerNames?: ReadonlyMap<string, string> }, battles: readonly RegimentBattleReport[] | undefined, serverNow = Date.now()): number => {
  if (!battles?.length) return 0;
  const seen = readSeen();
  const known = new Set(seen);
  let announced = 0;
  // Oldest first, so the newest ends on top of the feed.
  for (const battle of [...battles].reverse()) {
    const key = `${battle.id}:${battle.side}`;
    if (known.has(key)) continue;
    known.add(key);
    seen.push(key);
    const { title, text } = regimentBattleAlert(battle, battle.foeId ? state.playerNames?.get(battle.foeId) : undefined);
    pushFeedEntry(state, { title, text, type: "combat", severity: battle.won ? "success" : "warn", at: battle.at, focusX: battle.x, focusY: battle.y, actionLabel: "Show on map" });
    if (serverNow - battle.at < MARKER_FRESH_MS) markBattle(battle, Date.now());
    announced += 1;
  }
  if (announced > 0) writeSeen(seen);
  return announced;
};
