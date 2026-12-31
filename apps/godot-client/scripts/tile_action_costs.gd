class_name TileActionCosts
extends RefCounted
## The prices, times and cost lines the web's tile actions quote, from the
## same rules: packages/shared config.ts (claim, garrison and beacon costs),
## expand-manpower-cost.ts, frontier-claim-duration.ts, structure-costs.ts,
## and the client's wording (client-constants.ts frontierClaimCostLabelForTile,
## client-relay-beacon-build-time.ts, client-app-runtime-utils.ts
## formatCooldownShort, client-resource-slot-reason.ts).

const FRONTIER_CLAIM_COST := 0
const SETTLE_COST := 0
const EXPAND_MANPOWER_COST := 10
const SETTLE_MANPOWER_COST := 20
const EXPAND_FREE_DISTANCE := 3
const EXPAND_PER_TILE := 5
const FRONTIER_CLAIM_MS := 7500.0
const FOREST_CLAIM_MULT := 1.5
const HILLS_CLAIM_PENALTY_MS := 3750.0
const STRUCTURE_BUILD_MS := 60000.0
const BEACON_BUILD_MS := 30000.0
const STRUCTURE_REMOVAL_MS := 30000.0
const BEACON_FIRST_TIER_COUNT := 5
const BEACON_FIRST_TIER_MANPOWER := 50
const BEACON_MANPOWER := 100
const BEACON_FREE_FOOD_SLOTS := 5
const BEACON_VISION_BONUS := 5
const AETHER_BRIDGE_MAX_SEA_TILES := 10
const OUT_OF_REACH := "Outside your reach"


## rivalReachGarrisonReason (client-reach-incursion.ts): why Garrison is refused on land won inside a rival's reach,
## or "". No beacon of ours takes that ground while an anchor of theirs there stands.
static func rival_reach_reason(session: LiveSession, state: Dictionary) -> String:
	var rival := String(state.get("reachOwnerId", ""))
	if String(state.get("ownerId", "")) != session.self_id or rival in ["", session.self_id] or rival.begins_with("barbarian"):
		return ""
	var name := session.name_of(rival)
	return "Inside %s Reach · theirs until their towns and beacons there fall" % ("Enemy" if name in ["", rival] else name)


## Garrison's reason on our frontier beyond reach; `toward`: a row beside it already offers the beacon.
static func garrison_reach_reason(session: LiveSession, state: Dictionary, toward: bool) -> String:
	var held := rival_reach_reason(session, state)
	if held != "":
		return held
	return OUT_OF_REACH if toward else OUT_OF_REACH + " · Relay Beacon extends reach"

const AFC_OFFLINE := "Call down a new AFC to continue construction"


## formatCooldownShort: "45s", "3m 20s", "2h 5m".
static func short_time(ms: float) -> String:
	var seconds := maxi(1, int(ceil(ms / 1000.0)))
	if seconds < 60:
		return "%ds" % seconds
	var minutes := seconds / 60
	if minutes < 60:
		return "%dm %ds" % [minutes, seconds % 60] if seconds % 60 > 0 else "%dm" % minutes
	return "%dh %dm" % [minutes / 60, minutes % 60] if minutes % 60 > 0 else "%dh" % (minutes / 60)


## buildTimeLabel: "instant" for no wait.
static func build_time(ms: float) -> String:
	return "instant" if ms <= 0.0 else short_time(ms)


static func key(world: WorldData, index: int) -> String:
	return "%d,%d" % [index % world.width, index / world.width]


static func in_reach(session: LiveSession, world: WorldData, index: int) -> bool:
	return session.reach.has(key(world, index))


static func manpower(session: LiveSession) -> float:
	return float(session.player.get("manpower", 0))


static func gold(session: LiveSession) -> float:
	return float(session.player.get("gold", 0))


static func settle_manpower(session: LiveSession) -> int:
	return int(session.player.get("settleManpowerCost", SETTLE_MANPOWER_COST))


## A House waiting for a replacement AFC builds nothing (gateAfcConstructionActions).
static func afc_offline(session: LiveSession) -> bool:
	var recovery: Variant = session.player.get("afcRecovery")
	return recovery is Dictionary and recovery.get("requiredSince") != null


## expandManpowerCostForClaim: the base price within 3 tiles of a settled
## town, AFC or dock of ours, +5 a tile beyond (Expansion Doctrine scales the surcharge).
static func expand_cost(session: LiveSession, world: WorldData, index: int) -> int:
	var anchors: Variant = session.player.get("expandPriceAnchors")
	if not (anchors is Array) or anchors.is_empty():
		return EXPAND_MANPOWER_COST
	var x := index % world.width
	var y := index / world.width
	var best := 1 << 30
	for anchor: Variant in anchors:
		if anchor is Dictionary:
			var dx := absi(x - int(anchor.get("x", 0)))
			var dy := absi(y - int(anchor.get("y", 0)))
			best = mini(best, maxi(mini(dx, world.width - dx), mini(dy, world.height - dy)))
	if best <= EXPAND_FREE_DISTANCE:
		return EXPAND_MANPOWER_COST
	var mult := clampf(float(session.player.get("expandDistanceCostMult", 1.0)), 0.0, 1.0)
	return EXPAND_MANPOWER_COST + int(floor((best - EXPAND_FREE_DISTANCE) * EXPAND_PER_TILE * mult))


## frontierClaimDurationMsAt: forest takes half again as long, hills add 3.75s.
static func claim_ms(world: WorldData, index: int) -> float:
	return FRONTIER_CLAIM_MS * (FOREST_CLAIM_MULT if TileTitle.forest(world, index) else 1.0) + (HILLS_CLAIM_PENALTY_MS if TileTitle.hills(world, index) else 0.0)


