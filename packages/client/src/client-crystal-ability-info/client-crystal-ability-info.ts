import { AETHER_TOWER_BASE_SHOTS, OBSERVATORY_CAST_RADIUS } from "@border-empires/shared";
import { AETHER_BRIDGE_MAX_SEA_TILES } from "@border-empires/game-domain";
import { abilityIconHtml } from "../client-ability-icons/client-ability-icons.js";
import type { TechInfo } from "../client-types.js";

export type CrystalAbilityInfoKey =
  | "reveal_empire"
  | "reveal_empire_stats"
  | "aether_wall"
  | "survey_sweep"
  | "aether_lance"
  | "retort_recasting"
  | "aether_bridge"
  | "siphon"
  | "aether_emp"
  | "city_overclock"
  | "stormfront"
  | "aegis_lock"
  | "astral_dock_launch"
  | "create_mountain"
  | "remove_mountain";

export type CrystalAbilityInfoView = {
  title: string;
  detail: string;
  target: string;
  costBits: string[];
  cooldownLabel?: string;
  towerShotLabel?: string;
  durationLabel?: string;
  upkeepLabel?: string;
};

// Abilities cast from an Aether Tower have no cooldown of their own: each
// spends one of the tower's shots (aether-tower-shots.ts).
const TOWER_SHOT_LABEL = `1 Aether Tower shot (${AETHER_TOWER_BASE_SHOTS} per tower per 24h)`;
const AETHER_BRIDGE_DURATION_MS = 8 * 60_000;
const AETHER_WALL_DURATION_MS = 20 * 60_000;
const AETHER_EMP_DURATION_MS = 15 * 60_000;
const CITY_OVERCLOCK_COOLDOWN_MS = 45 * 60_000;
const CITY_OVERCLOCK_DURATION_MS = 15 * 60_000;
const STORMFRONT_COOLDOWN_MS = 45 * 60_000;
const STORMFRONT_DURATION_MS = 15 * 60_000;
const AEGIS_LOCK_COOLDOWN_MS = 60 * 60_000;
const AEGIS_LOCK_DURATION_MS = 15 * 60_000;
// Cooldown matches the satellite's own uptime — you must wait for the
// current satellite to come down before launching another.
const ASTRAL_DOCK_COOLDOWN_MS = 24 * 60 * 60_000;
const ASTRAL_DOCK_DURATION_MS = 24 * 60 * 60_000;

export const crystalAbilityNameForKey = (key: CrystalAbilityInfoKey): string => {
  if (key === "reveal_empire") return "Reveal Empire";
  if (key === "reveal_empire_stats") return "Reveal Empire Stats";
  if (key === "aether_wall") return "Aether Wall";
  if (key === "survey_sweep") return "Survey Sweep";
  if (key === "aether_lance") return "Aether Purge";
  if (key === "retort_recasting") return "Retort Transmutation";
  if (key === "aether_bridge") return "Aether Bridge";
  if (key === "siphon") return "Siphon";
  if (key === "aether_emp") return "Aether EMP";
  if (key === "city_overclock") return "City Overclock";
  if (key === "stormfront") return "Stormfront";
  if (key === "aegis_lock") return "Aegis Lock";
  if (key === "astral_dock_launch") return "Launch Satellite";
  if (key === "create_mountain") return "Create Mountain";
  return "Remove Mountain";
};

export const relatedCrystalAbilitiesForTech = (tech: Pick<TechInfo, "effects">): CrystalAbilityInfoKey[] => {
  const effects = tech.effects ?? {};
  const out = new Set<CrystalAbilityInfoKey>();
  if (effects.unlockRevealEmpire === true) out.add("reveal_empire");
  if (effects.unlockRevealEmpireStats === true) out.add("reveal_empire_stats");
  if (effects.unlockAetherWall === true) out.add("aether_wall");
  if (effects.unlockSurveySweep === true) out.add("survey_sweep");
  if (effects.unlockAetherLance === true) out.add("aether_lance");
  if (effects.unlockRetortRecasting === true) out.add("retort_recasting");
  if (effects.unlockSabotage === true) out.add("siphon");
  if (effects.unlockAetherEmp === true) out.add("aether_emp");
  if (effects.unlockCityOverclock === true) out.add("city_overclock");
  if (effects.unlockNavalInfiltration === true) out.add("aether_bridge");
  if (effects.unlockStormfront === true) out.add("stormfront");
  if (effects.unlockAegisLock === true) out.add("aegis_lock");
  if (effects.unlockAstralDockLaunch === true) out.add("astral_dock_launch");
  if (effects.unlockTerrainShaping === true) {
    out.add("create_mountain");
    out.add("remove_mountain");
  }
  return [...out];
};

