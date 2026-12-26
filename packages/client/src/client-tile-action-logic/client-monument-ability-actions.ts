// Your own monument's ability row (Exchange Levy, Worldbreaker Shot, Aegis Lock, Launch Satellite,
// Sky Dock Bombard). Each needs the monument active, Ambaric power (worked out on the client,
// client-ambaric-power.ts), a free resource slot (not dormant) and its cooldown spent, as the
// server's handlers check; the first that fails is the greyed reason,
// so "no Ambaric Transformer nearby" shows before the shot rather than as a server rejection.
import type { Tile, TileActionDef } from "../client-types.js";
import type { ClientState } from "../client-state/client-state.js";
import { AMBARIC_POWER_MISSING_REASON, isOwnStructureAmbaricPowered } from "../client-ambaric-power/client-ambaric-power.js";
import { tileActionAvailability } from "./client-tile-action-availability.js";
import type { TileActionLogicDeps } from "./client-tile-action-logic.js";

type MonumentDeps = Pick<TileActionLogicDeps, "abilityCooldownRemainingMs" | "formatCooldownShort">;

type MonumentAbility = { id: TileActionDef["id"]; label: string; offline: string; cost: string; cooldownMs: (structure: NonNullable<Tile["economicStructure"]>) => number };

const MONUMENT_ABILITIES = (deps: MonumentDeps, now: number): Partial<Record<string, MonumentAbility>> => ({
  // §15/§17: free, single chosen target via crystal-targeting (like Sovereign Siege Engine Strike), 24hr cooldown.
  IMPERIAL_EXCHANGE: { id: "imperial_exchange_levy", label: "Exchange Levy", offline: "Monument still offline", cost: "Free • pick a rival, take 100% of their coin • 24h cooldown", cooldownMs: () => deps.abilityCooldownRemainingMs("imperial_exchange_levy") },
  // The engine-saved 24h cooldown outlives the in-memory one across reloads.
  SOVEREIGN_SIEGE_ENGINE: { id: "sovereign_siege_engine_strike", label: "Worldbreaker Shot", offline: "Monument still offline", cost: "Free • 3x3 crater: towns lose 5M pop (destroyed at 0), buildings destroyed • once every 24h", cooldownMs: (s) => Math.max(deps.abilityCooldownRemainingMs("sovereign_siege_engine_strike"), (s.bombardCooldownUntil ?? 0) - now) },
  AEGIS_DOME: { id: "aegis_lock", label: "Aegis Lock", offline: "Monument still offline", cost: "Free • 15m regional lockdown • 60m cooldown", cooldownMs: () => deps.abilityCooldownRemainingMs("aegis_lock") },
  ASTRAL_DOCK: { id: "astral_dock_launch", label: "Launch Satellite", offline: "Monument still offline", cost: "full-map vision for 24h • wait for current satellite to come down before relaunching", cooldownMs: () => deps.abilityCooldownRemainingMs("astral_dock_launch") },
  SKY_DOCK: { id: "sky_dock_bombard", label: "Sky Dock Bombard", offline: "Sky Dock still building", cost: "Free • 20m cooldown • strip ownership from 3×3, destroying Relay Beacons, siege structures and unfinished builds (per-tile miss, +25% near forts)", cooldownMs: (s) => Math.max(0, (s.bombardCooldownUntil ?? 0) - now) }
});

export const monumentAbilityActions = (state: ClientState, tile: Tile, deps: MonumentDeps, now = Date.now()): TileActionDef[] => {
  const structure = tile.economicStructure;
  if (!structure || structure.ownerId !== state.me) return [];
  const ability = MONUMENT_ABILITIES(deps, now)[structure.type];
  if (!ability) return [];
  const active = structure.status === "active";
  const powered = active && isOwnStructureAmbaricPowered(state, tile, now);
  const cooldown = ability.cooldownMs(structure);
  const dormant = state.dormantStructures.find((item) => item.key === `${tile.x},${tile.y}:economicStructure`);
  const reason = !active ? ability.offline : !powered ? AMBARIC_POWER_MISSING_REASON : dormant ? `Dormant: needs a free ${dormant.resources.join(" + ")} slot` : cooldown > 0 ? `Cooldown ${deps.formatCooldownShort(cooldown)}` : "";
  return [{ id: ability.id, label: ability.label, ...tileActionAvailability(reason === "", reason, ability.cost) }];
};
