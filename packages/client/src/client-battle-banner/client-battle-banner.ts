// The end of a battle, said properly (standing regiments, staging only). Six-player playtest 2026-12-29: four of six
// waited minutes for a fight and got one fading line, "March: +10 tiles, −350 MP" ("The battle would have had a
// moment"), and "89%, then Beaten back, and nothing about why". A banner under the top bar names what was taken, the
// odds it had and what the regiments lost. It covers no controls and asks for nothing: it goes by itself, and a tap
// shows the tile. It is for fights over garrisoned ground only (camps, towns, forts, garrisons), so a sweep of frontier
// stays quiet; battles that end close together share one banner.
//
// Bounded: one banner, holding at most the battles that ended while it was up (MAX_BATTLES).
import { mapSheetOpen, noticeModalOpen } from "../client-notice-gate/client-notice-gate.js";
import { armyNotice, dismissArmyNotice } from "./client-army-notice.js";
import { drawFightLook, fightLookAt, fightLookHtml, type WatchedFight } from "./client-battle-course.js";
import "./client-battle-banner.css";

export const BATTLE_BANNER_MS = 9_000;
/** A town or camp taken, or an attack on one beaten back (six-player playtest 2027-01-06, pt-oldphone nearly missed it), stays up longer, or until tapped: two players looked away for nine seconds and never saw their win (six-player playtest 2027-01-03, pt-warlord and pt-predator). */
export const PLACE_TAKEN_BANNER_MS = 30_000;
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
  /** Said in place of the losses, when the player did not attack: "Their attack failed". */
  note?: string | undefined;
  /** Lost, and the army it came from goes again by itself. */
  again?: boolean | undefined;
  /** The player's own chance before the dice. */
  odds?: number | undefined;
};

/** Odds the server gave a fight when it started, by target: its result no longer carries them. The oldest go first. */
const ODDS_KEPT = 64;
const startedOdds = new Map<string, { winChance: number; endsAt: number }>();

export const noteFightOdds = (target: { x: number; y: number }, winChance: number | undefined, endsAt = 0): void => {
  if (winChance === undefined || !Number.isFinite(winChance)) return;
  const key = `${target.x},${target.y}`;
  startedOdds.delete(key);
  startedOdds.set(key, { winChance, endsAt });
  if (startedOdds.size > ODDS_KEPT) startedOdds.delete(startedOdds.keys().next().value as string);
};

/** The odds of the fight that just ended at `target`, once. */
export const takeFightOdds = (target: { x: number; y: number }): number | undefined => {
  const key = `${target.x},${target.y}`;
  const odds = startedOdds.get(key)?.winChance;
  startedOdds.delete(key);
  return odds;
};

/** The odds of the player's own fight under way at `target`; undefined once it is over. */
export const fightOddsNow = (target: { x: number; y: number }, nowMs = Date.now()): number | undefined => {
  const started = startedOdds.get(`${target.x},${target.y}`);
  return started && nowMs < started.endsAt ? started.winChance : undefined;
};

/** "Odds were 92%: bad luck." for a fight's report. */
export const fightOddsSentence = (odds: number | undefined, won: boolean): string => {
  if (odds === undefined) return "";
  const pct = Math.min(99, Math.max(1, Math.round(odds * 100)));
  const luck = !won && odds >= LIKELY ? ": bad luck" : won && odds < 1 - LIKELY ? ": against the odds" : "";
  return `Odds were ${pct}%${luck}.`;
};

let battles: Array<BannerBattle & { at: number }> = [];
let shownFrom: number | undefined;
const bannerMs = (): number => (battles.some((b) => b.end !== "held" && b.place) ? PLACE_TAKEN_BANNER_MS : BATTLE_BANNER_MS);

/** A flag's fight under way. A march takes minutes and its fight 15 seconds, so players missed their own battle (six-player playtest 2026-12-31: three of six). */
export type BannerFight = WatchedFight & { place: string; /** The player ordered this attack themselves. */ ordered?: boolean };
let fight: BannerFight | undefined;
let fightNotedAt = -Infinity;
/** Plain garrisoned tiles fall one after another on a march: only the first of a sweep is announced. An attack the player ordered always is (six-player playtest 2027-01-01, pt-predator: no card for a war's fights). */
export const FIGHT_SWEEP_MS = 2 * 60_000;