static func terrain_note(world: WorldData, index: int) -> String:
	return " (Forest)" if TileTitle.forest(world, index) else (" (Hills)" if TileTitle.hills(world, index) else "")


## routeManpowerReason (client-tile-action-neutral.ts): a route that costs more than the pool can hold says how long it is.
## `by_sea`: its first step already crosses from a dock of ours, which the steps alone don't show.
static func route_short(session: LiveSession, route: PackedInt32Array, total: int, by_sea := false) -> String:
	var cap := float(session.player.get("manpowerCap", 0))
	if cap <= 0.0 or total <= cap:
		return "Need %d manpower" % total
	var width := session.world.width
	for i in range(1, route.size()):
		by_sea = by_sea or ReachDisk.chebyshev(session.world, route[i - 1] % width, route[i - 1] / width, route[i] % width, route[i] / width) > 1
	return "%d tiles%s · needs %s manpower" % [route.size(), "" if by_sea else " by land", HudScreenChronicleAhead._count(total)]


## frontierClaimCostLabelForTile: "10 manpower + 0 coin • 11s (Forest)".
static func claim_label(world: WorldData, index: int, cost: int) -> String:
	return "%d manpower + %d coin • %ds%s" % [cost, FRONTIER_CLAIM_COST, int(round(claim_ms(world, index) / 1000.0)), terrain_note(world, index)]


## settlementSpeedMultiplierForState: every researched technology's and
## chosen AFC upgrade's settlementSpeedMult.
static func settle_speed(session: LiveSession) -> float:
	var mult := 1.0
	var techs: Array = session.player.get("techIds", []) if session.player.get("techIds") is Array else []
	var domains: Array = session.player.get("domainIds", []) if session.player.get("domainIds") is Array else []
	for book: Array in [[session.tech_catalog, techs], [session.domain_catalog, domains]]:
		for entry: Variant in book[0]:
			if entry is Dictionary and String(entry.get("id", "")) in book[1] and entry.get("effects") is Dictionary:
				var value: Variant = entry["effects"].get("settlementSpeedMult")
				if value is float or value is int:
					mult *= float(value)
	return mult if mult > 0.0 else 1.0


## settleDurationMsForState: instant while free garrisons last.
static func settle_ms(session: LiveSession, world: WorldData, index: int) -> float:
	if int(session.player.get("instantGarrisonsRemaining", 0)) > 0:
		return 0.0
	return maxf(1.0, round(claim_ms(world, index) / settle_speed(session)))


## settleTimeLabel: "Instant (2 free left)" or "11s (Forest)".
static func settle_time_label(session: LiveSession, world: WorldData, index: int) -> String:
	var ms := settle_ms(session, world, index)
	if ms == 0.0:
		return "Instant (%d free left)" % int(session.player.get("instantGarrisonsRemaining", 0))
	return "%ds%s" % [int(round(ms / 1000.0)), terrain_note(world, index)]


static func beacon_count(session: LiveSession) -> int:
	var count := 0
	for at: int in session.own_structures:
		if session.own_structures[at] == "RELAY_BEACON":
			count += 1
	return count


static func beacon_manpower(session: LiveSession) -> int:
	return BEACON_FIRST_TIER_MANPOWER if beacon_count(session) < BEACON_FIRST_TIER_COUNT else BEACON_MANPOWER


static func beacon_build_ms(session: LiveSession) -> float:
	return 0.0 if beacon_count(session) < BEACON_FIRST_TIER_COUNT else BEACON_BUILD_MS


static func free_slots(session: LiveSession, resource: String) -> int:
	var slots: Variant = session.player.get("resourceSlots")
	if not (slots is Dictionary):
		return 0
	var supply: Dictionary = slots.get("supply", {}) if slots.get("supply") is Dictionary else {}
	var demand: Dictionary = slots.get("demand", {}) if slots.get("demand") is Dictionary else {}
	return int(supply.get(resource, 0)) - int(demand.get(resource, 0))


## resourceSlotReasonText for one slot.
static func slot_reason(resource: String, free: int) -> String:
	return "Need a free %s slot%s" % [resource, " · %d short" % -free if free < 0 else ""]


## missingRelayBeaconSlotReason: the first five beacons need no FOOD slot.
static func beacon_slot_reason(session: LiveSession) -> String:
	if beacon_count(session) < BEACON_FREE_FOOD_SLOTS or free_slots(session, "FOOD") >= 1:
		return ""
	return slot_reason("FOOD", free_slots(session, "FOOD"))


## hasAbilityAccess / hasBuildTech: researched, or an AFC module installed on
## a working AFC of ours on garrisoned ground (installedAfcModuleIds).
static func ability_tech(session: LiveSession, tech: String) -> bool:
	if session.has_tech(tech):
		return true
	for at: int in session.own_afcs:
		var state := session.tile(at)
		var afc: Variant = state.get("afc")
		if afc is Dictionary and String(afc.get("status", "")) == "active" and String(state.get("ownershipState", "")) == "SETTLED" and afc.get("modules") is Array and tech in afc["modules"]:
			return true
	return false


## settleIgnoresReach: towns, docks, AFCs and Relay Beacons garrison anywhere.
static func ignores_reach(state: Dictionary) -> bool:
	var works: Variant = state.get("economicStructure")
	return state.has("town") or state.has("townName") or state.has("dockId") or state.has("afc") or (works is Dictionary and String(works.get("type", "")) == "RELAY_BEACON")
