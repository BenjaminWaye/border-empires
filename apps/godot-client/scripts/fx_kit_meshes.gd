class_name FxKitMeshes
extends RefCounted
## Shared meshes for FxKit parts, cached by shape and size, built in three.js's
## geometry orientation so the web's effect code ports unchanged:
##   torus(radius, tube, radial, tubular, arc)  ring round +Z, in the XY plane (TorusGeometry)
##   ring(inner, outer, segments)               flat band in the XY plane (RingGeometry)
##   disc(radius, segments)                     filled circle in the XY plane (CircleGeometry)
##   plane(w, h)                                quad in the XY plane (PlaneGeometry)
##   cylinder(top, bottom, height, segments, open)  along Y, centred (CylinderGeometry)
##   cone(radius, height, segments)             along Y, centred, apex up (ConeGeometry)
##   sphere(radius, w, h), box(x, y, z), octahedron(radius), dodecahedron(radius)
## Generated meshes are not winding-checked: draw them with cull = false.

static var _cache := {}


static func _cached(key: String, build: Callable) -> Mesh:
	if not _cache.has(key):
		_cache[key] = build.call()
	return _cache[key]


static func plane(w: float, h: float) -> Mesh:
	return _cached("plane:%s:%s" % [w, h], func() -> Mesh:
		var q := QuadMesh.new()
		q.size = Vector2(w, h)
		return q)


static func box(x: float, y: float, z: float) -> Mesh:
	return _cached("box:%s:%s:%s" % [x, y, z], func() -> Mesh:
		var b := BoxMesh.new()
		b.size = Vector3(x, y, z)
		return b)


static func sphere(radius: float, w := 12, h := 8) -> Mesh:
	return _cached("sphere:%s:%d:%d" % [radius, w, h], func() -> Mesh:
		var s := SphereMesh.new()
		s.radius = radius
		s.height = radius * 2.0
		s.radial_segments = w
		s.rings = h
		return s)


static func cylinder(top: float, bottom: float, height: float, segments := 12, open := false) -> Mesh:
	return _cached("cyl:%s:%s:%s:%d:%s" % [top, bottom, height, segments, open], func() -> Mesh:
		var c := CylinderMesh.new()
		c.top_radius = top
		c.bottom_radius = bottom
		c.height = height
		c.radial_segments = segments
		c.rings = 1
		c.cap_top = not open
		c.cap_bottom = not open
		return c)


static func cone(radius: float, height: float, segments := 8) -> Mesh:
	return cylinder(0.0, radius, height, segments, false)


static func ring(inner: float, outer: float, segments := 32) -> Mesh:
	return _cached("ring:%s:%s:%d" % [inner, outer, segments], func() -> Mesh:
		var st := SurfaceTool.new()
		st.begin(Mesh.PRIMITIVE_TRIANGLES)
		for i in segments:
			var a0 := TAU * i / segments
			var a1 := TAU * (i + 1) / segments
			var p := [Vector3(cos(a0) * inner, sin(a0) * inner, 0), Vector3(cos(a0) * outer, sin(a0) * outer, 0), Vector3(cos(a1) * outer, sin(a1) * outer, 0), Vector3(cos(a1) * inner, sin(a1) * inner, 0)]
			for v: Vector3 in [p[0], p[1], p[2], p[0], p[2], p[3]]:
				st.set_uv(Vector2(v.x / (outer * 2.0) + 0.5, v.y / (outer * 2.0) + 0.5))
				st.add_vertex(v)
		return st.commit())


static func disc(radius: float, segments := 32) -> Mesh:
	return ring(0.0, radius, segments)


