// The end of a battle, said properly (standing regiments, staging only). Six-player playtest 2026-12-29: four of six
// waited minutes for a fight and got one fading line, "March: +10 tiles, −350 MP" ("The battle would have had a
// moment"), and "89%, then Beaten back, and nothing about why". A banner under the top bar names what was taken, the
// odds it had and what the regiments lost. It covers no controls and asks for nothing: it goes by itself, and a tap
// shows the tile. It is for fights over garrisoned ground only (camps, towns, forts, garrisons), so a sweep of frontier
// stays quiet; battles that end close together share one banner.
//
// Bounded: one banner, holding at most the battles that ended while it was up (MAX_BATTLES).
import "./client-battle-banner.css";

export const BATTLE_BANNER_MS = 9_000;
/** It waits this long for the player to come back to the map (a minute was too short: pt-oldphone, 2026-12-29); after that the battle stays in the Chronicle. */
export const BATTLE_BANNER_STALE_MS = 10 * 60_000;
const MAX_BATTLES = 20;
/** Odds this good, lost, are bad luck; this poor, won, are good luck. */
const LIKELY = 0.6;

export type BannerBattle = {
  x: number;
  y: number;
  /** won/lost: the player attacked; held: the player's tile stood. */
  end: "won" | "lost" | "held";
  /** "Insurgent camp", "Hobble", "AFC"; "" for plain garrisoned ground. */
  place: string;
  /** Strength the player's side lost. */
  loss: number;
  /** Strength the other side lost, once the battle's report says. */
  theirs?: number | undefined;
  coin: number;
  /** The player's own chance before the dice. */
  odds?: number | undefined;
};

/** Odds the server gave a fight when it started, by target: its result no longer carries them. The oldest go first. */
const ODDS_KEPT = 64;
const startedOdds = new Map<string, number>();

export const noteFightOdds = (target: { x: number; y: number }, winChance: number | undefined): void => {
  if (winChance === undefined || !Number.isFinite(winChance)) return;
  const key = `${target.x},${target.y}`;
  startedOdds.delete(key);
  startedOdds.set(key, winChance);
  if (startedOdds.size > ODDS_KEPT) startedOdds.delete(startedOdds.keys().next().value as string);
};

/** The odds of the fight that just ended at `target`, once. */
export const takeFightOdds = (target: { x: number; y: number }): number | undefined => {
  const key = `${target.x},${target.y}`;
  const odds = startedOdds.get(key);
  startedOdds.delete(key);
  return odds;
};

let battles: Array<BannerBattle & { at: number }> = [];
let shownFrom: number | undefined;
let rankUps: string[] = [];
const MAX_RANK_UPS = 3;

/** "3rd Regiment is now Veteran": goes on the banner of the battle that did it. */
export const noteRankUp = (text: string): void => {
  rankUps = [...rankUps, text].slice(-MAX_RANK_UPS);
};

/** Adds a battle's end, or fills in one already there: the fight's result and the battle's report come separately. */
export const noteBattleEnd = (battle: BannerBattle, nowMs = Date.now()): void => {
  const known = battles.find((b) => b.x === battle.x && b.y === battle.y && b.end === battle.end && nowMs - b.at < BATTLE_BANNER_MS);
  if (known) {
    known.place = known.place || battle.place;
    known.loss = Math.max(known.loss, battle.loss);
    known.coin = Math.max(known.coin, battle.coin);
    known.theirs = known.theirs ?? battle.theirs;
    known.odds = known.odds ?? battle.odds;
    return;
  }
  if (shownFrom !== undefined) shownFrom = nowMs;
  battles = [...battles, { ...battle, at: nowMs }].slice(-MAX_BATTLES);
};

export const dismissBattleBanner = (): void => {
  battles = [];
  rankUps = [];
  shownFrom = undefined;
};

const at = (battle: BannerBattle): string => battle.place || `(${battle.x}, ${battle.y})`;

const oddsText = (battle: BannerBattle): string => {
  if (battle.odds === undefined) return "";
  const pct = Math.min(99, Math.max(1, Math.round(battle.odds * 100)));
  const luck = battle.end === "lost" ? (battle.odds >= LIKELY ? " · bad luck" : "") : battle.odds < 1 - LIKELY ? " · against the odds" : "";
  return `Odds ${pct}%${luck}`;
};

