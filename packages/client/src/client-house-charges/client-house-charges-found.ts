// The land a kept desert or tundra charge names. Finding it was silent (fast playtest run 6, pt-explorer: a day's
// search ended on a tile that only said "Sand"): the first tile of it seen gets a celebration card, once per deal,
// and its tiles carry the name.
import { HOUSE_CHARGE_REGION_GARRISON_SHARE, type HouseChargeView } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import { markUnlockSeen, readSeenUnlocks } from "../client-unlock-celebration/client-unlock-celebration-detect.js";
import { queueUnlockCelebration, type UnlockCelebration } from "../client-unlock-celebration/client-unlock-celebration.js";
import { houseChargeCardArtSvg } from "./client-house-charge-cards.js";

type FoundState = Pick<ClientState, "houseCharges" | "tiles"> & Partial<Pick<ClientState, "tilesRevision">>;

const isNamedRegion = (charge: HouseChargeView): boolean => charge.kind === "DESERT" || charge.kind === "TUNDRA";

/** The name of the kept charge's desert or tundra this tile lies in, if any. */
export const chargeRegionNameAt = (state: Pick<ClientState, "houseCharges">, tileKey: string): string | undefined =>
  state.houseCharges?.charges.find((charge) => charge.kept && isNamedRegion(charge) && charge.areaTileKeys?.includes(tileKey))?.targets[0]?.name;

export const foundCelebration = (charge: HouseChargeView): UnlockCelebration => {
  const size = charge.areaTiles ?? charge.areaTileKeys?.length ?? 0;
  return {
    kind: "charge",
    eyebrow: "Found",
    title: charge.targets[0]?.name ?? charge.title,
    line: `${size} tiles · your charge asks for ${Math.ceil(size * HOUSE_CHARGE_REGION_GARRISON_SHARE)} garrisoned`,
    iconHtml: houseChargeCardArtSvg({ kind: charge.kind })
  };
};

let checked: { charges: FoundState["houseCharges"]; revision: number | undefined } | undefined;

/** Called each HUD frame; looks only when the charges or the tiles changed. */
export const celebrateFoundRegions = (state: FoundState): void => {
  const payload = state.houseCharges;
  if (!payload || (checked && checked.charges === payload && checked.revision === state.tilesRevision && state.tilesRevision !== undefined)) return;
  checked = { charges: payload, revision: state.tilesRevision };
  const regions = payload.charges.filter((charge) => isNamedRegion(charge) && charge.areaTileKeys?.some((key) => state.tiles.has(key)));
  if (regions.length === 0) return;
  const seen = readSeenUnlocks();
  for (const charge of regions) {
    const key = `found:${payload.dealtAt}:${charge.id}`;
    if (seen.has(key)) continue;
    markUnlockSeen(key);
    // Already in view when the charge was dealt: nothing was found.
    if (charge.kept) queueUnlockCelebration(foundCelebration(charge));
  }
};

/** Test-only. */
export const resetFoundRegionsForTests = (): void => {
  checked = undefined;
};
