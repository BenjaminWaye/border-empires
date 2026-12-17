class_name ScoutDroneBody
extends RefCounted
## The Sentinel's body, ported from client-map-3d-scout-drone-body.ts: a
## sphere of large painted panels (four around the eye, two staggered bands of
## four and a rear cap) with recessed seams over a dark core, each panel's
## edge rolled in; the big camera eye (bezel, glass rings, recessed steps,
## glowing pupil and catch-light), a vent cap, two hatches, two antennas and
## two cyan LED slots. Built once.

const R := ScoutDroneShapes.BODY_RADIUS
const SEAM := 0.075
const BEVEL := 0.0042
const BEVEL_WIDTH := 0.09
const PROUD := 0.0022
const EYE_THETA := 0.59
const EYE_PIVOT_Z := 0.0745


## Rows of a panel from `a` to `b`, refined near both edges so the bevel reads.
static func _rows(a: float, b: float, step: float) -> Array:
	var span := b - a
	var n := maxi(1, roundi(span / step))
	var out := {}
	for i in n + 1:
		out[a + span * i / n] = true
	for d: float in [0.025, 0.06]:
		if span > 2.0 * d + 0.02:
			out[a + d] = true
			out[b - d] = true
	var sorted := out.keys()
	sorted.sort()
	return sorted


## One panel between `theta` and `psi` limits, its edges rolled in (smooth,
## area-weighted vertex normals as three.js computeVertexNormals gives).
static func _panel(t0: float, t1: float, p0: float, p1: float, closed := false, raise := 0.0) -> Dictionary:
	var ts := _rows(t0, t1, 0.15)
	var ps := _rows(0.0, TAU, 0.17) if closed else _rows(p0, p1, 0.17)
	var verts := []
	for t: float in ts:
		for p: float in ps:
			var edge_t := minf(t - t0, t1 - t)
			var edge_p := INF if closed else minf(p - p0, p1 - p) * sin(t)
			var edge := minf(t - t0 if t1 >= PI - 1e-6 else edge_t, edge_p)
			verts.append(ScoutDroneShapes.sphere_point(t, p, R + raise - BEVEL * (1.0 - ScoutDroneShapes.smoothstep(0.0, BEVEL_WIDTH, edge))))
	var cols := ps.size()
	var faces := []
	for i in ts.size() - 1:
		for j in cols - 1:
			var a := i * cols + j
			faces.append([a, a + cols, a + 1])
			faces.append([a + 1, a + cols, a + cols + 1])
	var norms := []
	norms.resize(verts.size())
	norms.fill(Vector3.ZERO)
	for f: Array in faces:
		var cross: Vector3 = (verts[f[2]] - verts[f[1]]).cross(verts[f[0]] - verts[f[1]])
		for k: int in f:
			norms[k] += cross
	for i in norms.size():
		norms[i] = (norms[i] as Vector3).normalized()
	var part := ScoutDroneShapes.empty()
	ScoutDroneShapes._grid(part, verts, norms, faces)
	return part


static func _band(t0: float, t1: float, offset: float, proud: int) -> Array:
	var out := []
	for k in 4:
		var start := offset + k * PI / 2.0
		out.append(_panel(t0, t1, start + SEAM / 2.0, start + PI / 2.0 - SEAM / 2.0, false, PROUD if k % 2 == proud else 0.0))
	return out


## A small part on the sphere at (theta, psi): its +Z along the normal, +X along psi.
static func _on_surface(theta: float, psi: float, lift: float) -> Transform3D:
	var normal := ScoutDroneShapes.sphere_point(theta, psi, 1.0)
	var along := Vector3(-sin(psi), cos(psi), 0)
	var side := normal.cross(along)
	return Transform3D(Basis(along, side, normal), ScoutDroneShapes.sphere_point(theta, psi, R + lift))


## Lathes a (radius, z) profile around the nose axis, offset back by `pivot`.
static func _lathe_nose(points: Array, pivot := 0.0) -> Dictionary:
	var profile := []
	for p: Array in points:
		profile.append(Vector2(p[0], p[1] - pivot))
	return ScoutDroneShapes.placed(ScoutDroneShapes.lathe(profile, 40), Transform3D(Basis(Vector3.RIGHT, PI / 2.0), Vector3.ZERO))