/** The banner's words; undefined with nothing to say. */
export const battleBannerText = (list: readonly BannerBattle[], ranks: readonly string[] = []): { title: string; line: string; detail: string; tone: "won" | "lost" } | undefined => {
  const last = list[list.length - 1];
  if (!last) return undefined;
  const loss = list.reduce((sum, b) => sum + b.loss, 0);
  const coin = list.reduce((sum, b) => sum + b.coin, 0);
  const theirs = list.reduce((sum, b) => sum + (b.theirs ?? 0), 0);
  const paid = [loss >= 1 ? `your regiments lost ${Math.round(loss)}` : "no losses", theirs >= 1 ? `theirs ${Math.round(theirs)}` : "", coin > 0 ? `+${coin} coin` : "", ...ranks];
  const join = (parts: string[]): string => {
    const text = parts.filter(Boolean).join(" · ");
    return text.charAt(0).toUpperCase() + text.slice(1);
  };
  if (list.length > 1) {
    const good = list.filter((b) => b.end !== "lost");
    const named = [...new Set(good.map((b) => b.place).filter(Boolean))];
    return {
      title: good.length === list.length ? `${list.length} battles won` : `${good.length} of ${list.length} battles won`,
      line: named.length > 0 ? `${named.slice(0, 2).join(" and ")}${named.length > 2 ? ` and ${named.length - 2} more` : ""}` : `Last at (${last.x}, ${last.y})`,
      detail: join(paid),
      tone: good.length * 2 >= list.length ? "won" : "lost"
    };
  }
  const word = { won: "Victory", lost: "Beaten back", held: "Held" }[last.end];
  const line = last.end === "won" ? `${at(last)} taken` : last.end === "lost" ? `${at(last)} stood` : `${at(last)} stood firm`;
  return { title: word, line, detail: join([oddsText(last), ...paid]), tone: last.end === "lost" ? "lost" : "won" };
};

/** The battles to show now; starts the banner's clock on the first frame the player can see it. */
const visibleBattles = (nowMs: number, canSee: boolean): readonly BannerBattle[] => {
  if (shownFrom !== undefined && nowMs - shownFrom >= BATTLE_BANNER_MS) dismissBattleBanner();
  if (shownFrom === undefined) battles = battles.filter((b) => nowMs - b.at < BATTLE_BANNER_STALE_MS);
  if (!canSee || battles.length === 0) return [];
  shownFrom ??= nowMs;
  return battles;
};

const esc = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const SLOT_ID = "battle-banner";

/** Draws or clears the banner under the HUD's top bar. Its tap is the HUD's own "show this tile" (data-hud-v2-focus-x). */
export const syncBattleBanner = (doc: Document, canSee: boolean, nowMs = Date.now()): void => {
  const host = doc.getElementById("hud-v2-bar")?.parentElement;
  if (!host) return;
  const list = visibleBattles(nowMs, canSee);
  const text = battleBannerText(list, rankUps);
  let slot = doc.getElementById(SLOT_ID);
  if (!slot) {
    if (!text) return;
    slot = doc.createElement("div");
    slot.id = SLOT_ID;
    slot.setAttribute("role", "status");
    slot.addEventListener("click", () => setTimeout(dismissBattleBanner, 0));
    host.append(slot);
  }
  const last = list[list.length - 1];
  const html = text && last
    ? `<button type="button" class="battle-banner battle-banner-${text.tone}" data-hud-v2-focus-x="${last.x}" data-hud-v2-focus-y="${last.y}"><span class="battle-banner-title">${esc(text.title)}</span><span class="battle-banner-line">${esc(text.line)}</span><span class="battle-banner-detail">${esc(text.detail)}</span></button>`
    : "";
  if (slot.dataset.html !== html) {
    slot.innerHTML = html;
    slot.dataset.html = html;
  }
  slot.hidden = html === "";
  // The guide's card waits behind it (client-battle-banner.css): both sit under the top bar on a phone.
  doc.body.classList.toggle("battle-banner-up", !slot.hidden);
};
