class_name ScoutDroneShapes
extends RefCounted
## Geometry kit for the scout drone (client-map-3d-scout-drone-geometry.ts and
## the three.js primitives it builds from). A part is a triangle list:
## {"p": PackedVector3Array, "n": PackedVector3Array, "c": PackedColorArray}
## wound counter-clockwise as three.js does; `surface` flips the winding for
## Godot when it commits. Built once per drone, never per frame.

const BODY_RADIUS := 0.085
const ARM_REACH := 0.215
const PROP_RADIUS := 0.1125
const POD_Y := 0.008
const PROP_Y := 0.033
const POD_HALF_LENGTH := 0.056
const POD_HALF_WIDTH := 0.03
const POD_TOP := 0.017
const POD_BOTTOM := 0.019
## Pod order frontLeft, frontRight, rearRight, rearLeft: radians from the
## nose toward the drone's left (+X).
const POD_ANGLES := [0.96, -0.96, -2.18, 2.18]


static func pod_centre(angle: float) -> Vector3:
	return Vector3(sin(angle) * ARM_REACH, 0.0, cos(angle) * ARM_REACH)


## A point on the body sphere in eye-polar coordinates: `theta` from the nose,
## `psi` around it from +X toward +Y.
static func sphere_point(theta: float, psi: float, r := BODY_RADIUS) -> Vector3:
	return Vector3(r * sin(theta) * cos(psi), r * sin(theta) * sin(psi), r * cos(theta))


static func smoothstep(edge0: float, edge1: float, x: float) -> float:
	var t := clampf((x - edge0) / (edge1 - edge0), 0.0, 1.0)
	return t * t * (3.0 - 2.0 * t)


static func empty() -> Dictionary:
	return {"p": PackedVector3Array(), "n": PackedVector3Array(), "c": PackedColorArray()}


static func _tri(part: Dictionary, a: Vector3, b: Vector3, c: Vector3, na: Vector3, nb: Vector3, nc: Vector3) -> void:
	part["p"].append_array(PackedVector3Array([a, b, c]))
	part["n"].append_array(PackedVector3Array([na, nb, nc]))


## Triangles of a (rows x cols) vertex grid, indexed the way three.js does.
static func _grid(part: Dictionary, verts: Array, norms: Array, faces: Array) -> void:
	for f: Array in faces:
		_tri(part, verts[f[0]], verts[f[1]], verts[f[2]], norms[f[0]], norms[f[1]], norms[f[2]])


## placed(): a copy moved by `xform` (normals by its inverse transpose).
static func placed(part: Dictionary, xform: Transform3D) -> Dictionary:
	var out := empty()
	var normal_basis := xform.basis.inverse().transposed()
	for i in part["p"].size():
		out["p"].append(xform * part["p"][i])
		out["n"].append((normal_basis * part["n"][i]).normalized())
	out["c"] = part["c"].duplicate()
	return out


static func at(pos: Vector3, rot := Basis.IDENTITY, scale := Vector3.ONE) -> Transform3D:
	return Transform3D(rot * Basis.from_scale(scale), pos)


static func merge(parts: Array) -> Dictionary:
	var out := empty()
	for part: Dictionary in parts:
		out["p"].append_array(part["p"])
		out["n"].append_array(part["n"])
		out["c"].append_array(part["c"])
	return out


## bakeOcclusion: a grey vertex colour per vertex from its position.
static func shade(part: Dictionary, fn: Callable) -> Dictionary:
	var colors := PackedColorArray()
	for p: Vector3 in part["p"]:
		var v: float = fn.call(p)
		colors.append(Color(v, v, v))
	part["c"] = colors
	return part


## Adds `part` to `mesh` as one surface with `mat`, flipping the winding.
static func surface(mesh: ArrayMesh, part: Dictionary, mat: Material) -> void:
	var p: PackedVector3Array = part["p"]
	var n: PackedVector3Array = part["n"]
	var c: PackedColorArray = part["c"]
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	var fp := PackedVector3Array()
	var fn := PackedVector3Array()
	var fc := PackedColorArray()
	for i in range(0, p.size(), 3):
		for k: int in [0, 2, 1]:
			fp.append(p[i + k])
			fn.append(n[i + k])
			if not c.is_empty():
				fc.append(c[i + k])
	arrays[Mesh.ARRAY_VERTEX] = fp
	arrays[Mesh.ARRAY_NORMAL] = fn
	if not fc.is_empty():
		arrays[Mesh.ARRAY_COLOR] = fc
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	mesh.surface_set_material(mesh.get_surface_count() - 1, mat)


