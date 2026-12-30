class_name HudScreenTownUpgradeRules
extends RefCounted
## What a town tier upgrade costs and risks, from what the client holds:
## the coin after a Census Hall (client-town-growth-quote.ts, the shared
## townHasCensusHallDiscount) and the sedative biota outlook at the next
## tier (client-town-biota-forecast.ts, client-town-next-tier-biota.ts).

const NEXT_TIER := {"SETTLEMENT": "TOWN", "TOWN": "CITY", "CITY": "GREAT_CITY", "GREAT_CITY": "METROPOLIS"}
## BIOTA_SLOTS_BY_TIER (frontier-resource-effects.ts).
const BIOTA_BY_TIER := {"SETTLEMENT": 0, "TOWN": 0, "CITY": 1, "GREAT_CITY": 3, "METROPOLIS": 6}
const SLOTS_PER_SITE := 2  # BIOTA_SLOTS_PER_SITE


static func gold(target: String, hall: bool) -> int:
	var base := int(_constants()["townUpgradeGold"].get(target, 0))
	return ceili(base * hall_mult()) if hall else base


## What a Census Hall leaves of the price, and the percent it takes off.
static func hall_mult() -> float:
	return float(_constants()["censusHallUpgradeMult"])


static func hall_percent() -> int:
	return roundi((1.0 - hall_mult()) * 100.0)


## Prices come from the exported tables (tools/export-build-catalog.mjs), never a copy here.
static func _constants() -> Dictionary:
	return BuildCatalogState.data()["constants"]


## An active Census Hall on one of this town's own support tiles (never the town tile).
static func has_hall(state: BuildCatalogState, town: int) -> bool:
	return _count(state, town, "CENSUS_HALL", state.tier_of(state.tile(town))) > 0


## The town's active Vivaria once it is at `target`: its ring and what is assigned to it change with the tier.
static func vivaria(state: BuildCatalogState, town: int, target: String) -> int:
	return _count(state, town, "VIVARIUM", target) + (1 if _active(state, town, "VIVARIUM") else 0)


static func _count(state: BuildCatalogState, town: int, type: String, tier: String) -> int:
	var count := 0
	for entry: Array in state.ring(town, BuildCatalogState.ring_radius(tier)):
		if _active(state, entry[0], type) and state.assigned_town(entry[0], {town: tier}) == town:
			count += 1
	return count


static func _active(state: BuildCatalogState, index: int, type: String) -> bool:
	var tile := state.tile(index)
	var works: Variant = tile.get("economicStructure")
	return works is Dictionary and String(works.get("type", "")) == type and String(works.get("status", "")) == "active" and String(works.get("ownerId", "")) == state.me() and String(tile.get("ownerId", "")) == state.me() and String(tile.get("ownershipState", "")) == "SETTLED"


## nextTierBiotaShortfall: {} when every town would be supplied;
## {kind: "town", received, needed} when this town would be short in any
## order; {kind: "shared", short_by} when the sites are short but which town
## goes Unruly depends on an order the client can't see.
static func shortfall(key: String, target: String, listed: Array, sites: int, own_vivaria: int) -> Dictionary:
	var needed := int(BIOTA_BY_TIER.get(target, 0))
	if needed <= 0:
		return {}
	var drawn := 0
	var others := 0
	var before := 0
	var found := false
	for entry: Variant in listed:
		if not (entry is Dictionary):
			continue
		var local := int(entry.get("local", 0))
		drawn += int(entry.get("received", 0)) - local
		if String(entry.get("tileKey", "")) == key:
			found = true
			continue
		var need := maxi(0, int(entry.get("needed", 0)) - local)
		others += need
		if not found:
			before += need
	# Never fewer site slots than the towns already draw (a stale site count would invent a shortfall).
	var slots := maxi(maxi(0, sites) * SLOTS_PER_SITE, drawn)
	var from_sites := maxi(0, needed - own_vivaria)
	var short_by := others + from_sites - slots
	if short_by <= 0:
		return {}
	# The most this town can get: what the towns known to draw before it leave.
	var remaining := maxi(0, slots - before) if found else slots
	var received := needed - from_sites + mini(from_sites, remaining)
	return {"kind": "town", "received": received, "needed": needed} if received < needed else {"kind": "shared", "short_by": short_by}


## townNextTierBiotaShortfall: the outlook for our town at `target`, from the live session.
static func forecast(state: BuildCatalogState, town: int, target: String) -> Dictionary:
	var player := state.session.player
	var breakdown: Variant = player.get("manpowerBreakdown")
	var list: Variant = breakdown.get("biotaTowns") if breakdown is Dictionary else null
	var slots: Variant = player.get("resourceSlots")
	var bonus: Variant = slots.get("bonusSupply") if slots is Dictionary else null
	var supply: Variant = bonus.get("supply") if bonus is Dictionary else null
	var sites := int(supply.get("LUXURY_BIOTA", 0)) if supply is Dictionary else 0
	return shortfall("%d,%d" % [state.xy(town).x, state.xy(town).y], target, list if list is Array else [], sites, vivaria(state, town, target))


## growthBiotaNote (client-hud-v2-town-biota-fix.ts): what the next tier will be short of while the town still grows, or "".
static func growth_note(state: BuildCatalogState, town: int, population: float, required: float, label: String) -> String:
	var target := String(NEXT_TIER.get(state.tier_of(state.tile(town)), ""))
	if target == "" or label == "" or population >= required:
		return ""
	var short := forecast(state, town, target)
	if short.is_empty():
		return ""
	return "%s needs sedative biota: %d of %d" % [label, short["received"], short["needed"]] if short["kind"] == "town" else "Biota will be %d short at %s" % [short["short_by"], label]


## nextTierUnrulyWarning, for the tile panel; "" when nothing is short.
static func short_warning(short: Dictionary) -> String:
	if short.is_empty():
		return ""
	if short["kind"] == "shared":
		return "Biota short by %d: a town may go Unruly" % short["short_by"]
	return "Will be Unruly: needs sedative biota (%d of %d)" % [short["received"], short["needed"]]
