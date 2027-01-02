// The top of the Chronicle's Yours view for a returning player: what changed
// since they last looked, in up to four short statements. What the player's own
// orders produced comes first, then what was taken from them (visit loop report,
// docs/visit-as-a-turn.md §2.1). Labelled "Since you
// last looked", "While you were away" after a night away, or "Last 36 hours only" after a longer absence: "Since you left" read wrong mid-session (Playtest Run 4).
// Playtesters had to piece "lost 129 tiles, all 4 towns, respawned" together from ~15 rows.
// Built only from the timeline the rows already use, plus the respawn notice
// the client already holds (state.respawnNotice).

import type { PersonalActivityCard, PersonalActivityTileFeatureCount, PersonalActivityTimeline } from "@border-empires/game-domain";
import { plural, roundedAmount, type PlayerNameLookup } from "../client-activity-dashboard/client-activity-dashboard-names.js";
import { headlineFigureCards, headlineLineHtml, joinedParts, type HeadlinePart } from "./client-hud-v2-chronicle-headline-figures.js";
import { ownBattles, ownBattlesLine } from "./client-hud-v2-chronicle-battles.js";
import { lostArmiesLine, withoutRegimentsLost } from "./client-hud-v2-chronicle-lost-army.js";
import { openMarchParts, type OpenMarch } from "./client-hud-v2-chronicle-open-marches.js";
import { isPlanetaryDefenseOwnerId } from "../client-planetary-defense-style.js";
import { awayDurationText, awayNewsSince, awayNewsUntil, longAbsenceUnseen, welcomeBackLines, type WelcomeBackSummary } from "../client-welcome-back/client-welcome-back.js";

/** The parts of a respawn notice the headline reads (client-types.ts PlayerRespawnNotice). */
export type ChronicleRespawn = { at: number; reasonCode: string; spawnTileKey?: string | undefined };

export type ChronicleHeadlineInput = {
  me: string;
  timeline: PersonalActivityTimeline;
  /** The read watermark when the Chronicle opened. */
  awaySince: number;
  respawn?: ChronicleRespawn | undefined;
  nameOf: PlayerNameLookup;
  /** The server's WELCOME_BACK summary; shown when it arrived after the watermark. */
  welcomeBack?: WelcomeBackSummary | undefined;
  /** "3 ready · 1 on a flag" (client-hud-v2-regiments.ts); absent while regiments are off or there are none. */
  regiments?: string | undefined;
  /** Marches ordered before this visit that have not reached their target. */
  openMarches?: readonly OpenMarch[] | undefined;
  /** The treasury and what the next Manifest costs, to say when the coin earned while away reached it. */
  manifest?: { gold: number; cost: number | undefined } | undefined;
};

export type ChronicleHeadlineTally = {
  tilesLost: number;
  tilesGained: number;
  townsLost: number;
  townsTaken: number;
  /** The one town taken, by name. */
  townTakenName?: string;
  /** Insurgent camps the player's attacks took. */
  campsTaken: number;
  afcsLost: number;
  /** The player's own builds that finished and waystations they activated. */
  buildingsCompleted: number;
  waystationsActivated: number;
  /** Set when the empire was wiped out and given a new start since; coordinates when known. */
  newStart?: { x: number; y: number } | "unknown";
  coinRaided: number;
};

const afcCount = (features: readonly PersonalActivityTileFeatureCount[] | undefined): number =>
  (features ?? []).reduce((sum, feature) => sum + (feature.kind === "AFC" ? feature.count : 0), 0);

type Ground = { tilesLost: number; tilesGained: number; afcsLost: number };

/**
 * Tiles and AFCs one card moved. The aggregator gives each flip to one card
 * (a capture explained by an attack is not also on a territory card), so the
 * cards' counts add up without double counting.
 */
