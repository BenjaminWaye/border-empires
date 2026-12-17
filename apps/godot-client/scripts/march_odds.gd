class_name MarchOdds
extends RefCounted
## The March sheet's own win chance, shown before the server's march preview
## lands. A port of client-win-chance-paint-trigger.ts estimateTileWinChance,
## over packages/shared winChanceForTile / buildFrontierCombatPreview
## (frontier-combat.ts defenderBattle), fort-perimeter.ts, town-siege.ts and
## capture-hold.ts. The attacker side carries no modifiers (the web's estimate
## has none); the defender side carries the garrison, town, siege, fort,
## fort perimeter and hills terms. The river term is not in the web estimate.

const BASE_POWER := 10.0
const GARRISON_MULT := 1.3
const TOWN_MULT := 1.2
const BESIEGED_MULT := 0.75
const HILLS_MULT := 1.2  # HILLS_DEFENSE_MULT
const CAPTURE_HOLD_MULT := 1.0
const SHIELD_RADIUS := 3
## FORT_TIER_LADDER defenseMult, and FORT_PERIMETER_BY_VARIANT radius / bonusShare.
const FORT_MULT := {"PALISADE": 1.35, "FORT": 2.5, "TITANIUM_BASTION": 4.0, "THUNDER_BASTION": 6.5}
const PERIMETER_RADIUS := {"PALISADE": 1, "FORT": 2, "TITANIUM_BASTION": 2, "THUNDER_BASTION": 2}
const PERIMETER_SHARE := {"PALISADE": 1.0 / 3.0, "FORT": 1.0 / 3.0, "TITANIUM_BASTION": 0.25, "THUNDER_BASTION": 0.2}

var me := ""
var width := 0
var height := 0
## index -> the tile the server last sent (LiveSession.tile).
var tile_at: Callable
## index -> bool, isHillsTileAt.
var hills_at: Callable
## index -> muster dictionary, every flag the client knows of (collectKnownShieldFlags).
var flags: Dictionary = {}


func _init(self_id: String, world_width: int, world_height: int, tile_lookup: Callable, hills_lookup: Callable, known_flags := {}) -> void:
	me = self_id
	width = world_width
	height = world_height
	tile_at = tile_lookup
	hills_at = hills_lookup
	flags = known_flags


static func hold_active(tile: Dictionary, now_ms: float) -> bool:
	return String(tile.get("ownershipState", "")) == "FRONTIER" and float(tile.get("captureHoldUntil", 0)) > now_ms


## isCommitOddsEligibleTarget: garrisoned ground, or frontier inside its hold window.
static func eligible(tile: Dictionary, now_ms: float) -> bool:
	return String(tile.get("ownershipState", "")) == "SETTLED" or hold_active(tile, now_ms)


static func odds_scale(chance: float, scale: float) -> float:
	if chance <= 0.0 or scale <= 0.0:
		return 0.0
	if chance >= 1.0:
		return 1.0
	var odds := chance / (1.0 - chance) * scale
	return odds / (1.0 + odds)


static func fogged(tile: Dictionary) -> bool:
	return bool(tile.get("fogged", false)) or String(tile.get("visibilityState", "")) == "FOGGED"


## "active" fort variant, else "".
static func fort_variant(tile: Dictionary) -> String:
	var fort: Variant = tile.get("fort")
	return String(fort.get("variant", "")) if fort is Dictionary and String(fort.get("status", "")) == "active" else ""


func _wrap(index: int, dx: int, dy: int) -> int:
	return posmod(index / width + dy, height) * width + posmod(index % width + dx, width)


## fortPerimeterSourceVariant: the strongest of the owner's standing forts whose
## perimeter covers this tile. A fort seen only through fog, or held by its
## captors, projects nothing.
func perimeter_variant(index: int, now_ms: float) -> String:
	var owner := String(tile_at.call(index).get("ownerId", ""))
	var best := ""
	var best_mult := 1.0
	for dy in range(-2, 3):
		for dx in range(-2, 3):
			if dx == 0 and dy == 0:
				continue
			var tile: Dictionary = tile_at.call(_wrap(index, dx, dy))
			var fort: Variant = tile.get("fort")
			if tile.is_empty() or not (fort is Dictionary) or String(tile.get("ownerId", "")) != owner or String(fort.get("ownerId", "")) != owner:
				continue
			if float(fort.get("disabledUntil", 0)) > now_ms:
				continue
			var variant := ""
			if String(fort.get("status", "")) == "active":
				variant = String(fort.get("variant", ""))
			elif String(fort.get("status", "")) == "under_construction":
				variant = String(fort.get("upgradingFrom", ""))
			if not FORT_MULT.has(variant) or maxi(absi(dx), absi(dy)) > int(PERIMETER_RADIUS[variant]):
				continue
			var mult := perimeter_mult(variant)
			if mult <= best_mult or fogged(tile) or hold_active(tile, now_ms):
				continue
			best = variant
			best_mult = mult
	return best


