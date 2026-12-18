class_name ReachIncursionFront
extends RefCounted
## The "spikes" front line round one incursion tile, after
## client-incursion-breach-front.ts / client-incursion-breach-layout.ts (the
## web's default breach look): a thin calligraphic line in the pusher's
## colour with a hair-thin rim, meandering with a world-space noise field,
## square caps on turning corners, tapered where it meets the old border, and
## tall triangular teeth on the sides that face the viewer's land.
## Pure: tile-local convex polygons (tile spans -0.5..0.5, +x east, +y south).

const LINE_WIDTH := 0.048
const LINE_SWELL := 0.5
const LINE_SWELL_FREQUENCY := 2.3
const BORDER_TAPER := 0.3
const TEETH_PER_SIDE := 4
const TOOTH_HEIGHT := 0.27
const TOOTH_HALF_BASE := 0.055
const OUTLINE_WIDTH := 0.011
const WARP_AMPLITUDE := 0.075
const WARP_FREQUENCY := 0.85
const STRAIGHT_STEPS := 8
## Side: outward (dx, dy), start corner a, unit tangent t (clockwise).
const SIDES := [
	{"dx": 0, "dy": -1, "a": Vector2(-0.5, -0.5), "t": Vector2(1, 0)},
	{"dx": 1, "dy": 0, "a": Vector2(0.5, -0.5), "t": Vector2(0, 1)},
	{"dx": 0, "dy": 1, "a": Vector2(0.5, 0.5), "t": Vector2(-1, 0)},
	{"dx": -1, "dy": 0, "a": Vector2(-0.5, 0.5), "t": Vector2(0, -1)},
]

var world_size := Vector2i(512, 512)
var world_x := 0.0
var world_y := 0.0
## Callable(dx, dy) -> "pocket" | "rival" | "mine" | "other"
var kind_at: Callable


## Pieces for the tile at world (wx, wy): [{points, outline}, ...].
static func pieces(size: Vector2i, wx: int, wy: int, kind: Callable) -> Array:
	var front := ReachIncursionFront.new()
	front.world_size = size
	front.world_x = wx
	front.world_y = wy
	front.kind_at = kind
	var out: Array = []
	for side: Dictionary in SIDES:
		var across: String = kind.call(side["dx"], side["dy"])
		if across == "pocket" or across == "rival":
			continue
		out.append_array(front._side(side, across == "mine"))
	return out


static func _fract(v: float) -> float:
	return v - floorf(v)


static func _lattice(ix: int, iy: int, seed_value: float) -> float:
	return _fract(sin(ix * 127.1 + iy * 311.7 + seed_value * 74.7) * 43758.5453)


static func _smooth(t: float) -> float:
	return t * t * (3.0 - 2.0 * t)


func _noise(wx: float, wy: float, frequency: float, seed_value: float) -> float:
	var period_x := maxi(1, roundi(world_size.x * frequency))
	var period_y := maxi(1, roundi(world_size.y * frequency))
	var x := wx * period_x / world_size.x
	var y := wy * period_y / world_size.y
	var ix := int(floorf(x))
	var iy := int(floorf(y))
	var u := _smooth(x - ix)
	var v := _smooth(y - iy)
	var top := _lattice(posmod(ix, period_x), posmod(iy, period_y), seed_value) * (1 - u) + _lattice(posmod(ix + 1, period_x), posmod(iy, period_y), seed_value) * u
	var bottom := _lattice(posmod(ix, period_x), posmod(iy + 1, period_y), seed_value) * (1 - u) + _lattice(posmod(ix + 1, period_x), posmod(iy + 1, period_y), seed_value) * u
	return (top * (1 - v) + bottom * v) * 2.0 - 1.0


func _warp(p: Vector2) -> Vector2:
	return Vector2(p.x + _noise(world_x + p.x, world_y + p.y, WARP_FREQUENCY, 1) * WARP_AMPLITUDE, p.y + _noise(world_x + p.x, world_y + p.y, WARP_FREQUENCY, 2) * WARP_AMPLITUDE)


func _swell(p: Vector2) -> float:
	return LINE_WIDTH / 2.0 * (1.0 + LINE_SWELL * _noise(world_x + p.x, world_y + p.y, LINE_SWELL_FREQUENCY, 3))


static func _unit(p: Vector2) -> Vector2:
	var length := p.length()
	return p / (length if length > 0.0 else 1.0)


## "straight" | "outer" | "inner" | "border" (cornerTurn).
func _turn(side: Dictionary, along: int) -> String:
	var t: Vector2 = side["t"]
	var next: String = kind_at.call(int(t.x) * along, int(t.y) * along)
	if next == "rival":
		return "border"
	if next != "pocket":
		return "outer"
	var diagonal: String = kind_at.call(int(side["dx"]) + int(t.x) * along, int(side["dy"]) + int(t.y) * along)
	if diagonal == "rival":
		return "border"
	return "inner" if diagonal == "pocket" else "straight"


