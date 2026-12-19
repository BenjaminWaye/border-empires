// Whether one of your own monuments has Ambaric power, worked out on the client.
// The server never sends a `powered` flag for economic structures, so the monument
// buttons used to look ready and the only hint about the Ambaric Transformer came as a
// rejection after the shot (playtest 2026-12-19). This mirrors isStructurePowered in
// apps/simulation/src/runtime-ability-helpers.ts: one of your own active Ambaric
// Transformers within AMBARIC_TRANSFORMER_RADIUS (wrapped Chebyshev), not knocked out
// by Aether EMP and not dormant. Your own transformers are always in state.tiles.
import { AMBARIC_TRANSFORMER_RADIUS } from "@border-empires/game-domain";
import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";

type PowerState = Pick<ClientState, "tiles" | "me" | "dormantStructures">;

const wrappedChebyshev = (ax: number, ay: number, bx: number, by: number): number => {
  const dx = Math.abs(ax - bx);
  const dy = Math.abs(ay - by);
  return Math.max(Math.min(dx, WORLD_WIDTH - dx), Math.min(dy, WORLD_HEIGHT - dy));
};

export const AMBARIC_POWER_MISSING_REASON = `Needs an Ambaric Transformer within ${AMBARIC_TRANSFORMER_RADIUS} tiles`;

export const isOwnStructureAmbaricPowered = (state: PowerState, tile: Pick<Tile, "x" | "y">, now = Date.now()): boolean => {
  const dormant = new Set(state.dormantStructures.map((item) => item.key));
  for (const candidate of state.tiles.values()) {
    const tower = candidate.economicStructure;
    if (!tower || tower.type !== "AMBARIC_TRANSFORMER" || tower.ownerId !== state.me || tower.status !== "active") continue;
    if ((tower.disabledUntil ?? 0) > now) continue;
    if (wrappedChebyshev(candidate.x, candidate.y, tile.x, tile.y) > AMBARIC_TRANSFORMER_RADIUS) continue;
    if (dormant.has(`${candidate.x},${candidate.y}:economicStructure`)) continue;
    return true;
  }
  return false;
};
