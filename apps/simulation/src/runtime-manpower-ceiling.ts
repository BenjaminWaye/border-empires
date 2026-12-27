import type { DomainPlayer } from "@border-empires/game-domain";

type OverflowHolder = Pick<DomainPlayer, "waystationManpowerOverflow">;

/**
 * The most manpower a player may currently hold: their manpower cap plus any
 * unspent one-time reserve overflow (Waystations, landing reserves, ancillary
 * recovery and conversion). Ordinary sources (regen, refunds, cap growth) stop
 * at the cap, so a player who loses towns doesn't keep manpower above their
 * new, lower cap unless covered by an unspent reserve.
 */
export const manpowerCeiling = (player: OverflowHolder, cap: number): number =>
  cap + Math.max(0, player.waystationManpowerOverflow ?? 0);

/**
 * Credits returned/refunded manpower, clamped to {@link manpowerCeiling}
 * rather than the bare cap -- a bare-cap clamp would silently erase a
 * player's waystation overflow the moment any refund landed.
 */
export const creditManpower = (player: OverflowHolder & Pick<DomainPlayer, "manpower">, amount: number, cap: number): void => {
  player.manpower = Math.min(manpowerCeiling(player, cap), player.manpower + amount);
};

/** The part of `amount` a hold takes from above the cap: what a refund has to be allowed to put back there. */
export const overflowPartOfHold = (player: Pick<DomainPlayer, "manpower">, amount: number, cap: number): number =>
  Math.max(0, Math.min(amount, player.manpower - cap));

const reopenOverflow = (player: OverflowHolder, heldOverflow: number): void => {
  if (heldOverflow > 0) player.waystationManpowerOverflow = Math.max(0, player.waystationManpowerOverflow ?? 0) + heldOverflow;
};

/**
 * Gives a held amount back. The overflow allowance shrinks to what the player holds while an order waits, so
 * the part taken from above the cap (`heldOverflow`) reopens it first; without that, a refused or cancelled
 * order cost a player above their cap its whole hold.
 */
export const refundHeldManpower = (player: OverflowHolder & Pick<DomainPlayer, "manpower">, amount: number, heldOverflow: number, cap: number): void => {
  reopenOverflow(player, heldOverflow);
  creditManpower(player, amount, cap);
};

/**
 * Hands a held amount back unclamped to an order that charges it straight away. The allowance reopens too: if the
 * order is refused instead, the next settle would otherwise cut the player back to their cap.
 */
export const releaseHeldManpower = (player: OverflowHolder & Pick<DomainPlayer, "manpower">, amount: number, heldOverflow = 0): void => {
  reopenOverflow(player, heldOverflow);
  player.manpower = Math.max(0, player.manpower) + amount;
};

/**
 * Shrinks the overflow allowance to what the player still holds above the cap,
 * so spent overflow can't be regained later (by regen or a refund). Called
 * whenever manpower is settled (refreshManpowerOnlyForPlayer).
 */
export const settleWaystationManpowerOverflow = (player: OverflowHolder & Pick<DomainPlayer, "manpower">, cap: number): void => {
  if (player.waystationManpowerOverflow === undefined) return;
  const remaining = Math.max(0, Math.min(player.waystationManpowerOverflow, player.manpower - cap));
  if (remaining > 0) player.waystationManpowerOverflow = remaining;
  else delete player.waystationManpowerOverflow;
};

/** Adds `amount` manpower on top of the player's (already-settled) manpower, allowing it to exceed the cap. */
export const grantOverflowManpower = (player: OverflowHolder & Pick<DomainPlayer, "manpower">, amount: number, cap: number): void => {
  player.manpower = Math.max(0, player.manpower) + amount;
  const aboveCap = player.manpower - cap;
  if (aboveCap > 0) player.waystationManpowerOverflow = aboveCap;
};