const cardGround = (card: PersonalActivityCard, me: string): Ground => {
  switch (card.kind) {
    case "TERRITORY_FLIP_GROUP":
      return card.direction === "LOST"
        ? { tilesLost: card.tileCount, tilesGained: 0, afcsLost: afcCount(card.features) }
        : { tilesLost: 0, tilesGained: card.tileCount, afcsLost: 0 };
    case "COMBAT": {
      const mine = card.attackerId === me;
      const captured = card.attackerWon ? 1 : 0;
      const seized = card.originSeized ? 1 : 0;
      return mine
        ? { tilesLost: seized, tilesGained: captured, afcsLost: seized ? afcCount(card.seizedOriginFeatures) : 0 }
        : { tilesLost: captured, tilesGained: seized, afcsLost: captured ? afcCount(card.capturedFeatures) : 0 };
    }
    case "COMBAT_GROUP":
      return card.role === "ATTACKER"
        ? { tilesLost: card.originsSeized, tilesGained: card.captures, afcsLost: afcCount(card.seizedOriginFeatures) }
        : { tilesLost: card.captures, tilesGained: card.originsSeized, afcsLost: afcCount(card.capturedFeatures) };
    case "SIEGE":
      return { tilesLost: card.outcome === "FELL" ? 1 : 0, tilesGained: card.originsSeized, afcsLost: card.outcome === "FELL" ? afcCount(card.capturedFeatures) : 0 };
    default:
      return { tilesLost: 0, tilesGained: 0, afcsLost: 0 };
  }
};

/** Coin taken from the player by one card's raids (sieges carry no coin figure). */
const cardCoinRaided = (card: PersonalActivityCard, me: string): number => {
  if (card.kind === "COMBAT") return card.defenderId === me ? card.defenderGoldLoss : 0;
  if (card.kind === "COMBAT_GROUP") return card.role === "DEFENDER" ? card.defenderGoldLoss : 0;
  return 0;
};

/** Insurgent camps one card took: a camp is the Insurgents' only garrisoned tile. */
const cardCampsTaken = (card: PersonalActivityCard, me: string): number => {
  if (card.kind === "COMBAT") return card.attackerId === me && card.attackerWon && card.targetWasSettled && isPlanetaryDefenseOwnerId(card.defenderId) ? 1 : 0;
  return card.kind === "COMBAT_GROUP" && card.role === "ATTACKER" ? card.campsTaken ?? 0 : 0;
};

/** Manpower one card's attacks cost the player. */
const ownAttackCost = (card: PersonalActivityCard, me: string): number =>
  (card.kind === "COMBAT" && card.attackerId === me) || (card.kind === "COMBAT_GROUP" && card.role === "ATTACKER") ? card.manpowerLoss : 0;

const parseTileKey = (key: string | undefined): { x: number; y: number } | undefined => {
  const [x, y] = (key ?? "").split(",").map(Number);
  return Number.isFinite(x) && Number.isFinite(y) && key ? { x: x as number, y: y as number } : undefined;
};

/**
 * Counts since `awaySince`. When the player was away for the whole window the
 * timeline's own summary counts are used: they count distinct tiles over every
 * flip, including cards the 100-card cap dropped. Otherwise only the cards
 * after the watermark count.
 */
