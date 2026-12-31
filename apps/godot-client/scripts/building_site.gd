class_name BuildingSite
extends RefCounted
## Where a building stands decides how much it gives (packages/shared
## building-site.ts and client-building-site.ts): any building may go on any
## plot, but a Manufactory gives more on hills, desert or by ore, a Trade
## Nexus by the water, a Farm Plot on grass, and each gives more beside its
## own kind. The server pays by the same rule; this only shows it and picks
## the plot. The ground comes with the map (WorldData.site_ground).

const BITS := {"MANUFACTORY": 1, "TRADE_NEXUS": 2, "FARM_PLOT": 4, "HYDROGARDEN_PLOT": 4}
const NEIGHBOURS := {
	"MANUFACTORY": ["MANUFACTORY"], "TRADE_NEXUS": ["MANUFACTORY"],
	"FARM_PLOT": ["FARM_PLOT", "HYDROGARDEN_PLOT"], "HYDROGARDEN_PLOT": ["FARM_PLOT", "HYDROGARDEN_PLOT"],
}
const GROUND_BONUS := 0.5
const NEIGHBOUR_BONUS := 0.25
const MAX_NEIGHBOURS := 2
const NEXUS_SHORE := 3.0
const NEXUS_NEIGHBOUR := 1.0
const ORE := ["TITANIUM", "UMBRITE", "GEMS"]
## Manufactory: coin a day each, its share of the plain coin, and that share with a Clearing House.
const FLAT_COIN := 2.0
const SHARE := 0.1
const SHARE_CLEARING := 0.35
const PLAIN_COIN := 10.0  # TOWN_BASE_GOLD_PER_MIN × 1440
const TIER_COIN := {"CITY": 1.25, "GREAT_CITY": 1.75, "METROPOLIS": 2.1}

var st: BuildCatalogState
var town := -1
## Our buildings on this town's plots whose place matters: tile index -> type.
var sites := {}


func _init(state: BuildCatalogState, at: int, working_only := false) -> void:
	st = state
	town = at
	for entry: Array in st.ring(town, BuildCatalogState.ring_radius(st.tier_of(st.tile(town)))):
		var tile := st.tile(entry[0])
		var works: Variant = tile.get("economicStructure")
		if not (works is Dictionary) or not BITS.has(String(works.get("type", ""))) or String(works.get("ownerId", "")) != st.me() or String(tile.get("ownershipState", "")) != "SETTLED":
			continue
		var status := String(works.get("status", ""))
		if String(works.get("inactiveReason", "")) == "manual" or not (status == "active" or (status == "under_construction" and not working_only)):
			continue
		if st.assigned_town(entry[0]) == town:
			sites[entry[0]] = String(works["type"])


## Whether the map says what the ground suits (an older server's does not).
func known() -> bool:
	return not st.world.site_ground.is_empty()


func suits(type: String, index: int) -> bool:
	var bit := int(BITS.get(type, 0))
	if known() and int(st.world.site_ground[index]) & bit != 0:
		return true
	if type != "MANUFACTORY":
		return false
	if String(st.tile(index).get("resource", "")) in ORE:
		return true
	return st.ring(index, 1).any(func(entry: Array) -> bool: return String(st.tile(entry[0]).get("resource", "")) in ORE)


func _neighbours(index: int, type: String, all: Dictionary) -> int:
	var kinds: Array = NEIGHBOURS.get(type, [])
	var at := st.xy(index)
	var count := 0
	for dy in [-1, 0, 1]:
		for dx in [-1, 0, 1]:
			if (dx != 0 or dy != 0) and String(all.get(st.at(at.x + dx, at.y + dy), "")) in kinds:
				count += 1
	return mini(count, MAX_NEIGHBOURS)


## Plain copies this one is worth: 1 on poor ground alone, 2 at most.
func strength(index: int, type: String, all: Dictionary) -> float:
	return 1.0 + (GROUND_BONUS if suits(type, index) else 0.0) + NEIGHBOUR_BONUS * _neighbours(index, type, all)


