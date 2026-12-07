import { landmarkSuperTileAt } from "@border-empires/shared";

type PreviewSiteTile = {
  x: number;
  y: number;
  terrain?: string | undefined;
  townType?: string | undefined;
  dockId?: string | undefined;
  afcJson?: string | undefined;
  naturalWonderJson?: string | undefined;
  fortJson?: string | undefined;
  siegeBatteryJson?: string | undefined;
  economicStructureJson?: string | undefined;
  observatoryJson?: string | undefined;
};

/**
 * The tile an attack aimed at `tile` fights over: the AFC/relic centre when
 * `tile` is a member of its super tile, otherwise `tile` itself. Mirrors the
 * sim's superTileActionTarget (runtime-frontier-command.ts), so a fort on an
 * AFC is previewed for an attack aimed at any of the AFC's tiles.
 */
export const previewSuperTileCentre = <T extends PreviewSiteTile>(tiles: ReadonlyMap<string, T>, tile: T): T => {
  const lookup = {
    get: (key: string) => {
      const source = tiles.get(key);
      if (!source) return undefined;
      return {
        source,
        x: source.x,
        y: source.y,
        terrain: source.terrain,
        town: source.townType || undefined,
        dockId: source.dockId || undefined,
        afc: Boolean(source.afcJson),
        naturalWonder: Boolean(source.naturalWonderJson),
        fort: source.fortJson || undefined,
        siegeBattery: source.siegeBatteryJson || undefined,
        economicStructure: source.economicStructureJson || undefined,
        observatory: source.observatoryJson || undefined
      };
    }
  };
  return landmarkSuperTileAt(lookup, tile.x, tile.y)?.centre.source ?? tile;
};
