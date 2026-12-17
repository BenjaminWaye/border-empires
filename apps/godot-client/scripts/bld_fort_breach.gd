class_name BldFortBreach
extends RefCounted
## Breached-fort layout (client-map-3d-fort-breach/client-map-3d-fort-breach.ts),
## same seed, same random stream, same numbers: a fort captured with its tile
## stands wrecked while the capturing troops hold it. One wall is smashed
## through leaving two stubs, stone spills mostly inward, the corner tower by
## the gap is snapped to a stump with its top lying inside the walls.
## Blocks are [x, y, z, sx, sy, sz, yaw, tilt] in tile-local space.

const DIRECTIONS := ["N", "E", "S", "W"]

var _state := 1


func _random() -> float:
	_state = (_state * 16807) % 2147483647
	return float(_state - 1) / 2147483646.0


static func _axes(direction: String) -> Array:
	match direction:
		"N": return [1.0, 0.0, 0.0, -1.0]
		"S": return [-1.0, 0.0, 0.0, 1.0]
		"E": return [0.0, 1.0, 1.0, 0.0]
	return [0.0, -1.0, -1.0, 0.0]


static func _settled(x: float, z: float, sx: float, sy: float, sz: float, yaw: float, tilt: float) -> Array:
	return [x, (sy / 2.0) * absf(cos(tilt)) + (sz / 2.0) * absf(sin(tilt)) - sy * 0.12, z, sx, sy, sz, yaw, tilt]


## {direction, stubs: [[x, z, length, heightFraction]], snapped_corner, stump, fallen_top, blocks}.
## `dims`: wall_length, wall_height, wall_thickness, wall_offset, tower_side, tower_height, tower_offset.
static func layout(dims: Dictionary, seed: int, open_sides: Array) -> Dictionary:
	var rng := BldFortBreach.new()
	rng._state = (absi(seed * 9301 + 49297) % 2147483646) + 1
	var start := absi(seed) % 4
	var direction := ""
	for i in 4:
		var d: String = DIRECTIONS[(start + i) % 4]
		if not d in open_sides:
			direction = d
			break
	var axes := _axes(direction if direction != "" else DIRECTIONS[start])
	var ax: float = axes[0]
	var az: float = axes[1]
	var ox: float = axes[2]
	var oz: float = axes[3]
	var length: float = dims["wall_length"]
	var offset: float = dims["wall_offset"]
	var thick: float = dims["wall_thickness"]
	var half := length / 2.0
	var gap_from := -half + length * (0.34 + rng._random() * 0.06)
	var gap_to := gap_from + length * (0.34 + rng._random() * 0.08)
	var point := func(along: float, out: float) -> Vector2:
		return Vector2(ox * offset + ax * along + ox * out, oz * offset + az * along + oz * out)
	var stubs: Array = []
	if direction != "":
		for span: Array in [[-half, gap_from, 0.72, 0.12], [gap_to, half, 0.42, 0.14]]:
			var mid: Vector2 = point.call((span[0] + span[1]) / 2.0, 0.0)
			stubs.append([mid.x, mid.y, span[1] - span[0], span[2] + rng._random() * span[3]])
	var blocks: Array = []
	var gap_centre := (gap_from + gap_to) / 2.0
	var wall_yaw := atan2(-az, ax)
	if direction != "":
		for e in 2:
			var end := gap_from if e == 0 else gap_to
			var inward := -1.0 if e == 0 else 1.0
			var sy := thick * (0.45 + rng._random() * 0.2)
			var at: Vector2 = point.call(end - inward * 0.05, (rng._random() - 0.5) * 0.015)
			blocks.append([at.x, dims["wall_height"] * stubs[e][3] + sy * 0.4, at.y, thick * 1.1, sy, thick * 0.9, wall_yaw + (rng._random() - 0.5) * 0.3, (rng._random() - 0.5) * 0.25])
		for e in 2:
			var end := gap_from if e == 0 else gap_to
			var inward := 1.0 if e == 0 else -1.0
			var at: Vector2 = point.call(end + inward * 0.05, -(thick * 0.9))
			blocks.append(_settled(at.x, at.y, thick * 1.6, thick * 0.7, dims["wall_height"] * 0.45, wall_yaw + (rng._random() - 0.5) * 0.4, 0.55 + rng._random() * 0.3))
		for i in 18:
			var reach := pow(rng._random(), 1.5)
			var out := -(0.04 + reach * 0.32) if rng._random() < 0.75 else 0.03 + reach * 0.13
			var spread := (gap_to - gap_from) * (0.45 + absf(out) * 1.6)
			var at: Vector2 = point.call(gap_centre + (rng._random() - 0.5) * spread, out)
			var scale := 1.0 - reach * 0.5
			var sx := (0.06 + rng._random() * 0.07) * scale
			var sy := (0.035 + rng._random() * 0.035) * scale
			var sz := (0.05 + rng._random() * 0.05) * scale
			blocks.append(_settled(at.x, at.y, sx, sy, sz, rng._random() * PI, (rng._random() - 0.5) * 0.45))
	var tower_offset: float = dims["tower_offset"]
	var tower_side: float = dims["tower_side"]
	var tower_height: float = dims["tower_height"]
	var tower_x := (ax + ox) * tower_offset
	var tower_z := (az + oz) * tower_offset
	var stump := 0.36 + rng._random() * 0.12
	var top_length := tower_height * (1.0 - stump) * 0.85
	var in_x := -ox
	var in_z := -oz
	var fallen_top := [
		tower_x + in_x * (tower_side * 0.6 + top_length / 2.0) - ax * 0.04, tower_side * 0.48,
		tower_z + in_z * (tower_side * 0.6 + top_length / 2.0) - az * 0.04,
		1.0, top_length / tower_height, 1.0, atan2(in_x, in_z) + (rng._random() - 0.5) * 0.4, PI / 2.0,
	]
	for i in 6:
		var along := pow(rng._random(), 1.4) * 0.16
		var size := tower_side * (0.22 + rng._random() * 0.22) * (1.0 - along * 2.0)
		var bx := tower_x + in_x * along + (rng._random() - 0.5) * 0.08
		var bz := tower_z + in_z * along + (rng._random() - 0.5) * 0.08
		blocks.append(_settled(bx, bz, size, size * 0.6, size * 0.9, rng._random() * PI, (rng._random() - 0.5) * 0.4))
	var corner := (0 if tower_x < 0.0 else 1) + (0 if tower_z < 0.0 else 2)
	return {"direction": direction, "stubs": stubs, "snapped_corner": corner, "stump": stump, "fallen_top": fallen_top, "blocks": blocks}


## A block's transform: centre, then turn about y, then tilt about its own x (Euler YXZ).
static func block_transform(block: Array, origin: Vector3) -> Transform3D:
	var basis := (Basis(Vector3.UP, block[6]) * Basis(Vector3.RIGHT, block[7])).scaled_local(Vector3(block[3], block[4], block[5]))
	return Transform3D(basis, origin + Vector3(block[0], block[1], block[2]))