export const crystalAbilityInfoButtonHtml = (key: CrystalAbilityInfoKey, label?: string): string =>
  `<button class="inline-info-link" type="button" data-crystal-ability-info="${key}">${label ?? crystalAbilityNameForKey(key)}</button>`;

export const crystalAbilityInfoForKey = (
  key: CrystalAbilityInfoKey,
  deps: { formatCooldownShort: (ms: number) => string }
): CrystalAbilityInfoView => {
  if (key === "reveal_empire") {
    return {
      title: "Reveal Empire",
      detail: "See all of one empire's land, live, until you cancel.",
      target: "A tile of that empire.",
      costBits: []
    };
  }
  if (key === "survey_sweep") {
    return {
      title: "Survey Sweep",
      detail: "Marks hidden resources and towns in a 50x50 area.",
      target: "One of your active Aether Towers.",
      costBits: [],
      towerShotLabel: TOWER_SHOT_LABEL
    };
  }
  if (key === "aether_lance") {
    return {
      title: "Aether Purge",
      detail: "Turns an enemy tile neutral. Destroys its Relay Beacon, siege engine or unfinished building.",
      target: "Enemy garrisoned or frontier tile within Aether Tower range.",
      costBits: [],
      towerShotLabel: TOWER_SHOT_LABEL
    };
  }
  if (key === "aether_bridge") {
    return {
      title: "Aether Bridge",
      detail: `A temporary crossing over up to ${AETHER_BRIDGE_MAX_SEA_TILES} sea tiles.`,
      target: "A coast not shielded by an enemy Aether Tower.",
      costBits: [],
      towerShotLabel: TOWER_SHOT_LABEL,
      durationLabel: deps.formatCooldownShort(AETHER_BRIDGE_DURATION_MS)
    };
  }
  if (key === "retort_recasting") {
    return {
      title: "Retort Transmutation",
      detail: "Turns a deposit into another resource.",
      target: "A deposit in tower range with nothing built on it.",
      costBits: [],
      towerShotLabel: TOWER_SHOT_LABEL
    };
  }
  if (key === "reveal_empire_stats") {
    return {
      title: "Reveal Empire Stats",
      detail: "One look at an empire's coin, manpower and land.",
      target: "A tile of that empire.",
      costBits: [],
      towerShotLabel: TOWER_SHOT_LABEL
    };
  }
  if (key === "aether_wall") {
    return {
      title: "Aether Wall",
      detail: "Nothing crosses up to 3 border edges, either way.",
      target: "One of your garrisoned border tiles.",
      costBits: [],
      towerShotLabel: TOWER_SHOT_LABEL,
      durationLabel: deps.formatCooldownShort(AETHER_WALL_DURATION_MS)
    };
  }
  if (key === "siphon") {
    return {
      title: "Siphon",
      detail:
        `Drains an enemy town or resource within ${OBSERVATORY_CAST_RADIUS} tiles of your Aether Tower (farther with range upgrades), and the 8 tiles around it: their slots count for you and their towns produce nothing. That tower can't cast meanwhile.`,
      target: "An unshielded enemy town or resource in tower range.",
      costBits: [],
      towerShotLabel: `${TOWER_SHOT_LABEL}, spent when the siphon starts`,
      durationLabel: "Until cancelled"
    };
  }
  if (key === "aether_emp") {
    return {
      title: "Aether EMP",
      detail: "Knocks out nearby Ambaric Transformers and what they power.",
      target: "An enemy tile near an Ambaric Transformer, in tower range.",
      costBits: [],
      towerShotLabel: TOWER_SHOT_LABEL,
      durationLabel: deps.formatCooldownShort(AETHER_EMP_DURATION_MS)
    };
  }
  if (key === "city_overclock") {
    return {
      title: "City Overclock",
      detail: "Boosts a city and its linked towns.",
      target: "One of your cities.",
      costBits: [],
      cooldownLabel: deps.formatCooldownShort(CITY_OVERCLOCK_COOLDOWN_MS),
      durationLabel: deps.formatCooldownShort(CITY_OVERCLOCK_DURATION_MS)
    };
  }
  if (key === "stormfront") {
    return {
      title: "Stormfront",
      detail: "Blinds vision and stops bombardment and Aether Towers inside.",
      target: "30 tiles around a Resonance Grid.",
      costBits: [],
      cooldownLabel: deps.formatCooldownShort(STORMFRONT_COOLDOWN_MS),
      durationLabel: deps.formatCooldownShort(STORMFRONT_DURATION_MS)
    };
  }
  if (key === "aegis_lock") {
    return {
      title: "Aegis Lock",
      detail: "Nothing in the dome can be taken or broken.",
      target: "25 tiles around your Aegis Dome.",
      costBits: [],
      cooldownLabel: deps.formatCooldownShort(AEGIS_LOCK_COOLDOWN_MS),
      durationLabel: deps.formatCooldownShort(AEGIS_LOCK_DURATION_MS)
    };
  }
  if (key === "astral_dock_launch") {
    return {
      title: "Launch Satellite",
      detail: "See the whole map.",
      target: "Your powered Astral Dock.",
      costBits: [],
      cooldownLabel: deps.formatCooldownShort(ASTRAL_DOCK_COOLDOWN_MS),
      durationLabel: deps.formatCooldownShort(ASTRAL_DOCK_DURATION_MS)
    };
  }
  if (key === "create_mountain") {
    return {
      title: "Create Mountain",
      detail: "Blocks a route.",
      target: "Empty land within 2 tiles of yours.",
      costBits: [],
      towerShotLabel: TOWER_SHOT_LABEL
    };
  }
  return {
    title: "Remove Mountain",
    detail: "Reopens a pass.",
    target: "Mountain tile within 2 tiles of your territory.",
    costBits: [],
    towerShotLabel: TOWER_SHOT_LABEL
  };
};

