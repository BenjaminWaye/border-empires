// What Disband Flag actually gives back. The server credits a disbanded flag through creditManpower
// (apps/simulation/src/runtime-manpower-ceiling.ts), which stops at the pool's ceiling, so a flag disbanded into a
// nearly full pool returns only the room left and the rest is lost. Playtest Run 7: Disband said "returns 130" and
// gave back about 52; another said 150 and gave back none, because the label ignored the cap.
//
// The ceiling is the manpower cap plus any unspent reserve overflow (Waystations and the like). The client doesn't
// get the overflow, but the server settles it down to what the player holds above the cap, so a pool above its cap
// is already at its ceiling: max(cap, pool) is the ceiling the server will apply.

/** Manpower Disband returns for a flag holding `staged`, given the pool and its cap. */
export const musterDisbandRefund = (staged: number, pool: number, poolCap: number): number => {
  const room = Math.max(poolCap, pool) - pool;
  return Math.floor(Math.max(0, Math.min(staged, room)));
};

/** The Disband row's cost line: "Returns 130 MP", or "Returns 52 MP · pool near full" when the cap cuts it. */
export const musterDisbandCostText = (staged: number, refund: number): string => {
  if (refund >= staged) return `Returns ${refund} MP`;
  return `Returns ${refund} MP · pool ${refund > 0 ? "near full" : "full"}`;
};

/** The Disband row's detail line, saying what is lost when the pool can't take it all. */
export const musterDisbandDetailText = (staged: number, refund: number): string => {
  if (refund >= staged) return `Return ${refund} manpower to your pool and remove the flag.`;
  return `Return ${refund} of ${staged} manpower and remove the flag. Your pool is ${refund > 0 ? "near" : "at"} its cap, so ${staged - refund} is lost.`;
};
