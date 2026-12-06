// The manpower-driven daily-story headlines: Fiercest Fighting, Bloodiest
// Battle, Fiercest Attacker and Toughest Target / Under Siege. Split from
// daily-story.ts so each event's wording and its outcome logic sit together.
//
// Every one of these used to quote only what was SPENT ("cost 18730
// manpower"), never what it BOUGHT, so a reader couldn't tell a heroic
// defence from a rout. Each now pairs the cost with the result the same
// activity data already carries: tiles gained or lost, and whether the
// assault broke through.
import type { ActivityApiResponse, DailyStoryEvent } from "@border-empires/game-domain";

import { normalizeSignificance, SIGNIFICANCE_SCALE } from "./daily-story-significance.js";
import { formatCount, lossShareClause, MEANINGFUL_LOSS_SHARE, pluralize, story, territoryShrinkShare, timesPhrase } from "./daily-story-text.js";

type CombatInput = Pick<
  ActivityApiResponse,
  "frontlineHotspots" | "biggestBattle24h" | "fiercestAttacker24h" | "toughestTarget24h" | "territoryMomentum"
>;

// "manpower" is uncountable (like "gold") -- never pluralize it.
const manpower = (amount: number): string => `${formatCount(amount)} manpower`;

export const buildFiercestFighting = (hotspots: CombatInput["frontlineHotspots"]): DailyStoryEvent | undefined => {
  const top = hotspots[0];
  if (!top || top.flips24h <= 0 || top.contestedByNames.length === 0) return undefined;
  // A hotspot can have a single contestant (the other side got filtered out
  // upstream, e.g. an eliminated player) -- "between Alice" reads broken.
  const front =
    top.contestedByNames.length === 1
      ? `${top.contestedByNames[0]}'s front`
      : `The front between ${top.contestedByNames.join(" and ")}`;
  const cost = top.manpowerLost24h > 0 ? ` — ${manpower(top.manpowerLost24h)} lost there` : "";
  const changed = `changed hands ${timesPhrase(top.flips24h)}`;
  return story({
    type: "FIERCEST_FIGHTING",
    headline: "Fiercest Fighting",
    text: `${front} ${changed} at (${top.x}, ${top.y}) today${cost}.`,
    significance: normalizeSignificance(top.flips24h, SIGNIFICANCE_SCALE.flipCount),
    players: top.contestedByNames,
    x: top.x,
    y: top.y
  }, top.contestedBy, `${front} ${changed} today${cost}.`);
};

export const buildBloodiestBattle = (battle: CombatInput["biggestBattle24h"]): DailyStoryEvent | undefined => {
  if (!battle || battle.manpowerLoss <= 0) return undefined;
  // The logged loss is the attacker's committed manpower, win or lose -- so
  // the outcome is the half of the story the old copy left out.
  const target = battle.defenderName ?? "unclaimed land";
  const outcome = battle.attackerWon ? "and broke through" : "and was thrown back";
  const lead = `${battle.attackerName} lost ${manpower(battle.manpowerLoss)} in a single assault on ${target}`;
  return story({
    type: "BLOODIEST_BATTLE",
    headline: "Bloodiest Battle",
    text: `${lead} at (${battle.x}, ${battle.y}) — ${outcome}.`,
    significance: normalizeSignificance(battle.manpowerLoss, SIGNIFICANCE_SCALE.singleBattleManpower),
    players: battle.defenderName ? [battle.attackerName, battle.defenderName] : [battle.attackerName],
    x: battle.x,
    y: battle.y
  }, battle.defenderId ? [battle.attackerId, battle.defenderId] : [battle.attackerId], `${lead} — ${outcome}.`);
};

// Aggression, not damage taken: the player who spent the most manpower
// attacking (barbarian-origin attacks already excluded sim-side, see
// FiercestAttacker24h's doc comment). Paired with the tiles that player
// gained in the same window (territoryMomentum), so the reader learns
// whether the spending paid off. Net, not gross: tilesGained24h also counts
// neutral claims and tiles retaken after being lost, so "took 312 tiles"
// could describe an empire that shrank by 88 that day. An attacker absent
// from territoryMomentum had no ownership changes at all, i.e. net 0.
export const buildFiercestAttacker = (
  attacker: CombatInput["fiercestAttacker24h"],
  territoryMomentum: CombatInput["territoryMomentum"]
): DailyStoryEvent | undefined => {
  if (!attacker || attacker.manpowerSpent <= 0) return undefined;
  const net = territoryMomentum.find((entry) => entry.playerId === attacker.attackerId)?.net24h ?? 0;
  const lead = `${attacker.attackerName} spent ${manpower(attacker.manpowerSpent)} on attacks today — more than anyone —`;
  const text =
    net > 0
      ? `${lead} and came out ${pluralize(net, "tile")} ahead.`
      : net < 0
        ? `${lead} yet still ended the day ${pluralize(-net, "tile")} down.`
        : `${lead} but gained no ground.`;
  return story({
    type: "FIERCEST_ATTACKER",
    headline: "Fiercest Attacker",
    text,
    significance: normalizeSignificance(attacker.manpowerSpent, SIGNIFICANCE_SCALE.aggregateManpower),
    players: [attacker.attackerName]
  }, [attacker.attackerId]);
};