static func perimeter_mult(variant: String) -> float:
	return 1.0 + (float(FORT_MULT[variant]) - 1.0) * float(PERIMETER_SHARE[variant])


## townBesiegedFromKnownTiles: no ring plot of the owner's, a rival (only us) on one.
func besieged(index: int) -> bool:
	var tile: Dictionary = tile_at.call(index)
	if String(tile.get("townType", "")) == "" or me == "" or String(tile.get("ownerId", "")) == "" or String(tile.get("ownershipState", "")) != "SETTLED":
		return false
	var owner := String(tile["ownerId"])
	var rival := false
	for dy in range(-1, 2):
		for dx in range(-1, 2):
			if dx == 0 and dy == 0:
				continue
			var ring: Dictionary = tile_at.call(_wrap(index, dx, dy))
			if ring.is_empty() or String(ring.get("terrain", "")) != "LAND":
				continue
			if String(ring.get("ownerId", "")) == owner:
				return false
			if String(ring.get("ownerId", "")) == me:
				rival = true
	return rival


## defenderBattle's multiplier for the tile; 0 for undefended frontier.
func defense_mult(index: int, now_ms: float) -> float:
	var tile: Dictionary = tile_at.call(index)
	var holding := hold_active(tile, now_ms)
	if String(tile.get("ownershipState", "")) == "FRONTIER" and not holding:
		return 0.0
	var mult := 1.0
	if holding:
		mult *= CAPTURE_HOLD_MULT
	else:
		var settled := String(tile.get("ownershipState", "")) == "SETTLED"
		if settled:
			mult *= GARRISON_MULT
		if String(tile.get("townType", "")) != "":
			mult *= TOWN_MULT
			if besieged(index):
				mult *= BESIEGED_MULT
		var own := fort_variant(tile)
		var own_mult := float(FORT_MULT[own]) if own != "" else 1.0
		var around := perimeter_variant(index, now_ms) if String(tile.get("ownerId", "")) != "" and settled else ""
		var around_mult := perimeter_mult(around) if around != "" else 1.0
		if own != "" and own_mult >= around_mult:
			mult *= own_mult
		elif around != "" and around_mult > 1.0:
			mult *= around_mult
	if bool(hills_at.call(index)):
		mult *= HILLS_MULT
	return mult


## buildFrontierCombatPreview winChance with no attacker modifiers.
func base_chance(index: int, now_ms: float) -> float:
	var def_eff := BASE_POWER * defense_mult(index, now_ms)
	if def_eff <= 0.0:
		return 1.0
	var atk := BASE_POWER * BASE_POWER
	return atk / (atk + def_eff * def_eff)


## findKnownShieldAmount: the largest known flag of the tile's owner that covers it.
func shield_amount(index: int) -> float:
	var owner := String(tile_at.call(index).get("ownerId", ""))
	if owner == "":
		return 0.0
	var best := 0.0
	for at: int in flags:
		var muster: Dictionary = flags[at]
		var amount := float(muster.get("amount", 0))
		if String(muster.get("ownerId", "")) != owner or amount <= 0.0:
			continue
		var dx := absi(at % width - index % width)
		var dy := absi(at / width - index / width)
		var near := maxi(mini(dx, width - dx), mini(dy, height - dy)) <= SHIELD_RADIUS
		if (at == index or (String(muster.get("mode", "")) == "HOLD" and near)) and amount > best:
			best = amount
	return best


## estimateTileWinChance. `floor_mp` is the target's muster floor; commitment
## scales the odds only where the sim applies it. `server_base` (>= 0) replaces
## the estimate as the base, as the cached march preview does on the web.
func chance(index: int, commit: float, floor_mp: float, now_ms: float, server_base := -1.0) -> float:
	var tile: Dictionary = tile_at.call(index)
	var base := server_base if server_base >= 0.0 else base_chance(index, now_ms)
	var committed := commit if eligible(tile, now_ms) else floor_mp
	var attack_mult := committed / floor_mp if floor_mp > 0.0 else 1.0
	var shield_mult := 1.0 + shield_amount(index) / floor_mp if floor_mp > 0.0 else 1.0
	return clampf(odds_scale(base, maxf(0.0, attack_mult) / shield_mult), 0.0, 1.0)