## {paint, graphite, antennas, slots, insets, eye_glass, iris_step, iris_glass, pupil, catch_light}.
static func build() -> Dictionary:
	var front := EYE_THETA + 0.02
	var ring_end := 0.98
	var equator := 1.64
	var rear_cap := 2.44
	var panels := _band(front, ring_end, PI / 4.0, 0) + _band(ring_end + SEAM, equator, 0.0, 1) + _band(equator + SEAM, rear_cap, PI / 4.0, 1)
	panels.append(_panel(rear_cap + SEAM, PI, 0.0, TAU, true))
	var paint := ScoutDroneShapes.shade(ScoutDroneShapes.merge(panels), func(p: Vector3) -> float: return 0.68 + 0.32 * ScoutDroneShapes.smoothstep(-R, R * 0.4, p.y))
	var core := ScoutDroneShapes.placed(ScoutDroneShapes.sphere(R - BEVEL - 0.0012, 18, 10, 0.0, TAU, 0.55, PI - 0.55), Transform3D(Basis(Vector3.RIGHT, PI / 2.0), Vector3.ZERO))
	var graphite := [core, ScoutDroneShapes.placed(ScoutDroneShapes.box(Vector3(0.036, 0.021, 0.007)), _on_surface(1.5, PI / 2.0, 0.002))]
	for psi: float in [0.42, PI - 0.42]:
		graphite.append(ScoutDroneShapes.placed(ScoutDroneShapes.box(Vector3(0.026, 0.017, 0.003)), _on_surface(1.3, psi, 0.0006)))
	graphite.append(_lathe_nose([[0.0474, 0.07], [0.047, 0.077], [0.0448, 0.0815], [0.0405, 0.0832], [0.0372, 0.0826], [0.0352, 0.08], [0.035, 0.078]]))
	graphite.append(_lathe_nose([[0.0287, 0.0781], [0.0282, 0.0758], [0.0236, 0.0755]]))
	var antennas := []
	for spec: Array in [[0.02, 0.07], [-0.024, 0.052]]:
		var x: float = spec[0]
		var base := Vector3(x, sqrt(R * R - x * x - 0.045 * 0.045) - 0.002, -0.045)
		var top := base + Vector3(0, spec[1], -0.006)
		antennas.append(ScoutDroneShapes.rod(base, top, 0.0022, 0.0013, 6))
		antennas.append(ScoutDroneShapes.placed(ScoutDroneShapes.sphere(0.0028, 8, 6), ScoutDroneShapes.at(top)))
	var slots := []
	var insets := []
	for psi: float in [-0.95, -2.19]:
		slots.append(ScoutDroneShapes.placed(ScoutDroneShapes.box(Vector3(0.016, 0.0065, 0.003)), _on_surface(0.8, psi, 0.0006)))
		insets.append(ScoutDroneShapes.placed(ScoutDroneShapes.box(Vector3(0.021, 0.0115, 0.002)), _on_surface(0.8, psi, 0.0001)))
	insets.append(ScoutDroneShapes.placed(ScoutDroneShapes.box(Vector3(0.026, 0.006, 0.002)), _on_surface(1.5, PI / 2.0, 0.0057)))
	return {
		"paint": paint,
		"graphite": ScoutDroneShapes.merge(graphite),
		"antennas": ScoutDroneShapes.merge(antennas),
		"slots": ScoutDroneShapes.merge(slots),
		"insets": ScoutDroneShapes.merge(insets),
		"eye_glass": _lathe_nose([[0.0352, 0.0779], [0.031, 0.0786], [0.0285, 0.0781]]),
		"iris_step": _lathe_nose([[0.0184, 0.0757], [0.018, 0.0738], [0.0142, 0.0736]], EYE_PIVOT_Z),
		"iris_glass": ScoutDroneShapes.merge([
			_lathe_nose([[0.0238, 0.0755], [0.0205, 0.0761], [0.0182, 0.0757]], EYE_PIVOT_Z),
			_lathe_nose([[0.0143, 0.0736], [0.0118, 0.0743], [0.0102, 0.074]], EYE_PIVOT_Z),
		]),
		"pupil": ScoutDroneShapes.placed(ScoutDroneShapes.circle(0.0104, 24), ScoutDroneShapes.at(Vector3(0, 0, 0.0741 - EYE_PIVOT_Z))),
		"catch_light": ScoutDroneShapes.placed(ScoutDroneShapes.circle(0.0021, 10), ScoutDroneShapes.at(Vector3(-0.0042, 0.0042, 0.0749 - EYE_PIVOT_Z))),
	}