export const renderCrystalAbilityInfoOverlay = (
  crystalAbilityInfoKey: string,
  deps: { formatCooldownShort: (ms: number) => string }
): string => {
  const key = crystalAbilityInfoKey as CrystalAbilityInfoKey | "";
  if (!key) return "";
  const info = crystalAbilityInfoForKey(key, deps);
  const metaCards = [
    ...info.costBits.map((bit) => ({ label: "Cost", value: bit })),
    { label: "Target", value: info.target },
    ...(info.towerShotLabel ? [{ label: "Uses", value: info.towerShotLabel }] : []),
    ...(info.cooldownLabel ? [{ label: "Cooldown", value: info.cooldownLabel }] : []),
    ...(info.durationLabel ? [{ label: "Duration", value: info.durationLabel }] : []),
    ...(info.upkeepLabel ? [{ label: "Upkeep", value: info.upkeepLabel }] : [])
  ];
  const metaHtml = metaCards
    .map((item) => `<div class="structure-info-meta-card"><span>${item.label}</span><strong>${item.value}</strong></div>`)
    .join("");
  return `<div class="structure-info-backdrop" data-crystal-ability-info-close="backdrop"></div>
    <div class="structure-info-modal" role="dialog" aria-modal="true" aria-labelledby="crystal-ability-info-title">
      <button class="structure-info-close" type="button" aria-label="Close crystal ability details" data-crystal-ability-info-close="button">×</button>
      <div class="structure-info-scroll">
        <div class="structure-info-hero">
          <div class="structure-info-art has-image">${abilityIconHtml(key, "structure-info-image ability-info-image")}</div>
          <div class="structure-info-head">
            <div class="structure-info-kicker">Ability</div>
            <h3 id="crystal-ability-info-title">${info.title}</h3>
            <p>${info.detail}</p>
          </div>
        </div>
        <div class="structure-info-meta">
          ${metaHtml}
        </div>
      </div>
    </div>`;
};
