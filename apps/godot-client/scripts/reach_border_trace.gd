class_name ReachBorderTrace
extends RefCounted
## Where the reach border runs (web: client-reach-overlay-boundary-trace.ts,
## client-reach-overlay-all-owners.ts, client-reach-overlay.ts filterReachToLand).
## A reach set is a Dictionary of Vector2i tile -> true. Loops are ordered grid
## corners (corner (x,y) is tile (x,y)'s top-left), one per boundary component,
## reach on the right of travel. Pylons stand at every corner turn plus every
## SPACING corners along long straight runs; chords join consecutive pylons.

const SPACING := 12


## Every owner's reach from the tiles' server-resolved reachOwnerId, minus
## `exclude` (the viewer: their set comes from REACH_UPDATE) and barbarians.
static func sets_by_owner(tiles: Dictionary, width: int, exclude: String) -> Dictionary:
	var out := {}
	for index: int in tiles:
		var owner: Variant = tiles[index].get("reachOwnerId")
		if not (owner is String) or owner == "" or owner == exclude or String(owner).begins_with("barbarian-"):
			continue
		if not out.has(owner):
			out[owner] = {}
		out[owner][Vector2i(index % width, index / width)] = true
	return out


## The viewer's reach as the server last sent it ("x,y" keys).
static func from_keys(keys: Dictionary) -> Dictionary:
	var out := {}
	for key: String in keys:
		var comma := key.find(",")
		if comma > 0:
			out[Vector2i(int(key.substr(0, comma)), int(key.substr(comma + 1)))] = true
	return out


## Drops known water: a coastal anchor's radius runs out over the sea, and a
## border drawn out there reads as a bug. Judged from the server's tile
## terrain; a tile not yet received counts as land, as on the web.
static func land_only(reach: Dictionary, tiles: Dictionary, width: int) -> Dictionary:
	var out := {}
	for at: Vector2i in reach:
		var tile: Variant = tiles.get(at.y * width + at.x)
		if tile is Dictionary:
			var terrain := String(tile.get("terrain", ""))
			if terrain == "SEA" or terrain == "COASTAL_SEA":
				continue
		out[at] = true
	return out


## Directed unit edges round the reach, followed corner to corner into closed
## loops. At a saddle corner (two tiles touching only diagonally) the sharpest
## right turn wins, so the walk never hops across the diagonal touch.
## `size`: the world's, which wraps on both axes (the web's wrapX/wrapY): reach
## across a seam is one region, and its loops come back unwrapped, running on
## past the world's edge instead of jumping across it.
static func loops(reach: Dictionary, size := Vector2i.ZERO) -> Array:
	var outgoing := {}
	var total := 0
	var w := func(c: Vector2i) -> Vector2i: return c if size == Vector2i.ZERO else Vector2i(posmod(c.x, size.x), posmod(c.y, size.y))
	for at: Vector2i in reach:
		var x := at.x
		var y := at.y
		if not reach.has(w.call(Vector2i(x, y - 1))):
			_push(outgoing, w.call(Vector2i(x, y)), w.call(Vector2i(x + 1, y))); total += 1
		if not reach.has(w.call(Vector2i(x + 1, y))):
			_push(outgoing, w.call(Vector2i(x + 1, y)), w.call(Vector2i(x + 1, y + 1))); total += 1
		if not reach.has(w.call(Vector2i(x, y + 1))):
			_push(outgoing, w.call(Vector2i(x + 1, y + 1)), w.call(Vector2i(x, y + 1))); total += 1
		if not reach.has(w.call(Vector2i(x - 1, y))):
			_push(outgoing, w.call(Vector2i(x, y + 1)), w.call(Vector2i(x, y))); total += 1
	var out: Array = []
	var max_steps := total * 2 + 4
	var steps := 0
	for start: Vector2i in outgoing.keys():
		var list: Array = outgoing[start]
		while not list.is_empty() and steps <= max_steps:
			var first: Vector2i = list.pop_front()
			var loop: Array[Vector2i] = [start, first]
			var current := first
			steps += 1
			while steps <= max_steps:
				steps += 1
				if current == start:
					break
				var incoming := _fold(current - loop[loop.size() - 2], size)
				var next: Variant = _next_from(outgoing, current, incoming, size)
				if next == null:
					break
				current = next
				loop.append(current)
			if loop.size() > 1 and loop[loop.size() - 1] == loop[0]:
				loop.pop_back()
			if not loop.is_empty():
				out.append(_unwrap(loop, size))
	return out