## {copies: Manufactories in plain copies, nexus: coin a day a Trade Nexus earns by its place, food: extra FOOD parts}.
func totals(all: Dictionary) -> Dictionary:
	var out := {"copies": 0.0, "nexus": 0.0, "food": 0.0}
	for index: int in all:
		var type := String(all[index])
		if type == "MANUFACTORY":
			out["copies"] += strength(index, type, all)
		elif type == "TRADE_NEXUS":
			out["nexus"] += (NEXUS_SHORE if suits(type, index) else 0.0) + NEXUS_NEIGHBOUR * _neighbours(index, type, all)
		else:
			out["food"] += strength(index, type, all) - 1.0
	return out


## What `type` on `index` adds to the town, the lift it gives its neighbours included.
func gain(type: String, index: int) -> Dictionary:
	var before := totals(sites)
	var all := sites.duplicate()
	all[index] = type
	var after := totals(all)
	return {"copies": after["copies"] - before["copies"], "nexus": after["nexus"] - before["nexus"], "food": after["food"] - before["food"]}


## The plot where `type` gives most; the first when all are equal; -1 without one.
func best(type: String, plots: Array) -> int:
	var found := -1
	var top := -INF
	for index: int in plots:
		var worth := 0.0
		if BITS.has(type):
			var more := gain(type, index)
			worth = more["copies"] + more["nexus"] + more["food"]
		if worth > top + 0.000001:
			top = worth
			found = index
	return found


## Coin a day `type` on `index` adds to this town (townGoldPerMinuteForPlayer from the figure the server sent). A
## Trade Nexus's own place and the coin it starts; what linked towns gain is not counted here.
func coin(type: String, index: int) -> float:
	var place := st.tile(town)
	var data: Dictionary = place.get("town", {})
	if data.get("isFed") == false:
		return 0.0
	var more := gain(type, index)
	var plain := PLAIN_COIN * _terrain(data) * _ratio(data.get("supportInnerCurrent", data.get("supportCurrent", 0)), data.get("supportInnerMax", data.get("supportMax", 0)), 1.0)
	var share := SHARE
	if bool(data.get("clearingHouseActive", false)):
		share += (SHARE_CLEARING - SHARE) * st.effect_mult("clearingHouseUpliftMult")
	var starts := 0.0
	if float(data.get("goldPerMinute", 0.0)) <= 0.0001 and int(data.get("manufactoryCount", 0)) == 0 and "MANUFACTORY" not in sites.values():
		var outer := _ratio(float(data.get("supportCurrent", 0)) - float(data.get("supportInnerCurrent", 0)), float(data.get("supportMax", 0)) - float(data.get("supportInnerMax", 0)), 0.0)
		starts = plain * (1.0 + (float(TIER_COIN.get(String(data.get("populationTier", "")), 1.0)) - 1.0) * outer + float(data.get("connectedTownBonus", 0.0)))
	var focus: Array = HudScreenTownsData.MULT.get(HudScreenTownsData.shown_focus(data), HudScreenTownsData.MULT["BALANCED"])
	return float(focus[2]) * (starts + (plain * share + FLAT_COIN) * float(more["copies"]) + float(more["nexus"]))


func _ratio(held: Variant, most: Variant, without: float) -> float:
	return float(held) / float(most) if float(most) > 0.0 else without


func _terrain(data: Dictionary) -> float:
	var table: Dictionary = BuildCatalogState.data().get("town", {})
	var stored := String(data.get("terrainProfile", ""))
	var profile := "DESERT" if stored == "COASTAL_DESERT" else (stored if stored != "" else "GRASS")
	var mult := float(table.get("profiles", {}).get(profile, {}).get("goldMultiplier", 1.0))
	return mult * (float(table.get("coastal", {}).get("goldMultiplier", 1.0)) if bool(data.get("coastal", false)) or stored == "COASTAL_DESERT" else 1.0)


## What hovers over a plot: {food: bool, value, text}.
func figure(type: String, index: int) -> Dictionary:
	var food := type == "FARM_PLOT"
	var value: float = 1.0 + float(gain(type, index)["food"]) if food else coin(type, index)
	return {"food": food, "value": value, "text": "+%s" % part(value)}


## Up to two decimals: farm parts come in quarters.
static func fine(value: float) -> String:
	return ("%.2f" % value).rstrip("0").rstrip(".")


## One decimal, none when whole.
static func part(value: float) -> String:
	var tenth := roundf(value * 10.0) / 10.0
	return "%d" % int(tenth) if is_equal_approx(tenth, roundf(tenth)) else "%.1f" % tenth
