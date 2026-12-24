class_name MarchStakes
extends RefCounted
## What a march could lose (client-march-tile-risk.ts): a fight beaten back
## costs the tile it launched from, so our own towns, AFC and buildings next to
## the fights are at stake, unless a working fort of ours holds the tile.


static func held_by_fort(tile: Dictionary, me: String, now_ms: float) -> bool:
	var fort: Variant = tile.get("fort")
	if not fort is Dictionary or String(fort.get("ownerId", "")) != me:
		return false
	var defends := String(fort.get("status", "")) == "active" or (String(fort.get("status", "")) == "under_construction" and fort.get("upgradingFrom") != null)
	return defends and float(fort.get("disabledUntil", 0)) <= now_ms


## "\nCould lose Ancillary Depot (603, 130) and 1 more", or "" when only bare
## land is at stake. `tile_at`: Callable(x, y) -> tile; `building_at`:
## Callable(tile) -> the building's name or "".
static func line(me: String, fights: Array, size: Vector2i, tile_at: Callable, building_at: Callable, now_ms: float) -> String:
	var first := ""
	var major := false
	var seen := {}
	for fight: Vector2i in fights:
		for dy in range(-1, 2):
			for dx in range(-1, 2):
				var at := Vector2i(posmod(fight.x + dx, size.x), posmod(fight.y + dy, size.y))
				if seen.has(at):
					continue
				var tile: Dictionary = tile_at.call(at.x, at.y)
				if String(tile.get("ownerId", "")) != me or held_by_fort(tile, me, now_ms):
					continue
				var town: Variant = tile.get("town")
				var label := ""
				if town is Dictionary:
					label = String(town.get("name", ""))
					if label == "":
						label = "your town"
				elif tile.get("afc") is Dictionary:
					label = "your AFC"
				else:
					label = String(building_at.call(tile))
				if label == "":
					continue
				seen[at] = true
				var big := town is Dictionary or tile.get("afc") is Dictionary
				if first == "" or (big and not major):
					first = "%s (%d, %d)" % [label, at.x, at.y]
					major = big
	if first == "":
		return ""
	return "\nCould lose %s%s" % [first, " and %d more" % (seen.size() - 1) if seen.size() > 1 else ""]
