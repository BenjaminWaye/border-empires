class_name HudScreenTownFoodGarden
extends RefCounted
## primaryFoodFix's "garden" kind (client-hud-v2-food-shortage.ts): a
## Hydrogarden on grain you already garrison, once Hyperfeed Seedstock is
## commissioned. It costs less than a Farm Plot and gives more FOOD (fast
## playtest run 10, pt-oldphone). Hydrogardens queued or going up cover their
## share of the shortage. OrdersTrackerRows.food() reads it before Farm Plots.

const ACTION := "build_hydrogarden"
const BOOST := 2  # TILE_SLOT_BOOST_STRUCTURES.HYDROGARDEN
const WORKS := ["economicStructure", "fort", "observatory", "siegeBattery", "town", "dockId", "afc"]

var session: LiveSession
## The grain nearest home that can take one, or -1.
var site := -1
var coming := 0
var cost := 0
## The shortage Hydrogardens on their way leave to cover.
var left := 0


func _init(live: LiveSession, short: int) -> void:
	session = live
	var state := BuildCatalogState.new(session)
	cost = state.manpower_cost("HYDROGARDEN")
	var busy := {}
	for list: String in ["devQueue", "pendingSettlements"]:
		var entries: Variant = session.player.get(list)
		for entry: Variant in entries if entries is Array else []:
			if entry is Dictionary:
				busy[state.at(int(entry.get("x", -1)), int(entry.get("y", -1)))] = true
				coming += 1 if String(entry.get("structureType", "")) == "HYDROGARDEN" else 0
	for index: int in session.food_tiles:
		var tile: Dictionary = session.tiles[index]
		if String(tile.get("resource", "")) != "FARM" or String(tile.get("ownerId", "")) != session.self_id or String(tile.get("ownershipState", "")) != "SETTLED" or bool(tile.get("fogged", false)):
			continue
		var works: Variant = tile.get("economicStructure")
		if works is Dictionary and String(works.get("type", "")) == "HYDROGARDEN" and String(works.get("status", "")) == "under_construction":
			coming += 1
		elif not busy.has(index) and not WORKS.any(func(field: String) -> bool: return tile.get(field) != null) and (site < 0 or _distance(index) < _distance(site)):
			site = index
	left = maxi(0, short - coming * BOOST)
	if not session.has_tech(OrdersTrackerRows.HYPERFEED_TECH) or left - HudScreenTownFoodPlots.pending(state) <= 0:
		site = -1


## {label, kind, index, run}, or {} without a site or the manpower.
func fix() -> Dictionary:
	if site < 0 or float(session.player.get("manpower", 0)) < cost:
		return {}
	return {"label": "Build Hydrogarden · %d MP" % cost, "kind": "garden", "index": site, "run": order.bind(session, site)}


## The unfolded FOOD list's rows (foodShortageSteps); short of the manpower, nothing to tap.
func steps() -> Array:
	var out: Array = []
	if coming > 0:
		out.append({"title": "%d Hydrogarden%s on the way" % [coming, "" if coming == 1 else "s"], "sub": "+%d FOOD each" % BOOST, "index": -1})
	if site >= 0:
		var ready := float(session.player.get("manpower", 0)) >= cost
		out.append({"title": "Build a Hydrogarden", "sub": "%s%d MP · +%d FOOD on your grain" % ["" if ready else "Need ", cost, BOOST], "index": site if ready else -1})
	return out


static func order(live: LiveSession, index: int) -> bool:
	for row: Dictionary in BuildCatalog.rows_for_tile(live, index):
		if row["id"] == ACTION and not row["disabled"]:
			return BuildCatalog.send(live, row) != ""
	return false


func _distance(index: int) -> int:
	return HudScreenTownFoodPlots._distance(session, index, session.home)