export const chronicleHeadlineTally = (input: ChronicleHeadlineInput): ChronicleHeadlineTally => {
  const { me, timeline, awaySince } = input;
  const recent = timeline.cards.filter((card) => card.occurredAt > awaySince);
  const wholeWindow = awaySince <= timeline.from;
  const ground = recent.reduce<Ground>((sum, card) => {
    const g = cardGround(card, me);
    return { tilesLost: sum.tilesLost + g.tilesLost, tilesGained: sum.tilesGained + g.tilesGained, afcsLost: sum.afcsLost + g.afcsLost };
  }, { tilesLost: 0, tilesGained: 0, afcsLost: 0 });
  const townsLostCards = recent.filter((card) => card.kind === "TOWN_LOST").length;
  const townNames = recent.flatMap((card) => (card.kind === "TOWN_CAPTURED" ? [card.townName] : []));
  const townsTakenCards = townNames.length;
  const builtCards = recent.filter((card) => card.kind === "BUILDING_COMPLETED").length;
  const waystationCards = recent.filter((card) => card.kind === "WAYSTATION_ACTIVATED").length;
  // Truces that ended and offers that ran out are listed one by one in the
  // "While you were away" block under this one (client-hud-v2-chronicle-away-diplomacy.ts).
  const s = timeline.summary;
  const respawn = input.respawn;
  const wiped = respawn && respawn.reasonCode === "eliminated" && respawn.at > awaySince;
  return {
    tilesLost: wholeWindow ? s.tilesLost : ground.tilesLost,
    tilesGained: wholeWindow ? s.tilesClaimed : ground.tilesGained,
    townsLost: wholeWindow ? Math.max(s.townsLost, townsLostCards) : townsLostCards,
    townsTaken: wholeWindow ? Math.max(s.townsCaptured, townsTakenCards) : townsTakenCards,
    ...(townNames.length === 1 && townNames[0] ? { townTakenName: townNames[0] } : {}),
    campsTaken: recent.reduce((sum, card) => sum + cardCampsTaken(card, me), 0),
    afcsLost: wholeWindow ? Math.max(afcCount(s.featuresLost), ground.afcsLost) : ground.afcsLost,
    buildingsCompleted: wholeWindow ? Math.max(s.buildingsCompleted, builtCards) : builtCards,
    waystationsActivated: wholeWindow ? Math.max(s.waystationsActivated, waystationCards) : waystationCards,
    ...(wiped ? { newStart: parseTileKey(respawn.spawnTileKey) ?? "unknown" } : {}),
    coinRaided: roundedAmount(wholeWindow ? timeline.goldRaidedFromYou : recent.reduce((sum, card) => sum + cardCoinRaided(card, me), 0))
  };
};

const count = (n: number): string => n.toLocaleString("en-US");
const tiles = (n: number): string => `${count(n)} tile${n === 1 ? "" : "s"}`;

/** Up to four short statements, the player's own results first; none when nothing headline-worthy happened. */
export const chronicleHeadlineParts = (tally: ChronicleHeadlineTally): HeadlinePart[][] => {
  const lines: HeadlinePart[][] = [];
  const results: HeadlinePart[] = [];
  /** " · gained " after another result, "Gained " to open the line. */
  const opens = (verb: string): HeadlinePart => ({ text: results.length > 0 ? ` · ${verb} ` : `${verb[0]!.toUpperCase()}${verb.slice(1)} ` });
  if (tally.campsTaken > 0) results.push(opens("took"), { text: tally.campsTaken === 1 ? "an Insurgent camp" : `${tally.campsTaken} Insurgent camps`, figure: "camps" });
  if (tally.buildingsCompleted > 0) results.push(opens("built"), { text: plural(tally.buildingsCompleted, "structure"), figure: "built" });
  if (tally.waystationsActivated > 0) results.push(opens("activated"), { text: plural(tally.waystationsActivated, "waystation"), figure: "waystations" });
  const gained: HeadlinePart[] = [];
  if (tally.tilesGained > 0) gained.push({ text: tiles(tally.tilesGained), figure: "gained" });
  if (tally.townsTaken > 0) gained.push({ text: tally.townsTaken === 1 && tally.townTakenName ? tally.townTakenName : plural(tally.townsTaken, "town"), figure: "townsTaken" });
  if (gained.length > 0) results.push(opens("gained"), ...joinedParts(gained));
  if (results.length > 0) lines.push([...results, { text: "." }]);
  const lost: HeadlinePart[] = [];
  if (tally.tilesLost > 0) lost.push({ text: tiles(tally.tilesLost), figure: "lost" });
  if (tally.townsLost > 0) lost.push({ text: plural(tally.townsLost, "town"), figure: "townsLost" });
  // Named as the AFC: playtesters read an AFC loss as a town's.
  if (tally.afcsLost > 0) lost.push({ text: tally.afcsLost === 1 ? "your AFC" : `${tally.afcsLost} AFCs`, figure: "afcsLost" });
  if (lost.length > 0) lines.push([{ text: "Lost " }, ...joinedParts(lost), { text: "." }]);
  if (tally.newStart) {
    lines.push(tally.newStart === "unknown"
      ? [{ text: "Wiped out · new start given." }]
      : [{ text: "Wiped out · " }, { text: `new start at (${tally.newStart.x}, ${tally.newStart.y})`, figure: "newStart" }, { text: "." }]);
  }
  if (tally.coinRaided > 0) lines.push([{ text: `${count(tally.coinRaided)} coin raided`, figure: "raided" }, { text: "." }]);
  return lines;
};

