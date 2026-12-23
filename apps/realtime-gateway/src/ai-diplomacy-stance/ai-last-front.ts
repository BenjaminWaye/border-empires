// Whether a truce would close a boxed-in AI's last open front.
//
// An AI with no land left to claim only grows by taking a rival's. Truces
// rolled over between such AIs until every border was at peace and nobody
// grew (staging, 2026-12-23; docs/ai-conquest-plan.md). So the AI keeps one
// rival it can attack: a truce with the last of them is priced like one with
// a House it is beating, and it doesn't go asking for it. An AI being overrun
// (ai-war-outlook.ts SUE_FOR_PEACE) still sues, and the tutorial's welcome
// truce still applies. Nothing here looks at whether the rival is human.
import { WORLD_HEIGHT, WORLD_WIDTH, wrapX, wrapY } from "@border-empires/shared";

/** OPEN: room to grow, or unknown. BOXED_IN: other rivals are still open to attack. LAST_FRONT: this rival is the only one. */
export type AiFrontState = "OPEN" | "BOXED_IN" | "LAST_FRONT";

type Tile = { x: number; y: number; ownerId?: string | undefined };

const key = (x: number, y: number): string => `${wrapX(x, WORLD_WIDTH)},${wrapY(y, WORLD_HEIGHT)}`;

/** True when a House other than `exclude`, not at peace with the AI, touches its land (8 neighbours, as attacks step). */
export const hasOpenFrontBesides = (tiles: readonly Tile[], aiId: string, exclude: string, atPeaceWith: (playerId: string) => boolean): boolean => {
  const ownerByKey = new Map<string, string>();
  for (const tile of tiles) if (tile.ownerId) ownerByKey.set(key(tile.x, tile.y), tile.ownerId);
  const closed = new Set([aiId, exclude]);
  for (const tile of tiles) {
    if (tile.ownerId !== aiId) continue;
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        const owner = ownerByKey.get(key(tile.x + dx, tile.y + dy));
        if (!owner || closed.has(owner)) continue;
        if (!owner.startsWith("barbarian-") && !atPeaceWith(owner)) return true;
        closed.add(owner);
      }
    }
  }
  return false;
};

export const aiFrontState = (input: {
  tiles: readonly Tile[];
  aiPlayerId: string;
  requesterId: string;
  bordersTouch: boolean;
  /** hasOtherExpansionInTiles: only a definite false is boxed in. */
  hasOtherExpansion: boolean | undefined;
  /** Whether the AI is allied or truced with a House; undefined = unknown, so no front is called the last. */
  atPeaceWith: ((playerId: string) => boolean) | undefined;
}): AiFrontState => {
  if (input.hasOtherExpansion !== false) return "OPEN";
  if (!input.bordersTouch || !input.atPeaceWith) return "BOXED_IN";
  return hasOpenFrontBesides(input.tiles, input.aiPlayerId, input.requesterId, input.atPeaceWith) ? "BOXED_IN" : "LAST_FRONT";
};

/** Who the AI can't attack: its bond of fealty and its running truces. */
export const atPeaceLookup = (social: { allies: readonly string[]; activeTruces: readonly { otherPlayerId: string }[] }): ((playerId: string) => boolean) => {
  const peaceful = new Set([...social.allies, ...social.activeTruces.map((truce) => truce.otherPlayerId)]);
  return (playerId) => peaceful.has(playerId);
};