func _warped_tangent(base: Vector2, tangent: Vector2) -> Vector2:
	return _unit(_warp(base + tangent * 0.01) - _warp(base - tangent * 0.01))


func _strip(pts: Array[Vector2], half_widths: Array[float]) -> Array:
	var seg_normals: Array[Vector2] = []
	for i in pts.size() - 1:
		var d := pts[i + 1] - pts[i]
		seg_normals.append(_unit(Vector2(-d.y, d.x)))
	var out: Array = []
	for i in seg_normals.size():
		var m0 := _unit(seg_normals[maxi(0, i - 1)] + seg_normals[mini(seg_normals.size() - 1, i)])
		var m1 := _unit(seg_normals[maxi(0, i)] + seg_normals[mini(seg_normals.size() - 1, i + 1)])
		var h0 := half_widths[i]
		var h1 := half_widths[i + 1]
		out.append({
			"points": PackedVector2Array([pts[i] + m0 * h0, pts[i + 1] + m1 * h1, pts[i + 1] - m1 * h1, pts[i] - m0 * h0]),
			"outline": PackedVector2Array([pts[i] + m0 * (h0 + OUTLINE_WIDTH), pts[i + 1] + m1 * (h1 + OUTLINE_WIDTH), pts[i + 1] - m1 * (h1 + OUTLINE_WIDTH), pts[i] - m0 * (h0 + OUTLINE_WIDTH)]),
		})
	return out


func _tooth(base: Vector2, tangent: Vector2, outward: Vector2) -> Array:
	var centre := _warp(base)
	var t := _warped_tangent(base, tangent)
	var n := Vector2(-t.y, t.x)
	if n.dot(outward) < 0.0:
		n = -n
	var boundary: Array[Vector2] = [centre - t * TOOTH_HALF_BASE, centre + n * (LINE_WIDTH / 2.0 + TOOTH_HEIGHT), centre + t * TOOTH_HALF_BASE]
	var edge_out: Array[Vector2] = []
	for i in 2:
		var p := boundary[i]
		var q := boundary[i + 1]
		var e := _unit(Vector2(-(q.y - p.y), q.x - p.x))
		var mid := (p + q) / 2.0 - centre
		edge_out.append(e if e.dot(mid) >= 0.0 else -e)
	var rim: Array[Vector2] = []
	for i in 3:
		var a := edge_out[maxi(0, i - 1)]
		var b := edge_out[mini(1, i)]
		var m := _unit(a + b)
		rim.append(boundary[i] + m * (OUTLINE_WIDTH / maxf(0.35, m.dot(a))))
	var out: Array = []
	for i in 2:
		out.append({"points": PackedVector2Array([centre, boundary[i], boundary[i + 1]]), "outline": PackedVector2Array([centre, rim[i], rim[i + 1]])})
	return out


func _side(side: Dictionary, with_teeth: bool) -> Array:
	var a: Vector2 = side["a"]
	var t: Vector2 = side["t"]
	var outward := Vector2(side["dx"], side["dy"])
	var start_turn := _turn(side, -1)
	var end_turn := _turn(side, 1)
	var path: Array[Vector2] = []
	for i in STRAIGHT_STEPS + 1:
		path.append(a + t * (float(i) / STRAIGHT_STEPS))
	var along: Array[float] = []
	for i in path.size():
		along.append(0.0 if i == 0 else along[i - 1] + path[i].distance_to(path[i - 1]))
	var total: float = along[along.size() - 1]
	var half_widths: Array[float] = []
	for i in path.size():
		var w := _swell(path[i])
		if start_turn == "border":
			w *= _smooth(minf(1.0, along[i] / BORDER_TAPER))
		if end_turn == "border":
			w *= _smooth(minf(1.0, (total - along[i]) / BORDER_TAPER))
		half_widths.append(w)
	var warped: Array[Vector2] = []
	for p in path:
		warped.append(_warp(p))
	var out := _strip(warped, half_widths)
	if start_turn == "outer" or start_turn == "inner":
		var centre := _warp(a)
		var tt := _warped_tangent(a, t)
		var n := Vector2(-tt.y, tt.x)
		var h := _swell(a)
		var corners := func(size: float) -> PackedVector2Array:
			return PackedVector2Array([centre - tt * size - n * size, centre + tt * size - n * size, centre + tt * size + n * size, centre - tt * size + n * size])
		out.append({"points": corners.call(h), "outline": corners.call(h + OUTLINE_WIDTH)})
	if not with_teeth:
		return out
	for i in TEETH_PER_SIDE:
		if i == 0 and start_turn == "inner":
			continue
		out.append_array(_tooth(a + t * ((i + 0.5) / TEETH_PER_SIDE), t, outward))
	return out
