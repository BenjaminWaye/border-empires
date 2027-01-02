import type { PersonalActivityCard } from "@border-empires/game-domain";
import { PLANETARY_DEFENSE_DISPLAY_NAME, structureDisplayName } from "@border-empires/shared";
import { isPlanetaryDefenseOwnerId } from "../client-planetary-defense-style.js";
import type { ClientState } from "../client-state/client-state.js";
import type { TruceRequest } from "../client-types.js";
import { combatCardText, combatGroupCardText, siegeCardText } from "./client-activity-dashboard-combat-text.js";
import { featuresPart } from "./client-activity-dashboard-features.js";
import { diplomacyCardText } from "./client-activity-dashboard-diplomacy-text.js";
import { supplyEndedCardText } from "./client-activity-dashboard-supply-text.js";
import { nameOf, roundedAmount, type PlayerNameLookup } from "./client-activity-dashboard-names.js";
import { scoutFindingsText } from "../client-scout-drone/client-scout-drone-state.js";
import { displayTownPopulationTierLabel } from "../client-town-growth/client-town-growth.js";

export type { PlayerNameLookup };

import { relativeDayTimeLabel } from "./client-activity-dashboard-time.js";

// An AI player's ClientState.playerNames entry is its diplomacy name (see
// client-owner-name.ts), so AI display names come from the leaderboard's live
// name, which is what the rest of the UI shows for them. Everyone else keeps resolving through
// playerNames, which a PLAYER_STYLE rename updates immediately while the
// leaderboard lags until the next status update. Build once per render.
export const activityPlayerNameLookup = (state: Pick<ClientState, "playerNames" | "leaderboard">): PlayerNameLookup => {
  const aiNames = new Map<string, string>();
  const { overall, byTiles, byIncome, byTechs } = state.leaderboard;
  for (const entry of [...overall, ...byTiles, ...byIncome, ...byTechs]) {
    if (entry.id.startsWith("ai-") && !aiNames.has(entry.id)) aiNames.set(entry.id, entry.name);
  }
  // Barbarians are Planetary Defense everywhere else in the UI; without this a
  // siege lost to them read "fell to barbarian-1".
  return (playerId) => (isPlanetaryDefenseOwnerId(playerId) ? PLANETARY_DEFENSE_DISPLAY_NAME : aiNames.get(playerId) ?? state.playerNames.get(playerId));
};

// Resolves a tech id to its player-facing name (ClientState.techCatalog);
// an unknown id falls back to the raw id.
export type TechNameLookup = (techId: string) => string | undefined;

const territoryCardText = (card: Extract<PersonalActivityCard, { kind: "TERRITORY_FLIP_GROUP" }>, playerNames: PlayerNameLookup): string => {
  const tiles = `${card.tileCount} tile${card.tileCount === 1 ? "" : "s"}`;
  const other = card.counterpartyPlayerId ? nameOf(card.counterpartyPlayerId, playerNames) : undefined;
  // A loss names who took the land, in a sentence: "Lost 12 tiles to Konrad".
  // So does a win: a camp that struck an army and fell read "+1 tile claimed (Insurgents)" (six-player playtest 2027-01-03).
  const text = card.direction === "GAINED"
    ? other ? `Took ${tiles} from ${other}` : `+${tiles} claimed`
    : `Lost ${tiles}${other ? ` to ${other}` : ""}`;
  const owner = card.direction === "LOST" ? "your" : card.counterpartyPlayerId ? "their" : undefined;
  // A lost AFC leads the row: as a trailing "incl." feature playtesters missed it and read the loss as a town's.
  const lostAfcs = card.direction === "LOST" ? (card.features ?? []).reduce((sum, feature) => sum + (feature.kind === "AFC" ? feature.count : 0), 0) : 0;
  const features = lostAfcs > 0 ? card.features?.filter((feature) => feature.kind !== "AFC") : card.features;
  const lead = lostAfcs > 0 ? `Lost your AFC${lostAfcs > 1 ? ` ×${lostAfcs}` : ""} (Automated Fabrication Complex, not a town)${other ? ` to ${other}` : ""} · ${tiles}` : text;
  const lostWith = featuresPart(features, owner);
  return lostWith ? `${lead} · ${lostWith}` : lead;
};

