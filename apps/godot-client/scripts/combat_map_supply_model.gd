class_name CombatMapSupplyModel
extends RefCounted
## Frontier supply lines: where the viewer's frontier beyond reach hangs on a
## single tile (client-frontier-supply/client-frontier-supply.ts and
## client-frontier-supply-routes.ts, mirroring the sim's encirclement rule).
## A FRONTIER tile stays owned only while a path through its owner's own
## FRONTIER (8 neighbours, plus live Aether bridges) reaches one of their
## SETTLED tiles, a FRONTIER dock, or their own muster flag on an ally's land.
## Only the fragile part is kept: beyond-reach land past a cut tile (an
## articulation point of the supply graph). Each stretch gets a line from the
## nearest supply tile, through the cut, out to its tips (fewest steps, ties
## prefer straight steps); the cut tile gets a ring. Pure and O(owned tiles).

const OFFSETS := [Vector2i(-1, -1), Vector2i(0, -1), Vector2i(1, -1), Vector2i(-1, 0), Vector2i(1, 0), Vector2i(-1, 1), Vector2i(0, 1), Vector2i(1, 1)]


## {links: [[from Vector2i, to Vector2i, tip bool]], cuts: [Vector2i]}.
## `tiles`: index -> tile; `reach`: "x,y" -> true; `links`: [[a, b]] tile indexes.
static func compute(tiles: Dictionary, me: String, reach: Dictionary, extra: Array, width: int, height: int) -> Dictionary:
	var empty := {"links": [], "cuts": []}
	if me == "":
		return empty
	var node_of := {}
	var nodes: Array[Vector2i] = [Vector2i(-1, -1)]
	var states: Array[String] = [""]
	var source: Array[bool] = [false]
	var any_beyond := false
	for index: int in tiles:
		var tile: Dictionary = tiles[index]
		var owner := String(tile.get("ownerId", ""))
		var muster: Variant = tile.get("muster")
		var allied_flag := owner != "" and owner != me and muster is Dictionary and String(muster.get("ownerId", "")) == me
		if owner != me and not allied_flag:
			continue
		var state := String(tile.get("ownershipState", ""))
		var is_source := allied_flag or state == "SETTLED" or (state == "FRONTIER" and String(tile.get("dockId", "")) != "")
		if not is_source and state != "FRONTIER":
			continue
		var at := Vector2i(index % width, index / width)
		node_of[index] = nodes.size()
		nodes.append(at)
		states.append(state)
		source.append(is_source)
		if not is_source and not reach.has("%d,%d" % [at.x, at.y]):
			any_beyond = true
	if not any_beyond:
		return empty
	var count := nodes.size()
	var adjacency: Array = []
	for i in count:
		adjacency.append([])
	for i in range(1, count):
		if source[i]:
			adjacency[0].append(i)
			adjacency[i].append(0)
		for step: Vector2i in OFFSETS:
			var near := posmod(nodes[i].y + step.y, height) * width + posmod(nodes[i].x + step.x, width)
			var j: int = node_of.get(near, -1)
			if j <= i or (source[i] and source[j]):
				continue
			adjacency[i].append(j)
			adjacency[j].append(i)
	for pair: Array in extra:
		var a: int = node_of.get(pair[0], -1)
		var b: int = node_of.get(pair[1], -1)
		if a > 0 and b > 0 and a != b:
			adjacency[a].append(b)
			adjacency[b].append(a)
	var beyond := func(i: int) -> bool: return i > 0 and not source[i] and not reach.has("%d,%d" % [nodes[i].x, nodes[i].y])
	# Multi-source BFS from the root: hops from supply.
	var level := PackedInt32Array()
	level.resize(count)
	level.fill(-1)
	var order := PackedInt32Array([0])
	level[0] = 0
	var head := 0
	while head < order.size():
		var current := order[head]
		head += 1
		for next: int in adjacency[current]:
			if level[next] == -1:
				level[next] = level[current] + 1
				order.append(next)
	var parent := PackedInt32Array()
	parent.resize(count)
	parent.fill(-1)
	for n in range(1, order.size()):
		var i := order[n]
		var best := -1
		for candidate: int in adjacency[i]:
			if level[candidate] != level[i] - 1:
				continue
			if best == -1 or (candidate > 0 and _straight(nodes[i], nodes[candidate], width, height) and not (best > 0 and _straight(nodes[i], nodes[best], width, height))):
				best = candidate
		parent[i] = best
	var cut_of := _cuts(adjacency, func(p: int, _c: int) -> bool: return states[p] == "FRONTIER")
	var fragile := func(i: int) -> bool: return beyond.call(i) and cut_of[i] > 0
	var is_tip := PackedByteArray()
	is_tip.resize(count)
	var grouped := PackedByteArray()
	grouped.resize(count)
	for n in range(1, order.size()):
		var seed := order[n]
		if grouped[seed] == 1 or not fragile.call(seed):
			continue
		var group: Array[int] = [seed]
		grouped[seed] = 1
		var leads_further := false
		var g := 0
		while g < group.size():
			var i := group[g]
			g += 1
			for j: int in adjacency[i]:
				if level[j] > level[i] and beyond.call(j):
					leads_further = true
				if level[j] == level[i] and grouped[j] == 0 and fragile.call(j):
					grouped[j] = 1
					group.append(j)
		if leads_further:
			continue
		var centre := Vector2.ZERO
		for i in group:
			centre += Vector2(WorldWrap.delta(Vector2(nodes[seed]), Vector2(nodes[i]), Vector2(width, height))) / group.size()
		var middle := seed
		var nearest := INF
		for i in group:
			var d := (WorldWrap.delta(Vector2(nodes[seed]), Vector2(nodes[i]), Vector2(width, height)) - centre).length_squared()
			if d < nearest:
				nearest = d
				middle = i
		is_tip[middle] = 1
	var on_route := PackedByteArray()
	on_route.resize(count)
	var cut_nodes := {}
	for i in range(1, count):
		if is_tip[i] != 1:
			continue
		cut_nodes[cut_of[i]] = true
		var node := i
		while node > 0 and not source[node] and on_route[node] == 0:
			on_route[node] = 1
			node = parent[node]
	var links: Array = []
	for i in range(1, count):
		if parent[i] > 0 and on_route[i] == 1:
			links.append([nodes[parent[i]], nodes[i], is_tip[i] == 1])
	var cuts: Array = []
	var cut_list: Array = cut_nodes.keys()
	cut_list.sort()
	for i: int in cut_list:
		cuts.append(nodes[i])
	return {"links": links, "cuts": cuts}


