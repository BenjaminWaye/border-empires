class_name MapLabelsNames
extends RefCounted
## Where the names inked on the ground go (client-map-name-labels/): realm
## names along the core of each run of a player's held land
## (client-territory-name-layout.ts), island names along the core of the
## island's garrisons (client-region-name-layout.ts, client-map-name-placements.ts),
## each fitted inside the tiles it belongs on (client-name-path-fit.ts).
## Pure: tiles in, paths out. A path is {text, points: Array[Vector2],
## height (tiles), span (tiles)}; points are tile coordinates (tile x,y at
## its centre).

const STEP_TILES := 0.5
const CLEARANCE_STEP_TILES := 0.25
const MAX_CLEARANCE_TILES := 6.0
const MIN_FIT_LABEL_TILES := 2.0
const EDGE_MARGIN_TILES := 0.15
const ISLAND_MAX_HALF_SPAN := 18.0
const SEED_SAMPLES := 40
const RING := [Vector2i(-1, -1), Vector2i(0, -1), Vector2i(1, -1), Vector2i(-1, 0), Vector2i(1, 0), Vector2i(-1, 1), Vector2i(0, 1), Vector2i(1, 1)]


static func is_territory_land(tile: Dictionary) -> bool:
	var held := String(tile.get("ownershipState", ""))
	return String(tile.get("terrain", "")) == "LAND" and (held == "SETTLED" or held == "FRONTIER")


## labelForCore: the core's weighted long axis, bent through each one-tile
## slice's weighted middle. core: Array of Vector3i (x, y, depth).
static func label_for_core(core: Array, max_depth: int) -> Dictionary:
	var total := 0.0
	var mean := Vector2.ZERO
	for p: Vector3i in core:
		total += p.z
		mean += Vector2(p.x, p.y) * p.z
	mean /= total
	var sxx := 0.0
	var syy := 0.0
	var sxy := 0.0
	for p: Vector3i in core:
		var d := Vector2(p.x, p.y) - mean
		sxx += d.x * d.x
		syy += d.y * d.y
		sxy += d.x * d.y
	var angle := 0.5 * atan2(2.0 * sxy, sxx - syy)
	if angle <= -PI / 2.0:
		angle += PI
	if angle > PI / 2.0:
		angle -= PI
	var u := Vector2(cos(angle), sin(angle))
	var slices := {}
	for p: Vector3i in core:
		var d := Vector2(p.x, p.y) - mean
		var slice := int(round(d.dot(u)))
		var entry: Array = slices.get(slice, [0.0, 0.0])
		entry[0] += (-d.x * u.y + d.y * u.x) * p.z
		entry[1] += p.z
		slices[slice] = entry
	var keys := slices.keys()
	keys.sort()
	var across: Array = []
	for key: int in keys:
		across.append(slices[key][0] / slices[key][1])
	var smooth: Array = []
	for i in across.size():
		var sum := 0.0
		var count := 0
		for o in range(-2, 3):
			if i + o >= 0 and i + o < across.size():
				sum += across[i + o]
				count += 1
		smooth.append(sum / count)
	var points: Array = []
	for i in keys.size():
		points.append(mean + u * float(keys[i]) + Vector2(-u.y, u.x) * float(smooth[i]))
	if points.size() == 1:
		var only: Vector2 = points[0]
		points = [only - u * 0.5, only + u * 0.5]
	var length := float(int(keys[keys.size() - 1]) - int(keys[0]))
	return {"points": points, "height": minf(8.0, 1.4 + (max_depth - 2) * 0.9), "span": (length if length != 0.0 else 1.0) + 2.0}


