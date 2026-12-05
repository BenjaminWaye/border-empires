/** The single frontier action (EXPAND or ATTACK) this client has in flight. */
export type ClientActionCurrent = {
  x: number;
  y: number;
  retries: number;
  commandId?: string;
  clientSeq?: number;
  actionType?: "EXPAND" | "ATTACK";
  /**
   * Manpower taken off the gauge when this EXPAND was sent (its target tile's
   * distance price, client-expand-price.ts); a refusal gives back exactly this.
   */
  expandManpowerCharged?: number;
};
