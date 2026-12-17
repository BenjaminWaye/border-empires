class_name WorldWrap
extends Node
## The world wraps east-west and north-south, as on the web (wrapX/wrapY in
## packages/shared/src/math/math.ts; the web camera, minimap and world map all
## wrap). The map is built once, over [0, width) x [0, height). Past a seam the
## camera sees the world again: every 3D instance near a seam is drawn a second
## time, one world over, by WorldWrapGhosts. The camera's focus always stays
## inside the world (StrategyCamera jumps a whole world as it crosses a seam,
## and counts the jumps in `lap` for the shaders), so everything that works in
## tile coordinates keeps working; code that puts a world point on the screen
## asks near() for the copy closest to the camera.

## Ground past the screen's edge that still counts as in view: tall rock,
## crowns and labels stand above the ground they belong to.
const VIEW_PAD := 8.0
## Within this many tiles of a seam the copies the camera will need once it
## jumps across are made beforehand, so the jump never shows a gap.
const JUMP_AHEAD := 24.0

static var current: WorldWrap

var host: Node
var world: WorldData
var rig: StrategyCamera
var _ghosts: WorldWrapGhosts
var _clock := 0.0


static func attach(main: Node) -> WorldWrap:
	var wrap := WorldWrap.new()
	wrap.name = "WorldWrap"
	wrap.host = main
	wrap.world = main.world
	wrap.rig = main.rig
	main.add_child(wrap)
	current = wrap
	wrap._ghosts = WorldWrapGhosts.new(main, [main.rig, wrap], main.rig.camera)
	return wrap


func _exit_tree() -> void:
	if _ghosts != null:
		_ghosts.close()
	if current == self:
		current = null


func _process(delta: float) -> void:
	if rig == null or rig.camera == null:
		return
	var started := Time.get_ticks_usec()
	if not host._args.has("no-wrap-ghosts"):
		_ghosts.update(views(), Vector2(world.width, world.height), delta)
	if host._args.has("wrap-stats"):
		_stats(delta, Time.get_ticks_usec() - started)
	if host._args.has("reveal") and host.game != null:
		_reveal(String(host._args["reveal"]))
	# --tap=x,y: test flag, a real tap at that screen point once the camera has
	# settled, to check picking across a seam.
	_clock += delta
	if host._args.has("tap") and _clock > 9.0:
		var at := String(host._args["tap"]).split_floats(",")
		host._args.erase("tap")
		print("tap at %s picks tile %s" % [Vector2(at[0], at[1]), rig.tile_at(Vector2(at[0], at[1]))])
		for pressed in [true, false]:
			var click := InputEventMouseButton.new()
			click.button_index = MOUSE_BUTTON_LEFT
			click.position = Vector2(at[0], at[1])
			click.global_position = click.position
			click.pressed = pressed
			Input.parse_input_event(click)
	# --pan=x,z: test flag, drifts the camera this many tiles a second (once
	# --cam has placed it), to cross a seam in a scripted shot.
	if host._args.has("pan") and not host._args.has("cam"):
		var by := String(host._args["pan"]).split_floats(",")
		rig.fly_to(rig.focus + Vector3(by[0], 0.0, by[1]) * delta * 4.0, rig.distance)


## --wrap-stats: test flag, prints the mean frame time, triangles drawn, the
## copies past the seams and what keeping them cost, every 120 frames.
var _stat := [0, 0.0, 0, 0]


func _stats(delta: float, cost_us: int) -> void:
	_stat[0] += 1
	_stat[1] += delta
	_stat[2] += cost_us
	_stat[3] = maxi(_stat[3], cost_us)
	if _stat[0] < 120:
		return
	print("wrap-stats: %.1f ms/frame, %dk tris, %d draws, %d copies of %d indexed, wrap %.2f ms mean %.2f ms max" % [_stat[1] / _stat[0] * 1000.0, int(RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME) / 1000), RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME), _ghosts.count(), _ghosts.indexed(), _stat[2] / _stat[0] / 1000.0, _stat[3] / 1000.0])
	_stat = [0, 0.0, 0, 0]


## --reveal=x,y,r: test flag (the web's ?reveal=1 for one square), clears the
## storm over the tiles within r of x,y, across the seams too.
func _reveal(spec: String) -> void:
	host._args.erase("reveal")
	var at := spec.split_floats(",")
	if at.size() < 3:
		return
	var indices := PackedInt32Array()
	for dy in range(-int(at[2]), int(at[2]) + 1):
		for dx in range(-int(at[2]), int(at[2]) + 1):
			var t := WorldWrap.tile(Vector2i(int(at[0]) + dx, int(at[1]) + dy), Vector2i(world.width, world.height))
			indices.append(world.index_of(t.x, t.y))
	host.game._on_revealed(indices)


## The view, and the view as it will be once the camera jumps a seam it is
## near: [ground rect, the jump] pairs.
func views() -> Array:
	var now := view()
	var out: Array = [[now, Vector2.ZERO]]
	var jump := Vector2.ZERO
	if rig.focus.x < JUMP_AHEAD:
		jump.x = world.width
	elif rig.focus.x > world.width - JUMP_AHEAD:
		jump.x = -world.width
	if rig.focus.z < JUMP_AHEAD:
		jump.y = world.height
	elif rig.focus.z > world.height - JUMP_AHEAD:
		jump.y = -world.height
	for shift: Vector2 in [Vector2(jump.x, 0.0), Vector2(0.0, jump.y), jump]:
		if shift != Vector2.ZERO and not out.has([Rect2(now.position + shift, now.size), shift]):
			out.append([Rect2(now.position + shift, now.size), shift])
	return out


