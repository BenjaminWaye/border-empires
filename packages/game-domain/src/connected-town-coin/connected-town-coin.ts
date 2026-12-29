// Connected-town coin bonus ladder: +50% / +40% / +30% for the first three towns a town is linked to over the
// owner's garrisoned land, once any town of the network has a Trade Nexus. Shared by the simulation
// (economy-network-connected-town-bonus.ts) and the client's build preview.
export const CONNECTED_TOWN_COIN_STEPS: readonly number[] = [0.5, 0.4, 0.3];

/** The summed bonus for `connectedTownCount` linked towns; `stepBonusAdd` raises each step. */
export const connectedTownCoinBonus = (connectedTownCount: number, stepBonusAdd = 0): number =>
  CONNECTED_TOWN_COIN_STEPS
    .slice(0, Math.max(0, Math.min(CONNECTED_TOWN_COIN_STEPS.length, connectedTownCount)))
    .reduce((total, step) => total + step + stepBonusAdd, 0);
