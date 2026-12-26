class_name FxCameraShake
extends FxEffect
## "The world just moved" for a Worldbreaker Shot (Sovereign Siege Engine
## Strike): every client plays it once, live, when the strike announcement
## arrives, the web's client-map-3d-camera-shake-fx. It follows the shot's
## timeline (WorldbreakerTimeline): a rumble while the engine charges, a kick
## as it fires, then a heavy jolt at impact dying away. Not scaled by distance:
## the whole world feels it. FxKit runs after the camera rig, which sets the
## camera afresh each frame, so the offset is simply added on top and is gone
## the frame the shake ends.

const AMPLITUDE := 1.1
## With the system's reduced motion on, the ground only stirs.
const CALM_SHARE := 0.15

var camera: Camera3D


func _init(cam: Camera3D) -> void:
	camera = cam


func begin() -> void:
	duration_ms = WorldbreakerTimeline.SHAKE_TOTAL_MS


func update(age: float, _now: float) -> bool:
	if camera == null or not is_instance_valid(camera):
		return false
	camera.position += WorldbreakerTimeline.shake_offset(age) * AMPLITUDE * (CALM_SHARE if ScoutMotionGate.prefers_reduced_motion() else 1.0)
	return true