## The ground in view, in world units on the camera's side of any seam: where
## the screen's corners meet sea level, padded for things that stand tall.
func view() -> Rect2:
	var screen := get_viewport().get_visible_rect().size
	var eye := rig.camera.global_position
	var rect := Rect2(eye.x, eye.z, 0.0, 0.0)
	for corner: Vector2 in [Vector2.ZERO, Vector2(screen.x, 0.0), Vector2(0.0, screen.y), screen]:
		var at := _ground(corner, eye)
		rect = rect.expand(Vector2(at.x, at.z))
	return rect.grow(VIEW_PAD)


func _ground(screen: Vector2, eye: Vector3) -> Vector3:
	var direction := rig.camera.project_ray_normal(screen)
	# Rays near the horizon are cut off where the camera stops drawing.
	var reach := rig.camera.far
	if direction.y < -0.0001:
		reach = minf(reach, -eye.y / direction.y)
	return eye + direction * reach


## The copy of a world point closest to the camera, for putting it on screen.
static func near(at: Vector3) -> Vector3:
	if current == null or current.rig == null:
		return at
	var focus := current.rig.focus
	var size := Vector2(current.world.width, current.world.height)
	return Vector3(at.x + roundf((focus.x - at.x) / size.x) * size.x, at.y, at.z + roundf((focus.z - at.z) / size.y) * size.y)


## Shortest way from one point to another round the wrapped world, in tiles.
static func delta(from: Vector2, to: Vector2, size: Vector2) -> Vector2:
	var d := to - from
	return Vector2(d.x - roundf(d.x / size.x) * size.x, d.y - roundf(d.y / size.y) * size.y)


## True when a rectangle of the world, or its copy past a seam, meets a view.
static func overlaps(view: Rect2, rect: Rect2, size: Vector2) -> bool:
	for iy in [-1.0, 0.0, 1.0]:
		for ix in [-1.0, 0.0, 1.0]:
			if view.intersects(Rect2(rect.position + Vector2(ix * size.x, iy * size.y), rect.size)):
				return true
	return false


## A rectangle in tiles cut at the world's edges into up to four pieces inside
## the world, as the web's world map draws the view (viewRectPieces).
static func pieces(rect: Rect2, size: Vector2) -> Array[Rect2]:
	var out: Array[Rect2] = []
	for py: Vector2 in _axis(rect.position.y, rect.size.y, size.y):
		for px: Vector2 in _axis(rect.position.x, rect.size.x, size.x):
			out.append(Rect2(px.x, py.x, px.y, py.y))
	return out


static func _axis(start: float, length: float, world_length: float) -> Array[Vector2]:
	if length >= world_length:
		return [Vector2(0.0, world_length)]
	var from := fposmod(start, world_length)
	var first := minf(length, world_length - from)
	var out: Array[Vector2] = [Vector2(from, first)]
	if length > first:
		out.append(Vector2(0.0, length - first))
	return out


## A triangle of a mesh that runs on past the world's edge (a river carried
## across a seam), cut along the seams with each piece moved back into the
## world, so it is drawn once wherever the camera is. Triangles, as arrays of
## three points.
static func fold_triangle(points: Array[Vector3], size: Vector2) -> Array:
	var pieces: Array = [points]
	for axis in 2:
		var span := size.x if axis == 0 else size.y
		var cut: Array = []
		for poly: Array[Vector3] in pieces:
			var low := INF
			var high := -INF
			for p in poly:
				low = minf(low, p.x if axis == 0 else p.z)
				high = maxf(high, p.x if axis == 0 else p.z)
			var line := (floorf(low / span) + 1.0) * span
			var rest := poly
			while line < high:
				cut.append(_clip(rest, axis, line, true))
				rest = _clip(rest, axis, line, false)
				line += span
			cut.append(rest)
		pieces = cut.filter(func(poly: Array[Vector3]) -> bool: return poly.size() >= 3)
	var out: Array = []
	for poly: Array[Vector3] in pieces:
		var centre := Vector3.ZERO
		for p in poly:
			centre += p
		centre /= poly.size()
		var shift := Vector3(-floorf(centre.x / size.x) * size.x, 0.0, -floorf(centre.z / size.y) * size.y)
		for i in range(1, poly.size() - 1):
			out.append([poly[0] + shift, poly[i] + shift, poly[i + 1] + shift])
	return out


## The part of a polygon below (or from) a line across one axis.
static func _clip(poly: Array[Vector3], axis: int, line: float, below: bool) -> Array[Vector3]:
	var out: Array[Vector3] = []
	for i in poly.size():
		var a := poly[i]
		var b := poly[(i + 1) % poly.size()]
		var da := (a.x if axis == 0 else a.z) - line
		var db := (b.x if axis == 0 else b.z) - line
		var a_in := da < 0.0 if below else da >= 0.0
		var b_in := db < 0.0 if below else db >= 0.0
		if a_in:
			out.append(a)
		if a_in != b_in:
			out.append(a.lerp(b, da / (da - db)))
	return out


## The index of a tile, its coordinates folded back into the world.
static func index(world: WorldData, x: int, y: int) -> int:
	return posmod(y, world.height) * world.width + posmod(x, world.width)


## Tile coordinates folded back into the world.
static func tile(at: Vector2i, size: Vector2i) -> Vector2i:
	return Vector2i(posmod(at.x, size.x), posmod(at.y, size.y))
