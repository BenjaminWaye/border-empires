import type { CrestCosmeticId } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import { crestFor } from "../client-house-crest/client-house-crest.js";

export type PostFlag = { color: string; crest: CrestCosmeticId | undefined };
export type PostAppearance = Partial<Pick<ClientState, "playerCosmetics">>;

export function postFlag(
  state: PostAppearance | undefined,
  ownerId: string | undefined,
  colorFor?: (id: string) => string
): PostFlag {
  return {
    color: (ownerId && colorFor?.(ownerId)) || "#154885",
    crest: state?.playerCosmetics ? crestFor({ playerCosmetics: state.playerCosmetics }, ownerId) : undefined
  };
}
