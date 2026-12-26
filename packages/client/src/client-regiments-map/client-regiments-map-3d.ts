import { clientRegiments } from "../client-regiments/client-regiments-state.js";
import { regimentMarchColumns } from "./client-regiments-map.js";

// True-3D side of the regiments map overlay (client-regiments-map.ts): one marching company per column, timed on
// the local clock for the muster transit overlay (client-map-3d-muster-transit-sync.ts), which walks it from the
// home town to the flag. A column walking home is left out: the push doesn't say which flag it left.

export type RegimentMarch3DCompany = { fromX: number; fromY: number; toX: number; toY: number; /** Local epoch ms. */ startAt: number; arriveAt: number };

export const regimentMarch3DCompanies = (localNowMs: number = Date.now()): RegimentMarch3DCompany[] => {
  const store = clientRegiments();
  if (!store) return [];
  return regimentMarchColumns(store.regiments, localNowMs + store.clockOffsetMs)
    .filter((column) => !column.standing)
    .map((column) => ({
      fromX: column.fromX,
      fromY: column.fromY,
      toX: column.toX,
      toY: column.toY,
      startAt: column.departedAt - store.clockOffsetMs,
      arriveAt: column.arrivesAt - store.clockOffsetMs
    }));
};
