class_name FxCameraShake
extends FxEffect
## "The ground just moved": the camera shake every client plays once when a
## Sovereign Siege Engine strike is announced, the web's
## client-map-3d-camera-shake-fx. Flat magnitude and duration for every strike,
## whatever the population lost or where the camera is. FxKit runs after the
## camera rig, which sets the camera afresh each frame, so the offset is simply
## added on top and is gone the frame the shake ends.

const DURATION_MS := 500.0
const AMPLITUDE := 0.4

var camera: Camera3D


func _init(cam: Camera3D) -> void:
	camera = cam


func begin() -> void:
	duration_ms = DURATION_MS


func update(age: float, _now: float) -> bool:
	if camera == null or not is_instance_valid(camera):
		return false
	var decay := 1.0 - age / DURATION_MS
	camera.position += Vector3(sin(age * 0.09) * AMPLITUDE * decay, sin(age * 0.13) * AMPLITUDE * 0.3 * decay, cos(age * 0.07) * AMPLITUDE * decay)
	return true