const lineText = (parts: readonly HeadlinePart[]): string => parts.map((part) => part.text).join("");

export const chronicleHeadlineLines = (tally: ChronicleHeadlineTally): string[] => chronicleHeadlineParts(tally).map(lineText);

const FIGHT_KINDS: ReadonlySet<PersonalActivityCard["kind"]> = new Set(["COMBAT", "COMBAT_GROUP", "SIEGE", "TOWN_LOST"]);

/** "Nobody attacked you." after a night away with no fight and nothing lost, while the timeline covers all of it. */
const quietNightLine = (input: ChronicleHeadlineInput, tally: ChronicleHeadlineTally): string[] => {
  const { timeline, awaySince, welcomeBack } = input;
  if (!welcomeBack || !longAbsenceUnseen(welcomeBack, awaySince) || welcomeBack.elapsedMs > timeline.to - timeline.from) return [];
  if (tally.tilesLost > 0 || tally.townsLost > 0 || tally.afcsLost > 0 || tally.coinRaided > 0 || tally.newStart) return [];
  return timeline.cards.some((card) => card.occurredAt > awaySince && FIGHT_KINDS.has(card.kind)) ? [] : ["Nobody attacked you."];
};

/** "36 hours": how far back this timeline reaches (PERSONAL_ACTIVITY_WINDOW_MS, as the server sent it). */
export const timelineSpanText = (timeline: Pick<PersonalActivityTimeline, "from" | "to">): string =>
  plural(Math.max(1, Math.round((timeline.to - timeline.from) / 3_600_000)), "hour");

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * "Since you last looked", unless the timeline starts later than that: then the heading says how long the
 * player was gone, and "Last 36 hours:" opens the lines that reach no further back (docs/activity-dashboard-plan.md §4.2). The server's absence is used when it is the
 * long one; a player who kept playing without opening the Chronicle was not away, so they get when they last looked.
 */
export const chronicleHeadlineTitle = (input: Pick<ChronicleHeadlineInput, "timeline" | "awaySince" | "welcomeBack">): string => {
  const { timeline, awaySince, welcomeBack } = input;
  // The night fits in the timeline: what came before it, the player was there for, however long ago they last looked.
  const left = awayNewsSince(awaySince, welcomeBack);
  if (left > awaySince && left >= timeline.from) return "While you were away";
  if (awaySince >= timeline.from) return "Since you last looked";
  const windowMs = timeline.to - timeline.from;
  if (welcomeBack && welcomeBack.at > awaySince && welcomeBack.elapsedMs > windowMs) {
    return `You were away ${awayDurationText(welcomeBack.elapsedMs)}`;
  }
  // 0: never looked (a first visit), so there is no time to give.
  return awaySince > 0 ? `Last ${timelineSpanText(timeline)} only · last looked ${awayDurationText(timeline.to - awaySince)} ago` : `Last ${timelineSpanText(timeline)} only`;
};

/** "Coin now covers the next Manifest." when what came in while away made the difference. */
const manifestLine = ({ manifest, welcomeBack }: ChronicleHeadlineInput): string[] =>
  manifest?.cost !== undefined && welcomeBack && manifest.gold >= manifest.cost && manifest.gold - welcomeBack.goldEarned < manifest.cost ? ["Coin now covers the next Manifest."] : [];

