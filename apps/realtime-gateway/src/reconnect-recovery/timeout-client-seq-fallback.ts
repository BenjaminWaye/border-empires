/**
 * The clientSeq the INIT hands out when the command store cannot say what the
 * player's next one is (the read timed out). It used to be 1, so a fresh page
 * load restarted at 1 and every command it sent collided with an existing
 * (player, clientSeq) row: the gateway then reassigned each one into the
 * server range, at an extra persist round-trip and a warn event apiece.
 *
 * Unix seconds sit above any counter a player reaches by sending commands one
 * at a time, so a fresh client seeded here starts clear of its old rows. It
 * must be seconds, not milliseconds: simulation.proto carries client_seq as
 * uint32, and seconds fit until 2106. A later INIT whose read succeeds returns
 * max + 1, so the counter simply carries on from the seed.
 *
 * Residual risk: two timeout INITs for one player collide only if the player
 * sent more commands between them than seconds passed. The gateway's
 * collision reassignment (frontier-submit) still covers that case.
 */
export const UINT32_MAX_CLIENT_SEQ = 0xffff_ffff;

export const timeoutFallbackNextClientSeq = (nowMs: number): number =>
  Math.min(UINT32_MAX_CLIENT_SEQ, Math.max(1, Math.floor(nowMs / 1_000)));
