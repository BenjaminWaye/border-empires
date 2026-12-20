import type { PersonalActivityCard, PersonalActivityTruncationNoteCard } from "@border-empires/game-domain";

// "Highest-impact" per card kind (docs/activity-dashboard-plan.md 4.1):
// tile count for a territory group, manpower cost for a combat card (summed
// across every assault for a siege). The synthetic truncation note itself is
// never a candidate for eviction.
const impactOf = (card: PersonalActivityCard): number => {
  if (card.kind === "TERRITORY_FLIP_GROUP") return card.tileCount;
  if (card.kind === "COMBAT") return card.manpowerLoss;
  if (card.kind === "SIEGE") return card.manpowerSpentAgainst;
  if (card.kind === "COMBAT_GROUP") return card.manpowerLoss;
  if (card.kind === "TOWN_CAPTURED" || card.kind === "TOWN_LOST") return card.populationBefore;
  if (card.kind === "WAYSTATION_ACTIVATED") return 100;
  if (card.kind === "DOCK_CAPTURED" || card.kind === "DOCK_LOST") return 100;
  // Manpower changing hands, weighed like a combat card's manpower loss.
  if (card.kind === "MUSTER_CAPTURED" || card.kind === "MUSTER_LOST") return card.amount;
  if (card.kind === "BUILDING_COMPLETED") return 10;
  // A tier step is rarer and costlier than a building: keep it over them.
  if (card.kind === "TOWN_UPGRADED") return 50;
  if (card.kind === "SCOUT_REPORT") return 20 + 10 * (card.towns + card.docks + card.waystations);
  if (card.kind === "SCOUT_SIGHTED") return 50;
  // A supply that stopped can leave a town unfed: keep it like a lost Dock.
  if (card.kind === "SUPPLY_ENDED") return 100;
  return 0;
};

export const capPersonalActivityCards = (cards: readonly PersonalActivityCard[], cap: number): PersonalActivityCard[] => {
  if (cards.length <= cap) {
    return [...cards].sort((a, b) => b.occurredAt - a.occurredAt);
  }
  const byImpact = [...cards].sort((a, b) => impactOf(b) - impactOf(a));
  const kept = byImpact.slice(0, cap - 1);
  const keptIds = new Set(kept.map((card) => card.id));
  const hidden = cards.filter((card) => !keptIds.has(card.id));
  const note: PersonalActivityTruncationNoteCard = {
    kind: "TRUNCATION_NOTE",
    id: "truncation-note",
    occurredAt: Math.max(...hidden.map((card) => card.occurredAt)),
    hiddenCount: hidden.length
  };
  return [...kept, note].sort((a, b) => b.occurredAt - a.occurredAt);
};