/** The headline block, or "" when there is nothing to say. */
export const chronicleHeadlineHtml = (seen: ChronicleHeadlineInput): string => {
  const title = chronicleHeadlineTitle(seen);
  const until = title === "While you were away" ? awayNewsUntil(seen.awaySince, seen.welcomeBack) : undefined;
  const timeline = until === undefined ? seen.timeline : { ...seen.timeline, cards: seen.timeline.cards.filter((card) => card.occurredAt <= until) };
  const input = { ...seen, timeline, awaySince: awayNewsSince(seen.awaySince, seen.welcomeBack) };
  const tally = chronicleHeadlineTally(input);
  const news = chronicleHeadlineParts(tally);
  // A march that fell short comes right after what was won: until 2026-12-29 nothing said it had not arrived.
  const won = tally.campsTaken + tally.buildingsCompleted + tally.waystationsActivated + tally.tilesGained + tally.townsTaken > 0 ? 1 : 0;
  const attackCost = input.timeline.cards.reduce((sum, card) => sum + (card.occurredAt > input.awaySince ? ownAttackCost(card, input.me) : 0), 0);
  // How the fights went, right after what they won; only while the player's army is regiments.
  // An army that is all gone is said too: the line vanished with the last regiment (six-player playtest 2027-01-01, pt-warlord).
  const lostRegiments = input.welcomeBack && input.welcomeBack.at > input.awaySince ? input.welcomeBack.regimentsLost : undefined;
  // Three destroyed in a two-minute break were one line far down the list (the same round, later): the block opens on them.
  const fallen = input.timeline.cards.filter((card) => card.kind === "MUSTER_LOST" && card.occurredAt > input.awaySince && (card.regiments ?? 0) > 0);
  const fallenLine = lostArmiesLine(fallen, input.nameOf);
  const army = input.regiments ?? (lostRegiments || fallenLine ? "none left" : undefined);
  const battles = army ? ownBattlesLine(ownBattles(input.timeline.cards, input.me, input.awaySince)) : undefined;
  const events = [...news.slice(0, won), ...(battles ? [[{ text: battles }]] : []), ...openMarchParts(input.openMarches ?? [], battles ? 0 : attackCost), ...news.slice(won), ...quietNightLine(input, tally).map((text): HeadlinePart[] => [{ text }])];
  // What came in while away goes first: it explains a treasury that jumped past the listed rate.
  const away = (input.welcomeBack && input.welcomeBack.at > input.awaySince ? [...welcomeBackLines(fallenLine ? withoutRegimentsLost(input.welcomeBack) : input.welcomeBack, input.nameOf), ...manifestLine(input)] : []).map((text): HeadlinePart[] => [{ text }]);
  const told = events.length > 0 && title.startsWith("You were away") ? [...away, [{ text: `Last ${timelineSpanText(input.timeline)}:` }], ...events] : [...away, ...events];
  const lines = fallenLine ? [fallenLine, ...told] : told;
  if (lines.length === 0) return "";
  // Last, so the block closes on what you have to answer with.
  if (army) lines.push([{ text: `Your regiments: ${army}.` }]);
  // Nothing gained to open with (a march still short of its target is no gain): the block keeps its alarm colour.
  const land = away.length > 0 ? input.welcomeBack?.land : undefined;
  const lossOnly = fallenLine !== undefined || (events.length > 0 ? /^(Lost|Wiped)/.test(lineText(news[0] ?? events[0]!)) : land !== undefined && land.tilesNow < land.tilesBefore);
  const cards = headlineFigureCards(
    input.timeline.cards.filter((card) => card.occurredAt > input.awaySince),
    (card) => ({ ...cardGround(card, input.me), coinRaided: cardCoinRaided(card, input.me), campsTaken: cardCampsTaken(card, input.me) })
  );
  const start = typeof tally.newStart === "object" ? tally.newStart : undefined;
  return `<div class="v2c-headline${lossOnly ? " v2c-headline-loss" : ""}" role="status"><span class="v2c-headline-h">${esc(title)}</span>${lines.map((line) => `<p class="v2c-headline-line">${headlineLineHtml(line, cards, start)}</p>`).join("")}</div>`;
};