## A step between neighbouring corners, the short way round a wrapped world.
static func _fold(d: Vector2i, size: Vector2i) -> Vector2i:
	if size == Vector2i.ZERO:
		return d
	return Vector2i(d.x - roundi(float(d.x) / size.x) * size.x, d.y - roundi(float(d.y) / size.y) * size.y)


## Each corner placed one step from the one before, so a loop across a seam
## stays in one piece.
static func _unwrap(loop: Array[Vector2i], size: Vector2i) -> Array[Vector2i]:
	if size == Vector2i.ZERO:
		return loop
	var out: Array[Vector2i] = [loop[0]]
	for i in range(1, loop.size()):
		out.append(out[i - 1] + _fold(loop[i] - loop[i - 1], size))
	return out


static func _push(outgoing: Dictionary, from: Vector2i, to: Vector2i) -> void:
	if outgoing.has(from):
		outgoing[from].append(to)
	else:
		outgoing[from] = [to]


static func _next_from(outgoing: Dictionary, corner: Vector2i, incoming: Vector2i, size := Vector2i.ZERO) -> Variant:
	var list: Array = outgoing.get(corner, [])
	if list.is_empty():
		return null
	if list.size() == 1:
		return list.pop_front()
	var best := 0
	var best_score := 99
	for i in list.size():
		var d: Vector2i = _fold(list[i] - corner, size)
		var cross := incoming.x * d.y - incoming.y * d.x
		var dot := incoming.x * d.x + incoming.y * d.y
		var score := 0 if cross > 0 else (1 if dot > 0 else (2 if cross < 0 else 3))
		if score < best_score:
			best_score = score
			best = i
	var picked: Vector2i = list[best]
	list.remove_at(best)
	return picked


static func _is_corner(loop: Array, i: int) -> bool:
	var n := loop.size()
	if n < 3:
		return false
	var prev: Vector2i = loop[(i - 1 + n) % n]
	var cur: Vector2i = loop[i]
	var next: Vector2i = loop[(i + 1) % n]
	return cur - prev != next - cur


## {pylons: Array[Vector2i], chords: Array of [from, to]} over every loop.
## A chord longer than three spacings is a bogus hop and is left out.
static func sample(all_loops: Array) -> Dictionary:
	var pylons: Array[Vector2i] = []
	var chords: Array = []
	for loop: Array in all_loops:
		var n := loop.size()
		if n == 0:
			continue
		var corners: Array[int] = []
		for i in n:
			if _is_corner(loop, i):
				corners.append(i)
		var chosen := {}
		if corners.is_empty():
			for i in range(0, n, SPACING):
				chosen[i] = true
		else:
			for c in corners:
				chosen[c] = true
			for k in corners.size():
				var a := corners[k]
				var b := corners[(k + 1) % corners.size()]
				var run := b - a if b > a else n - a + b
				if run <= SPACING:
					continue
				for e in range(1, run / SPACING + 1):
					var idx := (a + e * SPACING) % n
					if idx != b:
						chosen[idx] = true
		var indices: Array = chosen.keys()
		indices.sort()
		var samples: Array[Vector2i] = []
		for i: int in indices:
			samples.append(loop[i])
		pylons.append_array(samples)
		if samples.size() > 1:
			for i in samples.size():
				var from := samples[i]
				var to := samples[(i + 1) % samples.size()]
				if maxi(absi(to.x - from.x), absi(to.y - from.y)) > SPACING * 3:
					continue
				chords.append([from, to])
	return {"pylons": pylons, "chords": chords}
