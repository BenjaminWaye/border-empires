class_name MinimapBox
extends RefCounted
## The part of the world the minimap frames (client-minimap-view-box.ts): the
## explored tiles plus 8 tiles of padding (at least 50), matched to the
## canvas's aspect, measured round the wrapped world.

const PADDING := 8.0
const MIN_TILES := 50.0


## `explored` maps tile index → true; aspect is canvas width / height.
static func compute(explored: Dictionary, width: int, height: int, aspect: float) -> Rect2:
	var full := Rect2(0, 0, width, height)
	if explored.is_empty():
		return full
	var columns := PackedByteArray()
	columns.resize(width)
	var rows := PackedByteArray()
	rows.resize(height)
	for key: Variant in explored:
		var index := int(key)
		columns[index % width] = 1
		rows[index / width] = 1
	var x := _extent(columns)
	var y := _extent(rows)
	if x.is_empty() or y.is_empty():
		return full
	var fx := _fit(x[0], x[1])
	var fy := _fit(y[0], y[1])
	var box_aspect: float = fx[1] / fy[1]
	if box_aspect < aspect:
		var target: float = fy[1] * aspect
		fx[0] -= (target - fx[1]) / 2.0
		fx[1] = target
	elif box_aspect > aspect:
		var target: float = fx[1] / aspect
		fy[0] -= (target - fy[1]) / 2.0
		fy[1] = target
	var sx := _settle(fx[0], fx[1], width)
	var sy := _settle(fy[0], fy[1], height)
	return Rect2(sx[0], sy[0], sx[1], sy[1])


## wrappedAxisExtent: [start, span] skipping the largest empty gap, [] when empty.
static func _extent(occupied: PackedByteArray) -> Array:
	var size := occupied.size()
	var first := occupied.find(1)
	if first < 0:
		return []
	var best_gap := -1
	var best_start := first
	var prev := first
	for step in range(1, size + 1):
		var i := (first + step) % size
		if occupied[i] == 0:
			continue
		var gap := step - (prev - first) - 1
		if gap > best_gap:
			best_gap = gap
			best_start = i
		prev = first + step
	if best_gap <= 0:
		return [0, size]
	return [best_start, size - best_gap]


static func _fit(start: float, span: float) -> Array:
	var low := start - PADDING
	var size := span + PADDING * 2.0
	if size < MIN_TILES:
		low -= (MIN_TILES - size) / 2.0
		size = MIN_TILES
	return [low, size]


static func _settle(low: float, size: float, world: int) -> Array:
	if size >= world:
		var center := low + size / 2.0
		return [fposmod(roundf(center - world / 2.0), world), float(world)]
	return [fposmod(low, world), size]


## unwrapIntoBox per axis: the copy of `at` in [low, low + world).
static func into(at: Vector2, low: Vector2, world: Vector2) -> Vector2:
	return low + Vector2(fposmod(at.x - low.x, world.x), fposmod(at.y - low.y, world.y))
