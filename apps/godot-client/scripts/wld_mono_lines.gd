class_name WldMonoLines
extends RefCounted
## Monorail lines (client-map-3d-monorail-routes.ts): the stretch of track
## between two stops (a town station or a junction), traced over the whole
## road network. Every line runs from its lexicographically smaller end, so a
## train's place on it (a pure function of time and line) never jumps.
## A line: {id, pts: PackedVector3Array (unwrapped world x, y, z), cum: PackedFloat32Array,
## vis: PackedByteArray, from, to (visible arc span), length, owner (tile index)}.

const MAX_LINE_TILES := 160
const RAIL_HEIGHT := 0.3
const STATION_RADIUS := 0.42


static func _is_stop(mask: int) -> bool:
	return not WldRoadNet.is_through(mask)


## Keep the part of a centre -> edge arm outside the town's footprint.
static func trim_to_station(points: PackedVector2Array, centre: Vector2) -> PackedVector2Array:
	var out := PackedVector2Array()
	for i in points.size():
		var d := points[i].distance_to(centre)
		if d < STATION_RADIUS:
			continue
		if out.is_empty() and i > 0:
			var dp := points[i - 1].distance_to(centre)
			out.append(points[i - 1].lerp(points[i], (STATION_RADIUS - dp) / maxf(1e-6, d - dp)))
		out.append(points[i])
	return out


## Every line of the network. `drawn(index)` says whether a tile's guideway is on the map.
static func trace(world: WorldData, roads: Dictionary, drawn: Callable, ground: Callable) -> Array:
	var lines := {}
	for start: int in roads:
		var mask: int = roads[start]
		if not _is_stop(mask):
			continue
		for dir in WldRoadNet.arms(mask):
			_trace_from(world, roads, start % world.width, start / world.width, dir, lines, drawn, ground)
	return lines.values()


static func _trace_from(world: WorldData, roads: Dictionary, sx: int, sy: int, dir: int, lines: Dictionary, drawn: Callable, ground: Callable) -> void:
	var steps := _walk(world, roads, sx, sy, dir)
	if steps.is_empty():
		return
	var first: Array = steps[0]
	var last: Array = steps[steps.size() - 1]
	var key_a := "%d,%d:%d" % [posmod(first[0], world.width), posmod(first[1], world.height), first[3]]
	var key_b := "%d,%d:%d" % [posmod(last[0], world.width), posmod(last[1], world.height), last[2]]
	var id := key_a + "|" + key_b
	if key_a > key_b:
		id = key_b + "|" + key_a
		steps = _reverse(steps)
	if lines.has(id):
		return
	var line := _build(world, roads, steps, id, drawn, ground)
	if not line.is_empty():
		lines[id] = line


## Steps are [ux, uy, entry, exit] (-1 where absent); unwrapped coordinates.
static func _walk(world: WorldData, roads: Dictionary, sx: int, sy: int, dir: int) -> Array:
	var steps: Array = [[sx, sy, -1, dir]]
	var ux := sx
	var uy := sy
	var heading := dir
	for _i in MAX_LINE_TILES:
		ux += WldRoadNet.STEPS[heading].x
		uy += WldRoadNet.STEPS[heading].y
		var entry := WldRoadNet.opposite(heading)
		var mask := int(roads.get(WorldWrap.index(world, ux, uy), 0))
		if mask == 0 or mask & (1 << entry) == 0:
			return []
		if _is_stop(mask):
			steps.append([ux, uy, entry, -1])
			return steps
		var next := -1
		for d in WldRoadNet.arms(mask):
			if d != entry:
				next = d
				break
		if next < 0:
			return []
		steps.append([ux, uy, entry, next])
		heading = next
	return []


static func _reverse(steps: Array) -> Array:
	var out: Array = []
	for i in range(steps.size() - 1, -1, -1):
		out.append([steps[i][0], steps[i][1], steps[i][3], steps[i][2]])
	return out


static func _build(world: WorldData, roads: Dictionary, steps: Array, id: String, drawn: Callable, ground: Callable) -> Dictionary:
	var pts := PackedVector3Array()
	var vis := PackedByteArray()
	var last_xy := Vector2(INF, INF)
	for n in steps.size():
		var step: Array = steps[n]
		var ux: int = step[0]
		var uy: int = step[1]
		var centre := Vector2(ux + 0.5, uy + 0.5)
		var index := WorldWrap.index(world, ux, uy)
		var mask := int(roads.get(index, 0))
		var curve: PackedVector2Array
		if n == 0 or n == steps.size() - 1:
			var dir: int = step[3] if n == 0 else step[2]
			curve = WldRoadCurves.arm_points(posmod(ux, world.width), posmod(uy, world.height), centre, dir)
			if mask & WldRoadNet.TERMINAL:
				curve = trim_to_station(curve, centre)
			if n != 0:
				curve.reverse()
		else:
			curve = WldRoadCurves.through_points(centre, step[2], step[3])
		var seen := 1 if drawn.call(index) else 0
		for pt in curve:
			if last_xy.distance_to(pt) < 1e-4:
				continue
			last_xy = pt
			pts.append(Vector3(pt.x, (float(ground.call(pt.x, pt.y)) + RAIL_HEIGHT) if seen == 1 else 0.0, pt.y))
			vis.append(seen)
	if pts.size() < 2 or not vis.has(1):
		return {}
	var cum := PackedFloat32Array()
	cum.resize(pts.size())
	var from := INF
	var to := -INF
	for i in pts.size():
		if i > 0:
			cum[i] = cum[i - 1] + Vector2(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z).length()
		if vis[i] == 1:
			from = minf(from, cum[i])
			to = maxf(to, cum[i])
	var first: Array = steps[0]
	return {"id": id, "pts": pts, "cum": cum, "vis": vis, "from": from, "to": to, "length": cum[pts.size() - 1], "owner": WorldWrap.index(world, first[0], first[1])}