## computeTerritoryNameLabels: one label per connected run (8-way) of one
## owner's land that holds a fully owned 3x3 square. owners: index -> owner.
## Returns [{owner, points, height, span, core, count}], smallest first.
static func territories(owners: Dictionary, width: int, height: int) -> Array:
	var visited := {}
	var labels: Array = []
	for start: int in owners:
		if visited.has(start):
			continue
		var owner: String = owners[start]
		var members: Array = [Vector2i(start % width, start / width)]
		visited[start] = true
		var head := 0
		while head < members.size():
			var at: Vector2i = members[head]
			head += 1
			for step: Vector2i in RING:
				var n := at + step
				if n.x < 0 or n.y < 0 or n.x >= width or n.y >= height:
					continue
				var cell := n.y * width + n.x
				if visited.has(cell) or owners.get(cell, "") != owner:
					continue
				visited[cell] = true
				members.append(n)
		if members.size() < 9:
			continue
		var depth := _depths(members, func(p: Vector2i) -> bool: return p.x >= 0 and p.y >= 0 and p.x < width and p.y < height and owners.get(p.y * width + p.x, "") == owner)
		var core: Array = []
		var deepest := 0
		for p: Vector2i in members:
			var d: int = depth[p]
			if d >= 2:
				core.append(Vector3i(p.x, p.y, d))
				deepest = maxi(deepest, d)
		if core.is_empty():
			continue
		var label := label_for_core(core, deepest)
		label["owner"] = owner
		label["core"] = core
		label["count"] = members.size()
		labels.append(label)
	labels.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return int(a["count"]) < int(b["count"]))
	return labels


## Chebyshev distance to the edge of a member set: 1 on the rim, +1 inward.
static func _depths(members: Array, held: Callable) -> Dictionary:
	var depth := {}
	var frontier: Array = []
	for p: Vector2i in members:
		depth[p] = 0
	for p: Vector2i in members:
		for step: Vector2i in RING:
			if not held.call(p + step):
				depth[p] = 1
				frontier.append(p)
				break
	var head := 0
	while head < frontier.size():
		var at: Vector2i = frontier[head]
		head += 1
		for step: Vector2i in RING:
			var n := at + step
			if depth.get(n, -1) == 0:
				depth[n] = int(depth[at]) + 1
				frontier.append(n)
	return depth


## layoutNameInRegion: floods out from the seeds through `inside` tiles and
## lays the name along the region's core.
static func region(seeds: Array, inside: Callable, max_tiles := 20000) -> Dictionary:
	var members := {}
	var queue: Array = []
	for seed: Vector2 in seeds:
		var p := Vector2i(int(round(seed.x)), int(round(seed.y)))
		if members.has(p) or not inside.call(p.x, p.y):
			continue
		members[p] = true
		queue.append(p)
	var head := 0
	while head < queue.size() and members.size() < max_tiles:
		var at: Vector2i = queue[head]
		head += 1
		for step: Vector2i in RING:
			var n := at + step
			if members.has(n) or not inside.call(n.x, n.y):
				continue
			members[n] = true
			queue.append(n)
	if members.is_empty():
		return {}
	var list := members.keys()
	var depth := _depths(list, func(p: Vector2i) -> bool: return members.has(p))
	var core: Array = []
	var deepest := 0
	for p: Vector2i in list:
		if int(depth[p]) >= 2:
			core.append(Vector3i(p.x, p.y, depth[p]))
	if core.is_empty():
		for p: Vector2i in list:
			core.append(Vector3i(p.x, p.y, depth[p]))
	for p: Vector3i in core:
		deepest = maxi(deepest, p.z)
	return label_for_core(core, maxi(2, deepest))


## islandLabelPath: the island's own label line from ISLAND_NAMES.
static func island_line(label: Dictionary) -> Dictionary:
	var half := minf(ISLAND_MAX_HALF_SPAN, maxf(0.5, float(label.get("span", 1.0)) * 0.42))
	var u := Vector2(cos(float(label.get("angle", 0.0))), sin(float(label.get("angle", 0.0))))
	var at := Vector2(float(label.get("x", 0.0)), float(label.get("y", 0.0)))
	return {"text": String(label.get("name", "")), "points": [at - u * half, at + u * half],
		"height": minf(5.0, maxf(1.0, float(label.get("thickness", 1.0)) * 0.3)), "span": 2.0 * half + 2.0}


## Seeds along the island's label line, for region().
static func island_seeds(line: Dictionary) -> Array:
	var a: Vector2 = line["points"][0]
	var b: Vector2 = line["points"][1]
	var seeds: Array = []
	for step in SEED_SAMPLES + 1:
		seeds.append(a.lerp(b, float(step) / SEED_SAMPLES))
	return seeds


static func _inside_at(inside: Callable, p: Vector2) -> bool:
	return inside.call(int(round(p.x)), int(round(p.y)))


