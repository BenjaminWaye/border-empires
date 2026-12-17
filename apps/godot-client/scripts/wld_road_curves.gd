class_name WldRoadCurves
extends RefCounted
## The centreline every road tile is drawn along (client-map-3d-road-centerline.ts),
## in world XZ (Vector2): a tile with exactly two arms and no town is one cubic
## curve edge to edge; any other tile is a hub with an arm from near the
## centre out to each edge. Rail, pylons and trains all follow it.

const HUB_RADIUS := 0.085
const ARM_START := HUB_RADIUS * 0.72
const CURVE_SAMPLES := 12
const ARM_SAMPLES := 7


static func _step(dir: int) -> Vector2:
	return Vector2(WldRoadNet.STEPS[dir])


static func _unit(dir: int) -> Vector2:
	return _step(dir).normalized()


static func boundary(dir: int, centre: Vector2) -> Vector2:
	return centre + _step(dir) * 0.5


static func _bezier(t: float, p0: Vector2, p1: Vector2, p2: Vector2, p3: Vector2) -> Vector2:
	var m := 1.0 - t
	return p0 * (m * m * m) + p1 * (3.0 * m * m * t) + p2 * (3.0 * m * t * t) + p3 * (t * t * t)


static func _hash01(tx: int, ty: int, salt: int) -> float:
	var v := sin((tx + 0.5) * 127.1 + (ty + 0.5) * 311.7 + salt * 74.7) * 43758.5453
	return v - floorf(v)


## Hub arm, centre -> tile edge, with the small per-tile bend of the web.
static func arm_points(tx: int, ty: int, centre: Vector2, dir: int) -> PackedVector2Array:
	var outward := _unit(dir)
	var perp := Vector2(-outward.y, outward.x)
	var end := boundary(dir, centre)
	var start := centre + outward * ARM_START
	var length := start.distance_to(end)
	var bend := (_hash01(tx, ty, dir + 1) - 0.5) * 0.11
	var c1 := start + outward * length * 0.35 + perp * bend
	var c2 := end - outward * length * 0.36
	var points := PackedVector2Array()
	for i in ARM_SAMPLES:
		points.append(_bezier(float(i) / (ARM_SAMPLES - 1), start, c1, c2, end))
	return points


## Through curve from the `from` edge to the `to` edge.
static func through_points(centre: Vector2, from: int, to: int) -> PackedVector2Array:
	var p1 := boundary(from, centre)
	var p2 := boundary(to, centre)
	var tangent := 0.45 * p1.distance_to(p2)
	var c1 := p1 - _unit(from) * tangent
	var c2 := p2 - _unit(to) * tangent
	var points := PackedVector2Array()
	for i in CURVE_SAMPLES:
		points.append(_bezier(float(i) / (CURVE_SAMPLES - 1), p1, c1, c2, p2))
	return points
