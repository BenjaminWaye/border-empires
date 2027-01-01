class_name HudScreenTownFarmPlotsBuilt
extends RefCounted
## The Town screen's "In this town" rows for Farm Plots and Hydrogarden Plots
## (client-hud-v2-town-farm-plots-built.ts). The other rows come from the
## server's townModifierTotals; a plot's FOOD is empire slot supply, so it is
## counted here from the town's own ring, for display only.

const LABELS := {"FARM_PLOT": "Farm Plot", "HYDROGARDEN_PLOT": "Hydrogarden Plot"}
const FOOD := {"FARM_PLOT": 1, "HYDROGARDEN_PLOT": 3}  # FARM_PLOT_FOOD_SLOT_SUPPLY
const HYDROWORKS_RADIUS := 20
const HYDROWORKS_BONUS := 2  # HYDROWORKS_HYDROGARDEN_FOOD_SLOT_BONUS


## One row per plot type: [["2 Farm Plots", "FOOD slots +2 · 1 building"], …].
static func rows(state: BuildCatalogState, town: int) -> Array:
	var counts := {}
	for type: String in LABELS:
		counts[type] = {"count": 0, "food": 0, "building": 0, "upgrading": 0, "off": 0}
	for entry: Array in state.ring(town, BuildCatalogState.ring_radius(state.tier_of(state.tile(town)))):
		var works: Variant = state.tile(entry[0]).get("economicStructure")
		if not (works is Dictionary) or not LABELS.has(String(works.get("type", ""))):
			continue
		if String(works.get("ownerId", "")) != state.me() or state.assigned_town(entry[0]) != town:
			continue
		_tally(state, entry[0], works, counts[String(works["type"])])
	# Better ground and neighbours: with the plain plots, or with the Hydrogarden Plots when there are none.
	var site := BuildingSite.new(state, town, true)
	counts["FARM_PLOT" if float(counts["FARM_PLOT"]["food"]) > 0.0 else "HYDROGARDEN_PLOT"]["food"] += site.totals(site.sites)["food"]
	var out: Array = []
	for type: String in LABELS:
		var row: Dictionary = counts[type]
		if int(row["count"]) == 0:
			continue
		var mods := PackedStringArray()
		if float(row["food"]) > 0.0:
			mods.append("FOOD slots +%s" % BuildingSite.fine(float(row["food"])))
		for note: String in ["building", "upgrading", "off"]:
			if int(row[note]) > 0:
				mods.append("%d %s" % [row[note], note])
		out.append(["%d %s%s" % [row["count"], LABELS[type], "" if int(row["count"]) == 1 else "s"], " · ".join(mods)])
	return out


static func _tally(state: BuildCatalogState, index: int, works: Dictionary, row: Dictionary) -> void:
	var type := String(works["type"])
	var status := String(works.get("status", ""))
	var settled := String(state.tile(index).get("ownershipState", "")) == "SETTLED"
	row["count"] += 1
	if String(works.get("inactiveReason", "")) == "manual":
		row["off"] += 1
	elif status == "active":
		if settled:
			row["food"] += int(FOOD[type])
			if type == "HYDROGARDEN_PLOT" and _near_hydroworks(state, index):
				row["food"] += HYDROWORKS_BONUS
	elif status == "under_construction" and type == "HYDROGARDEN_PLOT":
		# An upgrade keeps the Farm Plot's FOOD until it completes.
		row["upgrading"] += 1
		if settled:
			row["food"] += int(FOOD["FARM_PLOT"])
	elif status == "under_construction":
		row["building"] += 1
	else:
		row["off"] += 1


static func _near_hydroworks(state: BuildCatalogState, index: int) -> bool:
	for entry: Array in state.ring(index, HYDROWORKS_RADIUS):
		var tile := state.tile(entry[0])
		var works: Variant = tile.get("economicStructure")
		if works is Dictionary and String(works.get("type", "")) == "HYDROWORKS" and String(works.get("status", "")) == "active" and String(tile.get("ownerId", "")) == state.me() and String(tile.get("ownershipState", "")) == "SETTLED":
			return true
	return false
