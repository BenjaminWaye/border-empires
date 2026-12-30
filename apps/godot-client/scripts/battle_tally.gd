class_name BattleTally
extends RefCounted
## townsAndTiles (client-battle-warnings.ts): "Lothlenvale", "Lothlenvale and 2 tiles", "2 towns".


static func text(towns: Array, total: int) -> String:
	var rest := total - towns.size()
	var named := String(towns[0]) if towns.size() == 1 else "%d towns" % towns.size()
	return named + (" and %d %s" % [rest, "tile" if rest == 1 else "tiles"] if rest > 0 else "")


static func town_name(tile: Dictionary) -> String:
	var town: Variant = tile.get("town")
	if not town is Dictionary:
		return ""
	return String(town.get("name", "")) if String(town.get("name", "")) != "" else "a town"