export const noteFightStart = (next: BannerFight, nowMs = Date.now()): void => {
  const sweeping = nowMs - fightNotedAt < FIGHT_SWEEP_MS;
  fightNotedAt = nowMs;
  if (!next.place && sweeping && !next.ordered) return;
  fight = next;
};
let rankUps: string[] = [];
const MAX_RANK_UPS = 3;

/** "3rd Regiment is now Veteran": goes on the banner of the battle that did it. */
export const noteRankUp = (text: string): void => {
  rankUps = [...rankUps, text].slice(-MAX_RANK_UPS);
};

/** Adds a battle's end, or fills in one already there: the fight's result and the battle's report come separately. */
export const noteBattleEnd = (battle: BannerBattle, nowMs = Date.now()): void => {
  if (fight?.x === battle.x && fight.y === battle.y) fight = undefined;
  const known = battles.find((b) => b.x === battle.x && b.y === battle.y && b.end === battle.end && nowMs - b.at < PLACE_TAKEN_BANNER_MS);
  if (known) {
    known.place = known.place || battle.place;
    known.loss = Math.max(known.loss, battle.loss);
    known.coin = Math.max(known.coin, battle.coin);
    known.theirs = known.theirs ?? battle.theirs;
    known.odds = known.odds ?? battle.odds;
    known.again = known.again || battle.again;
    return;
  }
  if (shownFrom !== undefined) shownFrom = nowMs;
  battles = [...battles, { ...battle, at: nowMs }].slice(-MAX_BATTLES);
};

const clearEnded = (): void => {
  battles = [];
  rankUps = [];
  shownFrom = undefined;
};

/** A tap: what is up goes; the sweep it belongs to stays announced. */
const dismissShown = (): void => {
  clearEnded();
  fight = undefined;
};

export const dismissBattleBanner = (): void => {
  dismissShown();
  fightNotedAt = -Infinity;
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
  const note = list.length === 1 ? last.note : undefined;
  const paid = [loss < 1 && note ? note : loss >= 1 ? `your regiments lost ${Math.round(loss)}` : "no losses", theirs >= 1 ? `theirs ${Math.round(theirs)}` : "", coin > 0 ? `+${coin} coin` : "", ...ranks];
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
  const line = last.end === "won" ? `${at(last)} taken` : last.end === "lost" ? `${at(last)} stood${last.again ? " · your army goes again" : ""}` : `${at(last)} stood firm`;
  return { title: word, line, detail: join([oddsText(last), ...paid]), tone: last.end === "lost" ? "lost" : "won" };
};

/** The battles to show now; starts the banner's clock on the first frame the player can see it. */
const visibleBattles = (nowMs: number, canSee: boolean): readonly BannerBattle[] => {
  if (shownFrom !== undefined && nowMs - shownFrom >= bannerMs()) clearEnded();
  if (shownFrom === undefined) battles = battles.filter((b) => nowMs - b.at < BATTLE_BANNER_STALE_MS);
  if (!canSee || battles.length === 0) return [];
  shownFrom ??= nowMs;
  return battles;
};

/** True while a battle the player won is on the banner, and no attack on the player is newer (`lastAttackAt`). */
export const victoryShowing = (nowMs: number, lastAttackAt = 0): boolean => shownFrom !== undefined && nowMs - shownFrom < bannerMs() && battles.some((b) => b.end !== "lost" && b.at >= lastAttackAt);

/**
 * On a phone the card waits for the tile sheet to close, and players in a flag's sheet never saw their own win (round 21,
 * pt-techtree and pt-explorer). One line of it shows on the map left above the sheet meanwhile; the card still comes after.
 */
const sheetUnderStrip = (doc: Document, mapShown: boolean): HTMLElement | null =>
  mapShown && doc.body.classList.contains("hud-v2-compact") && !noticeModalOpen(doc) && !doc.querySelector("#hud-v2-build:not([hidden])") ? doc.querySelector<HTMLElement>("#hud-v2-tile:not([hidden])") : null;

