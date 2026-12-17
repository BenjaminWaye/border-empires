class_name FxCastAegisField
extends FxEffect
## Aegis Lock's stasis field, the web's client-map-3d-aegis-lock-fx: not a
## solid dome (a 30-tile one would hide the map) but a thin glowing boundary
## ring with a faint rotating shimmer torus just inside it, for the lock's
## 15 minutes. FxCasts plays FxRecipeAegisLock (the dome forming) on top.

const FIELD_RADIUS_TILES := 30.0
const FIELD_DURATION_MS := 15.0 * 60000.0
const FADE_IN_MS := 400.0
const FADE_OUT_MS := 800.0

var _boundary: MeshInstance3D
var _shimmer: MeshInstance3D


func begin() -> void:
	duration_ms = FIELD_DURATION_MS
	var radius := FIELD_RADIUS_TILES
	_boundary = kit.part(root, FxKitMeshes.ring(radius - 0.18, radius, 96), "#7fe6ff")
	_boundary.rotation.x = -PI / 2.0
	_shimmer = kit.part(root, FxKitMeshes.torus(radius * 0.94, 0.04, 6, 96), "#bff6ff")
	_shimmer.rotation.x = -PI / 2.0


func update(age: float, now: float) -> bool:
	root.position.y += 0.03
	var remaining := duration_ms - age
	var envelope := minf(FxKit.clamp01(age / FADE_IN_MS), 1.0 - FxKit.clamp01(1.0 - remaining / FADE_OUT_MS))
	FxKit.fade(_boundary, 0.55 * envelope)
	_boundary.rotation.z = now / 6000.0
	FxKit.fade(_shimmer, (0.22 + sin(now / 900.0) * 0.08) * envelope)
	_shimmer.rotation.z = -now / 4200.0
	return true
