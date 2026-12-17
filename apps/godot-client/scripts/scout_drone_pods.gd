class_name ScoutDronePods
extends RefCounted
## The Sentinel's arms, pods and rotors, ported from
## client-map-3d-scout-drone-pods.ts: a round shoulder joint, a short square
## arm out to an elbow block under each pod, chunky oval nacelles (painted top,
## darker inset, a slightly wider graphite underside), a hub mast and a large
## open three-blade rotor with a spinner. Built once.


## Where a pod's LED sits, drone-local: at the pod's outer tip.
static func tip(angle: float) -> Vector3:
	var r := ScoutDroneShapes.ARM_REACH + ScoutDroneShapes.POD_HALF_LENGTH + 0.002
	return Vector3(sin(angle) * r, ScoutDroneShapes.POD_Y + 0.003, cos(angle) * r)


## {graphite, paint, inset}.
static func build() -> Dictionary:
	var graphite := []
	var paint := []
	var inset := []
	var shoulder := ScoutDroneShapes.cylinder(0.024, 0.024, 0.018, 16)
	var beam := ScoutDroneShapes.box(Vector3(0.013, 0.011, 1.0))
	var elbow := ScoutDroneShapes.cylinder(0.0115, 0.0115, 0.026, 12)
	var inset_cap := ScoutDroneShapes.sphere(1.0, 16, 3, 0.0, TAU, 0.0, PI / 2.0)
	var top_shell := ScoutDroneShapes.sphere(1.0, 24, 4, 0.0, TAU, 0.0, PI / 2.0)
	var under_shell := ScoutDroneShapes.sphere(1.0, 24, 3, 0.0, TAU, PI / 2.0, PI / 2.0)
	var hub := ScoutDroneShapes.cylinder(0.0062, 0.008, ScoutDroneShapes.PROP_Y - ScoutDroneShapes.POD_Y - ScoutDroneShapes.POD_TOP + 0.004, 12)
	for angle: float in ScoutDroneShapes.POD_ANGLES:
		var centre_flat := ScoutDroneShapes.pod_centre(angle)
		var radial := Vector3(sin(angle), 0, cos(angle))
		var facing := Basis(Vector3.UP, angle)
		graphite.append(ScoutDroneShapes.placed(shoulder, ScoutDroneShapes.at(radial * (ScoutDroneShapes.BODY_RADIUS - 0.002), Basis(Quaternion(Vector3.UP, radial)))))
		var inner := ScoutDroneShapes.BODY_RADIUS + 0.004
		var outer := Vector2(centre_flat.x, centre_flat.z).length() - ScoutDroneShapes.POD_HALF_LENGTH + 0.012
		var mid := radial * ((inner + outer) / 2.0)
		mid.y = ScoutDroneShapes.POD_Y - 0.006
		graphite.append(ScoutDroneShapes.placed(beam, ScoutDroneShapes.at(mid, facing, Vector3(1, 1, outer - inner))))
		var elbow_at := radial * outer
		elbow_at.y = ScoutDroneShapes.POD_Y - 0.006
		graphite.append(ScoutDroneShapes.placed(elbow, ScoutDroneShapes.at(elbow_at, facing * Basis(Vector3.BACK, PI / 2.0))))
		var centre := Vector3(centre_flat.x, ScoutDroneShapes.POD_Y, centre_flat.z)
		paint.append(ScoutDroneShapes.placed(top_shell, ScoutDroneShapes.at(centre, facing, Vector3(ScoutDroneShapes.POD_HALF_WIDTH, ScoutDroneShapes.POD_TOP, ScoutDroneShapes.POD_HALF_LENGTH))))
		graphite.append(ScoutDroneShapes.placed(under_shell, ScoutDroneShapes.at(centre, facing, Vector3(ScoutDroneShapes.POD_HALF_WIDTH * 1.04, ScoutDroneShapes.POD_BOTTOM, ScoutDroneShapes.POD_HALF_LENGTH * 1.04))))
		inset.append(ScoutDroneShapes.placed(inset_cap, ScoutDroneShapes.at(centre, facing, Vector3(ScoutDroneShapes.POD_HALF_WIDTH * 0.62, ScoutDroneShapes.POD_TOP + 0.0018, ScoutDroneShapes.POD_HALF_LENGTH * 0.68))))
		graphite.append(ScoutDroneShapes.placed(hub, ScoutDroneShapes.at(Vector3(centre.x, (ScoutDroneShapes.POD_Y + ScoutDroneShapes.POD_TOP + ScoutDroneShapes.PROP_Y) / 2.0, centre.z))))
	return {
		"graphite": ScoutDroneShapes.merge(graphite),
		"paint": ScoutDroneShapes.shade(ScoutDroneShapes.merge(paint), func(_p: Vector3) -> float: return 1.0),
		"inset": ScoutDroneShapes.merge(inset),
	}


## One rotor: three broad pitched blades with a rounded tip, and a spinner.
static func rotor_blades() -> Dictionary:
	var r := ScoutDroneShapes.PROP_RADIUS
	var outline := PackedVector2Array([Vector2(0.007, -0.014), Vector2(r * 0.55, -0.013)])
	outline.append_array(ScoutDroneShapes.quad_curve(Vector2(r * 0.55, -0.013), Vector2(r * 0.92, -0.011), Vector2(r, -0.002), 4))
	outline.append_array(ScoutDroneShapes.quad_curve(Vector2(r, -0.002), Vector2(r * 0.98, 0.008), Vector2(r * 0.85, 0.009), 4))
	outline.append(Vector2(r * 0.45, 0.016))
	outline.append(Vector2(0.007, 0.014))
	var blade := ScoutDroneShapes.placed(ScoutDroneShapes.extrude(outline, 0.0024), Transform3D(Basis(Vector3.RIGHT, PI / 2.0 - 0.24), Vector3.ZERO) * Transform3D(Basis.IDENTITY, Vector3(0, 0, -0.0012)))
	var parts := []
	for k in 3:
		parts.append(ScoutDroneShapes.placed(blade, ScoutDroneShapes.at(Vector3.ZERO, Basis(Vector3.UP, k * TAU / 3.0))))
	parts.append(ScoutDroneShapes.placed(ScoutDroneShapes.sphere(0.0085, 12, 6, 0.0, TAU, 0.0, PI / 2.0), ScoutDroneShapes.at(Vector3(0, 0.002, 0))))
	return ScoutDroneShapes.merge(parts)


## The blur disc the blades become at speed, flat and facing up, with UVs.
static func rotor_disc() -> ArrayMesh:
	var plane := PlaneMesh.new()
	plane.size = Vector2(ScoutDroneShapes.PROP_RADIUS * 2.0, ScoutDroneShapes.PROP_RADIUS * 2.0)
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, plane.get_mesh_arrays())
	return mesh