## fitNamePathToTiles: the longest stretch of the path (extended over its
## span's rim) that stays inside, with the glyph height cut to the clearance.
static func fit(path: Dictionary, inside: Callable) -> Dictionary:
	var points: Array = path["points"].duplicate()
	var length := 0.0
	for i in range(1, points.size()):
		length += (points[i] as Vector2).distance_to(points[i - 1])
	var rim := maxf(0.0, (float(path["span"]) - length) / 2.0)
	if rim > 0.0 and points.size() >= 2:
		var first: Vector2 = points[0]
		var last: Vector2 = points[points.size() - 1]
		points.push_front(first + (first - (points[1] as Vector2)).normalized() * rim)
		points.append(last + (last - (points[points.size() - 2] as Vector2)).normalized() * rim)
	var samples: Array = []
	for i in range(1, points.size()):
		var a: Vector2 = points[i - 1]
		var b: Vector2 = points[i]
		var seg := a.distance_to(b)
		if seg == 0.0:
			continue
		var normal := Vector2(-(b.y - a.y), b.x - a.x) / seg
		var steps := maxi(1, ceili(seg / STEP_TILES))
		for step in range(0 if samples.is_empty() else 1, steps + 1):
			var p := a.lerp(b, float(step) / steps)
			samples.append([p, normal, _inside_at(inside, p)])
	var best_start := -1
	var best_end := -1
	var run_start := -1
	for i in samples.size():
		if not samples[i][2]:
			run_start = -1
			continue
		if run_start < 0:
			run_start = i
		if i - run_start > best_end - best_start:
			best_start = run_start
			best_end = i
	if best_start < 0:
		return {}
	var run := samples.slice(best_start, best_end + 1)
	var run_length := 0.0
	for i in range(1, run.size()):
		run_length += (run[i][0] as Vector2).distance_to(run[i - 1][0])
	if run_length < MIN_FIT_LABEL_TILES or run.size() < 2:
		return {}
	var clearance := MAX_CLEARANCE_TILES
	for sample: Array in run:
		clearance = minf(clearance, minf(_clearance(inside, sample, 1.0), _clearance(inside, sample, -1.0)))
	var height := minf(float(path["height"]), 2.0 * (clearance - EDGE_MARGIN_TILES))
	if height <= 0.0:
		return {}
	var out_points: Array = []
	for sample: Array in run:
		out_points.append(sample[0])
	return {"text": path["text"], "points": out_points, "height": height, "span": run_length}


static func _clearance(inside: Callable, sample: Array, sign: float) -> float:
	var distance := CLEARANCE_STEP_TILES
	while distance <= MAX_CLEARANCE_TILES:
		if not _inside_at(inside, (sample[0] as Vector2) + (sample[1] as Vector2) * sign * distance):
			return distance - CLEARANCE_STEP_TILES / 2.0
		distance += CLEARANCE_STEP_TILES
	return MAX_CLEARANCE_TILES


## fitNamePathThroughCore: a straight run through the core's deepest tile
## inside, across or down, whichever is longer.
static func fit_through_core(preferred: Dictionary, core: Array, inside: Callable, width: int, height: int) -> Dictionary:
	var anchor := Vector3i(0, 0, -1)
	for p: Vector3i in core:
		if p.z > anchor.z and inside.call(p.x, p.y):
			anchor = p
	if anchor.z < 0:
		return {}
	var best := {}
	for axis: Array in [[Vector2i(1, 0), width], [Vector2i(0, 1), height]]:
		var d: Vector2i = axis[0]
		var size: int = axis[1]
		var start := 0
		var end := 0
		while start > 1 - size and inside.call(anchor.x + (start - 1) * d.x, anchor.y + (start - 1) * d.y):
			start -= 1
		while end - start < size - 1 and inside.call(anchor.x + (end + 1) * d.x, anchor.y + (end + 1) * d.y):
			end += 1
		var path := preferred.duplicate()
		path["points"] = [Vector2(anchor.x + start * d.x, anchor.y + start * d.y), Vector2(anchor.x + end * d.x, anchor.y + end * d.y)]
		path["span"] = float(end - start)
		var fitted := fit(path, inside)
		if not fitted.is_empty() and (best.is_empty() or float(fitted["span"]) > float(best["span"])):
			best = fitted
	return best