static func torus(radius: float, tube: float, radial := 8, tubular := 32, arc := TAU) -> Mesh:
	return _cached("torus:%s:%s:%d:%d:%s" % [radius, tube, radial, tubular, arc], func() -> Mesh:
		var st := SurfaceTool.new()
		st.begin(Mesh.PRIMITIVE_TRIANGLES)
		var at := func(i: int, j: int) -> Vector3:
			var u := arc * i / tubular
			var v := TAU * j / radial
			return Vector3((radius + tube * cos(v)) * cos(u), (radius + tube * cos(v)) * sin(u), tube * sin(v))
		for i in tubular:
			for j in radial:
				var a: Vector3 = at.call(i, j)
				var b: Vector3 = at.call(i + 1, j)
				var c: Vector3 = at.call(i + 1, j + 1)
				var d: Vector3 = at.call(i, j + 1)
				for v: Vector3 in [a, b, c, a, c, d]:
					st.add_vertex(v)
		return st.commit())


static func octahedron(radius: float) -> Mesh:
	return _cached("octa:%s" % radius, func() -> Mesh:
		var r := radius
		var v := [Vector3(r, 0, 0), Vector3(-r, 0, 0), Vector3(0, r, 0), Vector3(0, -r, 0), Vector3(0, 0, r), Vector3(0, 0, -r)]
		var faces := [[0, 2, 4], [0, 4, 3], [0, 3, 5], [0, 5, 2], [1, 2, 5], [1, 5, 3], [1, 3, 4], [1, 4, 2]]
		return _flat(v, faces))


## Unit dodecahedron (the web's debris chunk, DodecahedronGeometry(1, 0)), flat-shaded.
static func dodecahedron(radius := 1.0) -> Mesh:
	return _cached("dodeca:%s" % radius, func() -> Mesh:
		var t := (1.0 + sqrt(5.0)) / 2.0
		var r := 1.0 / t
		var pts := [Vector3(-1, -1, -1), Vector3(-1, -1, 1), Vector3(-1, 1, -1), Vector3(-1, 1, 1), Vector3(1, -1, -1), Vector3(1, -1, 1), Vector3(1, 1, -1), Vector3(1, 1, 1),
			Vector3(0, -r, -t), Vector3(0, -r, t), Vector3(0, r, -t), Vector3(0, r, t), Vector3(-r, -t, 0), Vector3(-r, t, 0), Vector3(r, -t, 0), Vector3(r, t, 0),
			Vector3(-t, 0, -r), Vector3(t, 0, -r), Vector3(-t, 0, r), Vector3(t, 0, r)]
		var idx := [3, 11, 7, 3, 7, 15, 3, 15, 13, 7, 19, 17, 7, 17, 6, 7, 6, 15, 17, 4, 8, 17, 8, 10, 17, 10, 6, 8, 0, 16, 8, 16, 2, 8, 2, 10, 0, 12, 1, 0, 1, 18, 0, 18, 16, 6, 10, 2, 6, 2, 13, 6, 13, 15, 2, 16, 18, 2, 18, 3, 2, 3, 13, 18, 1, 9, 18, 9, 11, 18, 11, 3, 4, 14, 12, 4, 12, 0, 4, 0, 8, 11, 9, 5, 11, 5, 19, 11, 19, 7, 19, 5, 14, 19, 14, 4, 19, 4, 17, 1, 12, 14, 1, 14, 5, 1, 5, 9]
		var v := []
		for p: Vector3 in pts:
			v.append(p.normalized() * radius)
		var faces := []
		for i in range(0, idx.size(), 3):
			faces.append([idx[i], idx[i + 1], idx[i + 2]])
		return _flat(v, faces))


static func _flat(v: Array, faces: Array) -> Mesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for f: Array in faces:
		var a: Vector3 = v[f[0]]
		var b: Vector3 = v[f[1]]
		var c: Vector3 = v[f[2]]
		var n := (b - a).cross(c - a).normalized()
		if n.dot(a + b + c) < 0.0:
			n = -n
			var swap := b
			b = c
			c = swap
		for p: Vector3 in [a, c, b]:
			st.set_normal(n)
			st.add_vertex(p)
	return st.commit()
