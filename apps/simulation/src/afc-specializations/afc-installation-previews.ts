import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { afcSpecializationProgress, type LandmarkTile } from "@border-empires/shared";
import { techEntryById } from "../tech-domain-bridge/tech-domain-catalogs.js";
import { previewScarcityDelivery } from "./afc-installation-grants.js";
import { reconcileAfcCoreTowns } from "./afc-core-towns.js";
import { COLONIAL_CHARTER_PREVIEW } from "./afc-colonial-charter-preview.js";

/** Small factual summaries, not full tile/deposit records. Selection revalidates them. */
export function afcInstallationPreviews(player: Pick<DomainPlayer, "id" | "techIds" | "domainIds" | "afcUpgradeRuleset" | "afcCoreTownKeys">, settled: readonly DomainTileState[] | (() => readonly DomainTileState[]), landmarkTiles?: Pick<ReadonlyMap<string, LandmarkTile>, "get">): Record<string, string> {
  if (player.afcUpgradeRuleset !== "afc-v1") return {};
  const { choices } = afcSpecializationProgress(player, techEntryById.values());
  // A thunk is only asked while an upgrade that needs it is open: every PLAYER_UPDATE comes through here.
  if (!choices.includes("afc-exchequer-2") && !choices.includes("afc-exchequer-5")) return choices.includes("afc-dominion-2") ? { "afc-dominion-2": COLONIAL_CHARTER_PREVIEW } : {};
  const tiles = typeof settled === "function" ? settled() : settled;
  const landmarks = (): Pick<ReadonlyMap<string, LandmarkTile>, "get"> =>
    landmarkTiles ?? new Map(tiles.filter((tile) => tile.afc || tile.naturalWonder).map((tile) => [`${tile.x},${tile.y}`, tile]));
  const charter = choices.includes("afc-dominion-2") ? { "afc-dominion-2": COLONIAL_CHARTER_PREVIEW } : {};
  if (choices.includes("afc-exchequer-2")) {
    const preview = previewScarcityDelivery(player, tiles, landmarks());
    return { ...charter, "afc-exchequer-2": preview.fallback ? "No eligible unboosted deposit or linked field. Delivery supplies 1 permanent FOOD slot instead."
      : preview.resource === "FOOD"
        ? `Current delivery: ${preview.deliveries.length} finished Hydrogardens on FOOD deposits. No Manifest required.`
        : `Current delivery: ${preview.deliveries.length} finished town refineries for linked ${preview.resource} fields. No Manifest required.` };
  }
  const towns = tiles.filter(tile => tile.ownerId === player.id && tile.ownershipState === "SETTLED" && tile.town);
  const copy = { ...player, afcCoreTownKeys: [...(player.afcCoreTownKeys ?? [])] };
  const core = new Set(reconcileAfcCoreTowns(copy, towns.map(tile => [`${tile.x},${tile.y}`, tile.town!.populationTier])));
  let population = 0, count = 0;
  for (const tile of towns) {
    const town = tile.town!;
    if (!core.has(`${tile.x},${tile.y}`) || town.populationTier === "METROPOLIS" || typeof town.population !== "number" || typeof town.maxPopulation !== "number") continue;
    const gain = Math.max(0, Math.min(town.maxPopulation, Math.floor(town.population * 1.5)) - town.population);
    if (gain > 0) { population += gain; count += 1; }
  }
  return { "afc-exchequer-5": `Current consignment: +${population} population across ${count} core towns with headroom. Core Coin output: +100% permanently.` };
}