## BoxGeometry(w, h, d).
static func box(size: Vector3) -> Dictionary:
	var part := empty()
	var half := size * 0.5
	for axis in 3:
		for sign: float in [1.0, -1.0]:
			var n := Vector3.ZERO
			n[axis] = sign
			var u := Vector3.ZERO
			u[(axis + 1) % 3] = 1.0
			var v := n.cross(u)
			var c := n * half[axis]
			var su := absf(u.dot(half))
			var sv := absf(v.dot(half))
			var p00 := c - u * su - v * sv
			var p10 := c + u * su - v * sv
			var p11 := c + u * su + v * sv
			var p01 := c - u * su + v * sv
			_tri(part, p00, p10, p11, n, n, n)
			_tri(part, p00, p11, p01, n, n, n)
	return part


## CylinderGeometry(radiusTop, radiusBottom, height, radialSegments), along Y.
static func cylinder(top: float, bottom: float, height: float, segments: int) -> Dictionary:
	var part := empty()
	var slope := (bottom - top) / height
	var verts := []
	var norms := []
	for y in 2:
		var r := top + (bottom - top) * y
		for x in segments + 1:
			var theta := TAU * x / segments
			verts.append(Vector3(r * sin(theta), height * 0.5 - height * y, r * cos(theta)))
			norms.append(Vector3(sin(theta), slope, cos(theta)).normalized())
	var faces := []
	for x in segments:
		var a := x
		var b := segments + 1 + x
		faces.append([a, b, a + 1])
		faces.append([b, b + 1, a + 1])
	_grid(part, verts, norms, faces)
	for cap: float in [1.0, -1.0]:
		var r := top if cap > 0.0 else bottom
		if r <= 0.0:
			continue
		var centre := Vector3(0, cap * height * 0.5, 0)
		var n := Vector3(0, cap, 0)
		for x in segments:
			var p0 := Vector3(r * sin(TAU * x / segments), centre.y, r * cos(TAU * x / segments))
			var p1 := Vector3(r * sin(TAU * (x + 1) / segments), centre.y, r * cos(TAU * (x + 1) / segments))
			if cap > 0.0:
				_tri(part, p0, p1, centre, n, n, n)
			else:
				_tri(part, p1, p0, centre, n, n, n)
	return part


## SphereGeometry(radius, widthSegments, heightSegments, phiStart, phiLength,
## thetaStart, thetaLength).
static func sphere(radius: float, w: int, h: int, phi0 := 0.0, phi_len := TAU, theta0 := 0.0, theta_len := PI) -> Dictionary:
	var part := empty()
	var verts := []
	var norms := []
	for iy in h + 1:
		var theta := theta0 + theta_len * iy / h
		for ix in w + 1:
			var phi := phi0 + phi_len * ix / w
			var n := Vector3(-cos(phi) * sin(theta), cos(theta), sin(phi) * sin(theta))
			verts.append(n * radius)
			norms.append(n.normalized() if n.length() > 0.0 else Vector3.UP)
	var faces := []
	var theta_end := minf(theta0 + theta_len, PI)
	for iy in h:
		for ix in w:
			var a := iy * (w + 1) + ix + 1
			var b := iy * (w + 1) + ix
			var c := (iy + 1) * (w + 1) + ix
			var d := (iy + 1) * (w + 1) + ix + 1
			if iy != 0 or theta0 > 0.0:
				faces.append([a, b, d])
			if iy != h - 1 or theta_end < PI:
				faces.append([b, c, d])
	_grid(part, verts, norms, faces)
	return part