static func _straight(a: Vector2i, b: Vector2i, width: int, height: int) -> bool:
	var dx := absi(a.x - b.x)
	var dy := absi(a.y - b.y)
	return mini(dx, width - dx) + mini(dy, height - dy) == 1


## cutTilesFor: iterative Tarjan articulation points from the root; each node
## gets the cut nearest supply it hangs on, or -1.
static func _cuts(adjacency: Array, can_cut: Callable) -> PackedInt32Array:
	var count := adjacency.size()
	var disc := PackedInt32Array()
	disc.resize(count)
	disc.fill(-1)
	var low := PackedInt32Array()
	low.resize(count)
	var dfs_parent := PackedInt32Array()
	dfs_parent.resize(count)
	dfs_parent.fill(-1)
	var next_edge := PackedInt32Array()
	next_edge.resize(count)
	var preorder := PackedInt32Array([0])
	var stack := PackedInt32Array([0])
	disc[0] = 0
	var time := 1
	while not stack.is_empty():
		var u := stack[stack.size() - 1]
		var edges: Array = adjacency[u]
		if next_edge[u] < edges.size():
			var w: int = edges[next_edge[u]]
			next_edge[u] += 1
			if disc[w] == -1:
				disc[w] = time
				low[w] = time
				time += 1
				dfs_parent[w] = u
				preorder.append(w)
				stack.append(w)
			elif disc[w] < low[u]:
				low[u] = disc[w]
			continue
		stack.resize(stack.size() - 1)
		var p := dfs_parent[u]
		if p >= 0 and low[u] < low[p]:
			low[p] = low[u]
	var cut_of := PackedInt32Array()
	cut_of.resize(count)
	cut_of.fill(-1)
	for n in preorder:
		var p := dfs_parent[n]
		if p <= 0:
			continue
		if cut_of[p] > 0:
			cut_of[n] = cut_of[p]
		elif low[n] >= disc[p] and can_cut.call(p, n):
			cut_of[n] = p
	return cut_of


## buildSupplyRoutes: one polyline per unbranched stretch of the supply tree,
## points unwrapped from the first (a real tile coordinate), each with its
## distance from supply, smoothed by two Chaikin passes. [[Vector3(x, y, distance)]].
static func routes(model: Dictionary, width: int, height: int) -> Array:
	var from_links := {}
	var fed := {}
	for link: Array in model["links"]:
		var list: Array = from_links.get(link[0], [])
		list.append(link)
		from_links[link[0]] = list
		fed[link[1]] = true
	var pending: Array = []
	for from: Vector2i in from_links:
		if fed.has(from):
			continue
		for link: Array in from_links[from]:
			pending.append([link, Vector2(from), 0.0])
	var out: Array = []
	var size := Vector2(width, height)
	while not pending.is_empty():
		var item: Array = pending.pop_back()
		var link: Array = item[0]
		var first: Array = link
		var at: Vector2 = item[1]
		var distance: float = item[2]
		var start := at
		var raw: Array[Vector3] = [Vector3(at.x, at.y, distance)]
		while true:
			var d := WorldWrap.delta(Vector2(link[0]), Vector2(link[1]), size)
			at += d
			distance += d.length()
			raw.append(Vector3(at.x, at.y, distance))
			var onward: Array = from_links.get(link[1], [])
			if onward.is_empty():
				break
			if onward.size() > 1:
				for child: Array in onward:
					pending.append([child, at, distance])
				break
			link = onward[0]
		var anchor := Vector2(first[0]) - start
		for i in raw.size():
			raw[i] += Vector3(anchor.x, anchor.y, 0)
		out.append(_smooth(raw, 2))
	return out


static func _smooth(points: Array[Vector3], passes: int) -> Array[Vector3]:
	var current := points
	for _round in passes:
		if current.size() <= 2:
			break
		var next: Array[Vector3] = [current[0]]
		for i in current.size() - 1:
			next.append(current[i].lerp(current[i + 1], 0.25))
			next.append(current[i].lerp(current[i + 1], 0.75))
		next.append(current[current.size() - 1])
		current = next
	return current
