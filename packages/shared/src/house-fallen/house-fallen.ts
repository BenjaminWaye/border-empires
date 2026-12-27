// A House lost its last land to a player's action: the message that player gets
// (apps/simulation/src/house-fallen/house-fallen-notice.ts). It says only who fell and where:
// an AI House lands again at once and a human one may redeploy, so it never means "gone for good",
// and it never says which kind of House fell. Clients that do not know the type ignore it.
export const HOUSE_FALLEN_MESSAGE_TYPE = "HOUSE_FALLEN";

export type HouseFallenPayload = {
  type: typeof HOUSE_FALLEN_MESSAGE_TYPE;
  /** The House that fell. Clients name it themselves: the simulation does not know display names. */
  fallenPlayerId: string;
  /** The tile whose loss knocked it out. */
  x: number;
  y: number;
};
