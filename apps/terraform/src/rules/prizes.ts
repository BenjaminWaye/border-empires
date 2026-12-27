// Milestones and daily goals: what the night hands out once everything is built.
import { RULES } from "./content.js";
import { CHARGES, milestonesOf } from "./score.js";
import type { Game, GameEvent } from "./types.js";

export const awardMilestones = (game: Game, events: GameEvent[]): void => {
  if (game.day < RULES.milestonesFrom) return;
  for (const milestone of milestonesOf(game)) {
    const first = game.milestones[milestone.id];
    const late = game.followers[milestone.id] ?? [];
    const reached = game.houses.filter((house) => milestone.progress(game, house) >= milestone.target && !first?.includes(house.id) && !late.includes(house.id)).map((house) => house.id);
    if (reached.length === 0) continue;
    // Everyone who gets there on the first night it is reached shares it, so nobody is beaten to a goal they had met.
    // Whoever gets there later still earns something, so losing the race doesn't close the road.
    if (!first) game.milestones[milestone.id] = reached;
    else game.followers[milestone.id] = [...late, ...reached];
    for (const house of reached) events.push({ type: "milestone", house, milestone: milestone.id, ...(first ? { late: true } : {}), ...(!first && reached.length > 1 ? { shared: true } : {}) });
  }
};

export const settleCharges = (game: Game, events: GameEvent[]): void => {
  for (const house of game.houses) {
    const charge = CHARGES.find((entry) => entry.id === house.charge);
    if (!charge || house.today[charge.id] < charge.target) continue;
    house.projectPoints += 1;
    house.resources.coins += RULES.chargeCoins;
    events.push({ type: "charge", house: house.id, charge: charge.id });
  }
};
