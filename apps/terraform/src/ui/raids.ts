import type { Piece } from "../rules/types.js";

/** What a raid does to a piece, as an order, as a plan and as news. */
export const raidWords = (piece: Pick<Piece, "kind" | "grown"> | undefined): { readonly order: string; readonly plan: string; readonly did: string } =>
  piece?.kind === "city" ? { order: "Black out an arcology", plan: "black out your arcology", did: "blacked out an arcology" }
    : piece?.kind === "building" ? { order: "Bring down a second storey", plan: "bring down your second storey", did: "brought down a second storey" }
      : piece?.grown === false || piece?.grown === undefined ? { order: "Burn down a young forest", plan: "burn down your young forest", did: "burned down a young forest" } : { order: "Burn a wild forest", plan: "burn your wild forest", did: "burned a wild forest" };

/** The same, from what is known once it has happened. */
export const raidNews = (event: { readonly kind: "forest" | "city" | "building"; readonly burnt?: boolean }): string => raidWords({ kind: event.kind, grown: !event.burnt }).did;
