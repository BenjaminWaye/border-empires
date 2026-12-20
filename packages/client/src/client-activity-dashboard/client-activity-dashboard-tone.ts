import type { PersonalActivityCard } from "@border-empires/game-domain";

// How a timeline row went for the viewing player, so the list can be scanned
// by colour and glyph before reading: ground gained, ground or manpower lost,
// an attack held off, or something neutral (buildings, waystations, notes).
export type ActivityCardTone = "gain" | "loss" | "hold" | "neutral";

export const ACTIVITY_TONE_GLYPH: Record<ActivityCardTone, string> = { gain: "▲", loss: "▼", hold: "◆", neutral: "•" };

export const activityCardTone = (card: PersonalActivityCard, playerId: string): ActivityCardTone => {
  switch (card.kind) {
    case "TERRITORY_FLIP_GROUP":
      return card.direction === "GAINED" ? "gain" : "loss";
    case "COMBAT":
      if (card.attackerId === playerId) return card.attackerWon ? "gain" : "loss";
      return card.attackerWon ? "loss" : "hold";
    case "COMBAT_GROUP":
      if (card.role === "ATTACKER") return card.captures > 0 ? "gain" : "loss";
      return card.captures > 0 ? "loss" : "hold";
    case "SIEGE":
      return card.outcome === "FELL" ? "loss" : "hold";
    case "TOWN_CAPTURED":
    case "TOWN_UPGRADED":
    case "DOCK_CAPTURED":
    case "MUSTER_CAPTURED":
      return "gain";
    case "TOWN_LOST":
    case "DOCK_LOST":
    case "MUSTER_LOST":
      return "loss";
    case "SUPPLY_ENDED":
      // Losing an import you did not end yourself is a loss; the rest is bookkeeping.
      return card.byPlayerId !== playerId && Object.values(card.youGot).some((amount) => (amount ?? 0) > 0) ? "loss" : "neutral";
    case "DIPLOMACY":
      // Being betrayed is a loss; a truce or alliance starting is ground held.
      if (card.event === "TRUCE_BROKEN") return card.byPlayerId === playerId ? "neutral" : "loss";
      return card.event === "TRUCE_STARTED" || card.event === "TRUCE_EXTENDED" || card.event === "ALLIANCE_FORMED" ? "hold" : "neutral";
    default:
      return "neutral";
  }
};