## LatheGeometry(points, segments) about Y, with three.js's profile normals.
static func lathe(points: Array, segments: int) -> Dictionary:
	var part := empty()
	var profile := []
	var prev := Vector2.ZERO
	for j in points.size():
		if j == points.size() - 1:
			profile.append(prev.normalized())
			continue
		var d: Vector2 = points[j + 1] - points[j]
		var cur := Vector2(d.y, -d.x)
		profile.append(cur.normalized() if j == 0 else (cur + prev).normalized())
		prev = cur
	var verts := []
	var norms := []
	for i in segments + 1:
		var phi := TAU * i / segments
		for j in points.size():
			var p: Vector2 = points[j]
			verts.append(Vector3(p.x * sin(phi), p.y, p.x * cos(phi)))
			norms.append(Vector3(profile[j].x * sin(phi), profile[j].y, profile[j].x * cos(phi)).normalized())
	var faces := []
	var count := points.size()
	for i in segments:
		for j in count - 1:
			var base := j + i * count
			faces.append([base, base + count, base + 1])
			faces.append([base + count + 1, base + 1, base + count])
	_grid(part, verts, norms, faces)
	return part


## CircleGeometry(radius, segments): in the XY plane, facing +Z.
static func circle(radius: float, segments: int) -> Dictionary:
	var part := empty()
	var n := Vector3(0, 0, 1)
	for i in segments:
		var a0 := TAU * i / segments
		var a1 := TAU * (i + 1) / segments
		_tri(part, Vector3(radius * cos(a0), radius * sin(a0), 0), Vector3(radius * cos(a1), radius * sin(a1), 0), Vector3.ZERO, n, n, n)
	return part


## A flat ring (RingGeometry turned to lie on the ground), facing +Y.
static func ring(inner: float, outer: float, segments: int) -> Dictionary:
	var part := empty()
	var n := Vector3.UP
	for i in segments:
		var a0 := TAU * i / segments
		var a1 := TAU * (i + 1) / segments
		var i0 := Vector3(cos(a0), 0, -sin(a0)) * inner
		var i1 := Vector3(cos(a1), 0, -sin(a1)) * inner
		var o0 := Vector3(cos(a0), 0, -sin(a0)) * outer
		var o1 := Vector3(cos(a1), 0, -sin(a1)) * outer
		_tri(part, i0, o0, o1, n, n, n)
		_tri(part, i0, o1, i1, n, n, n)
	return part


## A rod from `from` to `to`, `radius` at `from` tapering to `tip` at `to`.
static func rod(from: Vector3, to: Vector3, radius: float, tip: float, segments := 8) -> Dictionary:
	var dir := to - from
	var c := cylinder(tip, radius, dir.length(), segments)
	return placed(c, at((from + to) * 0.5, Basis(Quaternion(Vector3.UP, dir.normalized()))))


## ExtrudeGeometry of a closed 2D outline (counter-clockwise) by `depth` along +Z.
static func extrude(outline: PackedVector2Array, depth: float) -> Dictionary:
	var part := empty()
	var indices := Geometry2D.triangulate_polygon(outline)
	for i in range(0, indices.size(), 3):
		var a := outline[indices[i]]
		var b := outline[indices[i + 1]]
		var c := outline[indices[i + 2]]
		if (b - a).cross(c - a) < 0.0:
			var t := b
			b = c
			c = t
		var front := Vector3(0, 0, 1)
		_tri(part, Vector3(a.x, a.y, depth), Vector3(b.x, b.y, depth), Vector3(c.x, c.y, depth), front, front, front)
		_tri(part, Vector3(a.x, a.y, 0), Vector3(c.x, c.y, 0), Vector3(b.x, b.y, 0), -front, -front, -front)
	for i in outline.size():
		var p := outline[i]
		var q := outline[(i + 1) % outline.size()]
		var e := q - p
		var n := Vector3(e.y, -e.x, 0).normalized()
		_tri(part, Vector3(p.x, p.y, 0), Vector3(q.x, q.y, 0), Vector3(q.x, q.y, depth), n, n, n)
		_tri(part, Vector3(p.x, p.y, 0), Vector3(q.x, q.y, depth), Vector3(p.x, p.y, depth), n, n, n)
	return part


## Points along a quadratic curve from `a` (excluded) to `b`, like three.js's
## Shape.quadraticCurveTo with `divisions` segments.
static func quad_curve(a: Vector2, control: Vector2, b: Vector2, divisions: int) -> PackedVector2Array:
	var out := PackedVector2Array()
	for i in range(1, divisions + 1):
		var t := float(i) / divisions
		out.append(a * (1.0 - t) * (1.0 - t) + control * 2.0 * (1.0 - t) * t + b * t * t)
	return out
