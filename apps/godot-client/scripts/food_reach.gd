class_name FoodReach
extends RefCounted
## What a Hydroworks or Ministry Hall on a town plot would reach (client-food-reach.ts): a Hydroworks gives each of
## our Hydrogardens and Hydrogarden Plots in range 2 FOOD, a Ministry Hall drops each of our towns' FOOD need by its
## tier step, each once however many buildings reach it. Ones still going up count.

## HYDROWORKS_RADIUS and MINISTRY_HALL_RADIUS.
const RADIUS := {"HYDROWORKS": 20, "MINISTRY_HALL": 20}
const GARDENS := ["HYDROGARDEN", "HYDROGARDEN_PLOT"]
const GARDEN_FOOD := 2  # HYDROWORKS_HYDROGARDEN_FOOD_SLOT_BONUS
const TOWN_FOOD := {"CITY": 1, "GREAT_CITY": 2, "METROPOLIS": 3}  # TOWN_TIER_FOOD_SLOT_STEP

var type := ""
var _state: BuildCatalogState
## Tile index -> FOOD it would gain: ours, and out of reach of every standing one.
var _waiting := {}


static func handles(kind: String) -> bool:
	return RADIUS.has(kind)


func _init(state: BuildCatalogState, kind: String) -> void:
	_state = state
	type = kind
	var standing: Array = []
	var targets := {}
	for index: int in state.session.own_works:
		var built := _works(index)
		if built == type:
			standing.append(index)
		if type == "HYDROWORKS" and built in GARDENS:
			targets[index] = GARDEN_FOOD
	if type == "MINISTRY_HALL":
		for index: int in state.session.own_towns:
			var tile := state.tile(index)
			var saved := int(TOWN_FOOD.get(state.tier_of(tile), 0)) if String(tile.get("ownershipState", "")) == "SETTLED" else 0
			if saved > 0:
				targets[index] = saved
	for index: int in targets:
		if not standing.any(func(site: int) -> bool: return _within(site, index)):
			_waiting[index] = targets[index]


## The working or rising building of ours on `index`.
func _works(index: int) -> String:
	var tile := _state.tile(index)
	var built: Variant = tile.get("economicStructure")
	if not built is Dictionary or String(tile.get("ownershipState", "")) != "SETTLED" or not String(built.get("status", "")) in ["active", "under_construction"]:
		return ""
	return String(built.get("type", ""))


func _within(a: int, b: int) -> bool:
	var world := _state.world
	var apart := WorldWrap.delta(Vector2(_state.xy(a)), Vector2(_state.xy(b)), Vector2(world.width, world.height))
	return maxf(absf(apart.x), absf(apart.y)) <= float(RADIUS[type])


## The tiles one on `plot` would reach.
func reached(plot: int) -> Array:
	return _waiting.keys().filter(func(index: int) -> bool: return _within(plot, index))


func food(plot: int) -> int:
	var sum := 0
	for index: int in reached(plot):
		sum += int(_waiting[index])
	return sum


## The bar's line: "+6 food · 3 Hydrogardens in reach".
func line(plot: int) -> String:
	var many := reached(plot).size()
	if many == 0:
		return "No Hydrogarden in reach" if type == "HYDROWORKS" else "No City or bigger in reach"
	return "+%d food · %d %s%s in reach" % [food(plot), many, "Hydrogarden" if type == "HYDROWORKS" else "town", "" if many == 1 else "s"]
