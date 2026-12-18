class_name HudIntegrityDropCause
extends RefCounted
## Why Empire Integrity fell between two server updates, and what fixes it
## (client-integrity-drop-cause.ts), plus the hole and thin-line scan it names
## (client-integrity-shape.ts scanIntegrityShape, compassFrom). A snapshot is
## {pct, owned, garrisoned, open}: the server's integrityPct, T, Ts and Es.
## A notice is {fromPct, toPct, kind, cause, fix, focus (Vector2i or null), at};
## kind is "garrison", "hole", "thin_line" or "open_sides".

const MIN_GARRISON_SHARE := 0.1
const UNGARRISONED_PENALTY := 0.3


## packages/shared integrityParts: shape score and the garrison penalty.
static func parts(owned: int, open: float, garrisoned: int) -> Dictionary:
	var share := clampf(float(garrisoned) / owned, 0.0, 1.0) if owned > 0 else 0.0
	var shortfall := maxf(0.0, MIN_GARRISON_SHARE - share) / MIN_GARRISON_SHARE
	return {
		"shape": HudPanelIntegrity.shape_score(maxi(1, owned), open),
		"penalty": UNGARRISONED_PENALTY * shortfall if owned > 0 else 0.0,
	}


static func plural(n: int, word: String) -> String:
	return "%d %s%s" % [n, word, "" if n == 1 else "s"]


## garrisonsNeededForFloor: garrisons still needed to reach the 10% floor.
static func garrisons_needed(owned: int, garrisoned: int) -> int:
	return maxi(0, int(ceil(owned * MIN_GARRISON_SHARE - 1e-9)) - garrisoned)


static func _garrison_cause(before: Dictionary, after: Dictionary) -> String:
	var new_land := int(after["owned"]) - int(before["owned"])
	var new_garrisons := int(after["garrisoned"]) - int(before["garrisoned"])
	if new_garrisons < 0:
		return "%s lost" % plural(-new_garrisons, "garrisoned tile")
	var ungarrisoned := new_land - new_garrisons
	if ungarrisoned > 0:
		return "%s not garrisoned" % plural(ungarrisoned, "new tile")
	var share := roundi(float(after["garrisoned"]) / int(after["owned"]) * 100.0) if int(after["owned"]) > 0 else 0
	return "Only %d%% garrisoned" % share


## The first spot not in `baseline`, else the first spot.
static func _new_spot(spots: Array, baseline: Variant) -> Variant:
	for spot: Dictionary in spots:
		if not (baseline is Dictionary and baseline.has(spot["key"])):
			return spot
	return spots[0] if not spots.is_empty() else null


## integrityDropNotice: `scan` is the tile map now, `baseline` the hole and
## thin-line keys at `before`, so a spot that appeared since is named first.
static func notice(before: Dictionary, after: Dictionary, scan: Dictionary, baseline: Variant, at: float) -> Dictionary:
	var out := {"fromPct": roundi(float(before["pct"])), "toPct": roundi(float(after["pct"])), "focus": null, "at": at}
	var was := parts(int(before["owned"]), float(before["open"]), int(before["garrisoned"]))
	var now := parts(int(after["owned"]), float(after["open"]), int(after["garrisoned"]))
	var penalty_rise: float = now["penalty"] - was["penalty"]
	var shape_drop: float = was["shape"] - now["shape"]
	if penalty_rise > 0.0 and penalty_rise >= shape_drop:
		var needed := maxi(1, garrisons_needed(int(after["owned"]), int(after["garrisoned"])))
		out.merge({"kind": "garrison", "cause": _garrison_cause(before, after), "fix": "Garrison %s" % plural(needed, "tile")})
		return out
	var lost := int(before["owned"]) - int(after["owned"])
	var prefix := "%s lost · " % plural(lost, "tile") if lost > 0 else ""
	var hole: Variant = _new_spot(scan["holes"], baseline)
	if hole != null:
		out.merge({"kind": "hole", "cause": "%sHole at (%d, %d)" % [prefix, hole["x"], hole["y"]], "fix": "Take the hole", "focus": Vector2i(hole["x"], hole["y"])}, true)
		return out
	var thin: Variant = _new_spot(scan["thin"], baseline)
	if thin != null:
		var where := compass_from(scan["centre"], thin["x"], thin["y"])
		var place := "in the middle" if where == "middle" else ("along the %s coast" % where if thin["coastal"] else "in the %s" % where)
		out.merge({"kind": "thin_line", "cause": "%sThin line %s" % [prefix, place], "fix": "Fill in behind it", "focus": Vector2i(thin["x"], thin["y"])}, true)
		return out
	var added := int(float(after["open"]) - float(before["open"]))
	var cause := "%s+%s" % [prefix, plural(added, "open side")] if added > 0 else ("%s lost" % plural(lost, "tile") if lost > 0 else "Shape got less compact")
	out.merge({"kind": "open_sides", "cause": cause, "fix": "Grow in fat chunks"})
	return out


## Holes and thin lines across all your land, each in (y, x) order, and the
## centre of your land (null when you hold none).
static func scan(shape: HudPanelIntegrityShape) -> Dictionary:
	var width := shape.world.width
	var tiles := shape.own_tiles()
	var thin: Array = []
	var sum := Vector2.ZERO
	for index: int in tiles:
		var x := index % width
		var y := index / width
		sum += Vector2(x, y)
		var open := shape.open_sides(index)
		if ("north" in open and "south" in open) or ("east" in open and "west" in open):
			thin.append(_spot(shape, x, y))
	thin.sort_custom(_by_position)
	var holes: Array = []
	for hole: Vector2i in shape.holes(tiles):
		holes.append(_spot(shape, hole.x, hole.y))
	return {"holes": holes, "thin": thin, "centre": sum / tiles.size() if not tiles.is_empty() else null}


## The hole and thin-line keys of a scan.
static func keys(found: Dictionary) -> Dictionary:
	var out := {}
	for spot: Dictionary in found["holes"] + found["thin"]:
		out[spot["key"]] = true
	return out


static func _spot(shape: HudPanelIntegrityShape, x: int, y: int) -> Dictionary:
	var coastal := false
	for side: Array in HudPanelIntegrityShape.SIDES:
		if shape.terrain_at(x + side[1], y + side[2]) in ["SEA", "COASTAL_SEA"]:
			coastal = true
	return {"x": x, "y": y, "key": "%d,%d" % [x, y], "coastal": coastal}


static func _by_position(a: Dictionary, b: Dictionary) -> bool:
	return a["y"] < b["y"] or (a["y"] == b["y"] and a["x"] < b["x"])


## "east", "north"… of `centre`, or "middle" when close to it; y grows south.
static func compass_from(centre: Variant, x: int, y: int) -> String:
	if not (centre is Vector2):
		return "middle"
	var dx: float = x - centre.x
	var dy: float = y - centre.y
	if absf(dx) < 3.0 and absf(dy) < 3.0:
		return "middle"
	if absf(dx) >= absf(dy):
		return "east" if dx > 0.0 else "west"
	return "south" if dy > 0.0 else "north"