/** The fight to announce now; a battle that ended goes first. */
const visibleFight = (nowMs: number, canSee: boolean): BannerFight | undefined => {
  if (fight && nowMs >= fight.endsAt) fight = undefined;
  return canSee && fight && nowMs >= (fight.startsAt ?? 0) ? fight : undefined;
};

export const fightBannerText = (now: BannerFight): { title: string; line: string; detail: string; tone: "won" } => ({
  title: "Battle joined",
  line: now.place || `(${now.x}, ${now.y})`,
  detail: `${now.odds === undefined ? "" : `Odds were ${Math.min(99, Math.max(1, Math.round(now.odds * 100)))}% · `}${now.odds === undefined ? "Tap" : "tap"} to see where`,
  tone: "won"
});

const esc = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const SLOT_ID = "battle-banner";

/** How often a fight under way is redrawn; the HUD itself draws only when something changes. */
const FIGHT_TICK_MS = 400;
let ticking: ReturnType<typeof setTimeout> | undefined;

/** Draws or clears the banner under the HUD's top bar. Its tap is the HUD's own "show this tile" (data-hud-v2-focus-x). */
export const syncBattleBanner = (doc: Document, mapShown: boolean, nowMs = Date.now()): void => {
  // It covered the title of the next sheet the player opened (six-player playtest 2027-01-05, pt-explorer).
  const canSee = mapShown && !mapSheetOpen(doc) && !noticeModalOpen(doc);
  const host = doc.getElementById("hud-v2-bar")?.parentElement;
  if (!host) return;
  const sheet = canSee ? null : sheetUnderStrip(doc, mapShown);
  const seen = visibleBattles(nowMs, canSee);
  const list = sheet ? battles.filter((b) => nowMs - b.at < PLACE_TAKEN_BANNER_MS) : seen;
  const started = list.length > 0 ? undefined : visibleFight(nowMs, canSee || sheet !== null);
  // A battle and a fight are over in seconds; what the army has to say waits behind them.
  const notice = list.length > 0 || started ? undefined : armyNotice(nowMs, canSee);
  const text = started ? fightBannerText(started) : battleBannerText(list, rankUps) ?? notice;
  let slot = doc.getElementById(SLOT_ID);
  if (!slot) {
    if (!text) return;
    slot = doc.createElement("div");
    slot.id = SLOT_ID;
    slot.setAttribute("role", "status");
    slot.addEventListener("click", () => setTimeout(slot?.dataset.notice ? dismissArmyNotice : dismissShown, 0));
    host.append(slot);
  }
  const last = started ?? list[list.length - 1] ?? notice;
  if (notice) slot.dataset.notice = "army";
  else delete slot.dataset.notice;
  const look = started ? fightLookAt(started, nowMs) : undefined;
  const html = text && last
    ? `<button type="button" class="battle-banner battle-banner-${text.tone}${sheet ? " battle-banner-strip" : ""}" data-hud-v2-focus-x="${last.x}" data-hud-v2-focus-y="${last.y}"><span class="battle-banner-title">${esc(text.title)}</span><span class="battle-banner-line">${esc(text.line)}</span>${fightLookHtml(look)}<span class="battle-banner-detail">${esc(text.detail)}</span></button>`
    : "";
  if (slot.dataset.html !== html) {
    slot.innerHTML = html;
    slot.dataset.html = html;
  }
  drawFightLook(slot, look);
  clearTimeout(ticking);
  if (look) ticking = setTimeout(() => syncBattleBanner(doc, mapShown), FIGHT_TICK_MS);
  slot.hidden = html === "";
  // Never over the sheet: a tall one leaves no room for the line.
  if (sheet && !slot.hidden && slot.getBoundingClientRect().bottom > sheet.getBoundingClientRect().top) slot.hidden = true;
  // The guide's card waits behind it (client-battle-banner.css): both sit under the top bar on a phone.
  doc.body.classList.toggle("battle-banner-up", !slot.hidden);
};