const waystationCardText = (card: Extract<PersonalActivityCard, { kind: "WAYSTATION_ACTIVATED" }>, techName: TechNameLookup): string => {
  if (card.grantedEffect === "TECH") return card.grantedTechId ? `Waystation activated · ${techName(card.grantedTechId) ?? card.grantedTechId} granted` : "Waystation activated · no unowned Manifest remained";
  if (card.grantedEffect === "RESOURCE_TILE") return `Waystation captured · ${card.grantedResource?.toLowerCase() ?? "resource"} site discovered`;
  if (card.grantedEffect === "RESOURCE_SLOT") return `Waystation activated · +1 ${card.grantedResource?.toLowerCase() ?? "resource"} slot`;
  if (card.grantedEffect === "GOLD") return `Waystation activated · +${roundedAmount(card.grantedGold ?? 0)} Coin`;
  if (card.grantedEffect === "MANPOWER") return `Waystation activated · +${roundedAmount(card.grantedManpower ?? 0)} manpower`;
  if (card.grantedEffect === "POPULATION") return card.populationBurst ? `Waystation activated · +${roundedAmount(card.populationBurst)} population` : "Waystation activated · no eligible town received population";
  return "Waystation activated · a nearby area revealed for a few minutes";
};

const townCardText = (card: Extract<PersonalActivityCard, { kind: "TOWN_CAPTURED" | "TOWN_LOST" }>, playerNames: PlayerNameLookup): string => {
  const town = card.townName ?? `a ${displayTownPopulationTierLabel(card.townTier)}`;
  const counterparty = card.counterpartyPlayerId ? nameOf(card.counterpartyPlayerId, playerNames) : undefined;
  if (card.kind === "TOWN_LOST" && card.lostToStrike && counterparty) {
    return `Lost ${town} in a strike by ${counterparty} · ${card.townSurvived ? "left unclaimed" : "settlement razed"}`;
  }
  const outcome = card.kind === "TOWN_CAPTURED"
    ? `Captured ${town}${counterparty ? ` from ${counterparty}` : ""}`
    : `Lost ${town}${counterparty ? ` to ${counterparty}` : ""}`;
  // No captor (abandoned, cut off, struck down): it was left unclaimed. Say so as it was then, not as it is now.
  if (card.kind === "TOWN_LOST" && !counterparty && card.townSurvived) return `Lost ${town} · left unclaimed`;
  const aftermath = card.townSurvived ? `${roundedAmount(card.populationAfter)} population remaining` : "settlement razed";
  return `${outcome} · ${aftermath}`;
};

const dockCardText = (card: Extract<PersonalActivityCard, { kind: "DOCK_CAPTURED" | "DOCK_LOST" }>, playerNames: PlayerNameLookup): string => {
  const counterparty = card.counterpartyPlayerId ? nameOf(card.counterpartyPlayerId, playerNames) : undefined;
  if (card.kind === "DOCK_CAPTURED") return `Captured a Dock${counterparty ? ` from ${counterparty}` : ""}`;
  return `Lost your Dock${counterparty ? ` to ${counterparty}` : ""}`;
};

/** "2 regiments destroyed", "1 regiment destroyed, 2 fell back"; "" when the flag held none. */
const regimentsFate = (card: { regiments?: number; fellBack?: number }): string => {
  const unit = (n: number): string => `${n} regiment${n === 1 ? "" : "s"}`;
  const destroyed = card.regiments ?? 0;
  const fellBack = card.fellBack ?? 0;
  return [...(destroyed > 0 ? [`${unit(destroyed)} destroyed`] : []), ...(fellBack > 0 ? [`${destroyed > 0 ? fellBack : unit(fellBack)} fell back`] : [])].join(", ");
};

const musterCardText = (card: Extract<PersonalActivityCard, { kind: "MUSTER_CAPTURED" | "MUSTER_LOST" }>, playerNames: PlayerNameLookup): string => {
  const counterparty = card.counterpartyPlayerId ? nameOf(card.counterpartyPlayerId, playerNames) : undefined;
  if (card.kind === "MUSTER_LOST") {
    const lost = regimentsFate(card) || `−${roundedAmount(card.amount)} manpower`;
    return `Lost muster flag${card.purged ? " · Aether Purge" : card.cutOff ? " · cut off" : ""}${counterparty ? `${card.purged || card.cutOff ? " by" : " to"} ${counterparty}` : ""} · ${lost}`;
  }
  const gained = card.gained ?? card.amount;
  const capped = gained < card.amount ? ` (${roundedAmount(card.amount)} on flag, at cap)` : "";
  const fell = regimentsFate(card);
  const parts = [
    ...(gained > 0 || !fell ? [`+${roundedAmount(gained)} manpower${capped}`] : []),
    ...(fell ? [fell] : [])
  ];
  return `Captured muster flag${counterparty ? ` from ${counterparty}` : ""} · ${parts.join(" · ")}`;
};