// Who got attacked hardest, and how the defence went.
//
// A defence is judged by its garrisons (owner, 2026-12-06): most FRONTIER has
// no defence -- an attack on it captures without a roll, short of a fresh
// capture hold -- and frontier cut off from the core decays for free, so
// total tiles lost mixes shed frontier with a broken core. Whitlock "lost
// only 187 tiles" against 5,060 manpower on 2026-12-06, and the copy couldn't
// say whether a single garrison fell. Now the line is "held" when at least
// two in three assaults on garrisoned land were thrown back, or none was ever
// breached. The copy counts ASSAULTS, never tiles: a breached assault can take
// neighbouring tiles too (Breakthrough), which the combat log doesn't see.
const HELD_REPELLED_SHARE = 2 / 3;

const heldText = (spent: string, name: string, repelled: number, breached: number): string => {
  const opening = `Rivals hurled ${spent} at ${name} today, yet`;
  if (repelled + breached === 0) return `${opening} never breached a single garrison.`;
  if (breached === 0) {
    return repelled === 1
      ? `${opening} the one assault on their garrisons was thrown back.`
      : `${opening} all ${pluralize(repelled, "assault")} on their garrisons were thrown back.`;
  }
  return `${opening} ${pluralize(repelled, "assault")} broke on their garrisons and only ${formatCount(breached)} got through.`;
};

const buildGarrisonVerdict = (
  target: NonNullable<CombatInput["toughestTarget24h"]>,
  repelled: number,
  breached: number,
  share: number | undefined
): DailyStoryEvent => {
  const assaults = repelled + breached;
  const held = assaults === 0 || repelled / assaults >= HELD_REPELLED_SHARE;
  const spent = manpower(target.manpowerSpentAgainst);
  const name = target.defenderName;
  const thrownBack = repelled === 0 ? "not one was thrown back" : `only ${formatCount(repelled)} ${repelled === 1 ? "was" : "were"} thrown back`;
  const text = held
    ? heldText(spent, name, repelled, breached)
    : `${name} was the most attacked empire today — rivals hurled ${spent} at them and ` +
      `${pluralize(breached, "assault")} broke through their garrisons; ${thrownBack}${lossShareClause(share)}.`;
  return story({
    type: "TOUGHEST_TARGET",
    headline: held ? "Held the Line" : "Under Siege",
    text,
    significance: normalizeSignificance(target.manpowerSpentAgainst, SIGNIFICANCE_SCALE.aggregateManpower),
    players: [name]
  }, [target.defenderId]);
};

// Fallback for a sim older than the garrison counts: judge by how much the
// realm shrank. "Held" when it ended the day no smaller, or only a sliver
// smaller; without a known realm size, a small absolute count of tiles lost
// stands in for "a sliver". The day's heaviest loser never "held". Tiles
// lost count every cause, so this copy says the defender LOST them rather
// than that these attackers took them. (The garrison path ignores
// heaviestLoserId: shed frontier doesn't break a defence.)
const HELD_ABSOLUTE_TILE_LIMIT = 10;

export const buildToughestTarget = (
  target: CombatInput["toughestTarget24h"],
  territoryMomentum: CombatInput["territoryMomentum"],
  heaviestLoserId: string | undefined
): DailyStoryEvent | undefined => {
  if (!target || target.manpowerSpentAgainst <= 0) return undefined;
  const share = territoryShrinkShare(target.defenderId, territoryMomentum);
  if (target.garrisonAssaultsRepelled !== undefined && target.garrisonAssaultsBreached !== undefined) {
    return buildGarrisonVerdict(target, target.garrisonAssaultsRepelled, target.garrisonAssaultsBreached, share);
  }
  const tilesLost = territoryMomentum.find((entry) => entry.playerId === target.defenderId)?.tilesLost24h ?? 0;
  const isHeaviestLoser = tilesLost > 0 && target.defenderId === heaviestLoserId;
  const sizeKnown = territoryMomentum.some((entry) => entry.playerId === target.defenderId && entry.tilesOwned !== undefined);
  const smallLoss = sizeKnown ? (share ?? 0) < MEANINGFUL_LOSS_SHARE : tilesLost <= HELD_ABSOLUTE_TILE_LIMIT;
  const held = tilesLost === 0 || (smallLoss && !isHeaviestLoser);
  const spent = manpower(target.manpowerSpentAgainst);
  const name = target.defenderName;
  const text = held
    ? `Rivals hurled ${spent} at ${name} today, yet ${name} lost ${tilesLost === 0 ? "not a single tile" : `only ${pluralize(tilesLost, "tile")}`}.`
    : `${name} was the most attacked empire today — rivals hurled ${spent} at them, and ${name} lost ${pluralize(tilesLost, "tile")}${lossShareClause(share)}.`;
  return story({
    type: "TOUGHEST_TARGET",
    headline: held ? "Held the Line" : "Under Siege",
    text,
    significance: normalizeSignificance(target.manpowerSpentAgainst, SIGNIFICANCE_SCALE.aggregateManpower),
    players: [name]
  }, [target.defenderId]);
};