const buildingCardText = (card: Extract<PersonalActivityCard, { kind: "BUILDING_COMPLETED" }>): string => {
  const parts = [`${structureDisplayName(card.structureType)} completed`];
  if (card.instantGold && card.instantGold > 0) parts.push(`+${roundedAmount(card.instantGold)} coin`);
  if (card.populationBurst && card.populationBurst > 0) parts.push(`+${roundedAmount(card.populationBurst)} population`);
  return parts.join(" · ");
};

/** "Aelwatch upgraded to City · 30 coin" (Playtest Run 7: an upgrade left no line a player could see). */
export const townUpgradedCardText = (card: Extract<PersonalActivityCard, { kind: "TOWN_UPGRADED" }>): string =>
  `${card.townName ?? "Your town"} upgraded to ${displayTownPopulationTierLabel(card.townTier)} · ${roundedAmount(card.goldCost)} coin`;

// A scout drone's flight (docs/explore-scout-plan.md): what it saw on the way.
const scoutReportCardText = (card: Extract<PersonalActivityCard, { kind: "SCOUT_REPORT" }>, playerNames: PlayerNameLookup): string => {
  const found = scoutFindingsText(card, (id) => nameOf(id, playerNames));
  const turned = card.blockedByPlayerId ? ` · turned back at ${nameOf(card.blockedByPlayerId, playerNames)}'s border` : "";
  return `Scout drone ${found ? `found ${found}` : "found nothing new"}${turned}`;
};

/** One timeline row's display text, given the viewing player's id and a way to resolve names. */
export const activityCardText = (
  card: PersonalActivityCard,
  playerId: string,
  playerNames: PlayerNameLookup,
  techName: TechNameLookup = () => undefined,
  nowMs: number = Date.now(),
  openTruceOffers: readonly TruceRequest[] = []
): string => {
  if (card.kind === "COMBAT") return combatCardText(card, playerId, playerNames);
  if (card.kind === "COMBAT_GROUP") return combatGroupCardText(card, playerNames);
  if (card.kind === "SIEGE") return siegeCardText(card, playerNames);
  if (card.kind === "TERRITORY_FLIP_GROUP") return territoryCardText(card, playerNames);
  if (card.kind === "WAYSTATION_ACTIVATED") return waystationCardText(card, techName);
  if (card.kind === "TOWN_CAPTURED" || card.kind === "TOWN_LOST") return townCardText(card, playerNames);
  if (card.kind === "DOCK_CAPTURED" || card.kind === "DOCK_LOST") return dockCardText(card, playerNames);
  if (card.kind === "MUSTER_CAPTURED" || card.kind === "MUSTER_LOST") return musterCardText(card, playerNames);
  if (card.kind === "BUILDING_COMPLETED") return buildingCardText(card);
  if (card.kind === "TOWN_UPGRADED") return townUpgradedCardText(card);
  if (card.kind === "SCOUT_REPORT") return scoutReportCardText(card, playerNames);
  if (card.kind === "SCOUT_SIGHTED") return `Foreign scouts sighted over your land: ${nameOf(card.scoutPlayerId, playerNames)}`;
  if (card.kind === "DIPLOMACY") return diplomacyCardText(card, playerId, playerNames, nowMs, openTruceOffers);
  if (card.kind === "SUPPLY_ENDED") return supplyEndedCardText(card, playerId, playerNames);
  if (card.kind === "TRUNCATION_NOTE") return `${card.hiddenCount} smaller event${card.hiddenCount === 1 ? "" : "s"} not shown`;
  // A card kind from a newer server than this client: say something true
  // rather than misreading it as a truncation note.
  return "Activity on your territory";
};

/** "00:45" today; a row from another day names it ("yesterday 00:45", "Sun 00:45"). */
export const activityCardTimeLabel = (card: PersonalActivityCard, nowMs: number = Date.now()): string => relativeDayTimeLabel(card.occurredAt, nowMs);

/** Map events carry a location; the truncation note, diplomacy and supply rows (between empires, not on a tile) never do. */
export const activityCardCoordinates = (card: PersonalActivityCard): { x: number; y: number } | undefined =>
  card.kind === "TRUNCATION_NOTE" || card.kind === "DIPLOMACY" || card.kind === "SUPPLY_ENDED" ? undefined : { x: card.x, y: card.y };

/** The "(x, y)" tile label shown on a timeline row, matching the feed's coordinate format. */
export const activityCardCoordinatesLabel = (card: PersonalActivityCard): string | undefined => {
  const coords = activityCardCoordinates(card);
  return coords ? `(${coords.x}, ${coords.y})` : undefined;
};
