class_name ScoutMotionGate
extends RefCounted
## Whether decorative map motion runs, ported from
## client-map-3d-unit-motion-gate.ts. The web has no in-game Reduce Motion
## setting: it reads the OS preference live, and also latches still for the
## session once a device keeps rendering slowly (smoothed frame time above
## SLOW_FRAME_MS for SLOW_SUSTAIN_MS, after a WARMUP_MS grace, ignoring
## single gaps over MAX_COUNTED_FRAME_MS). Godot reads the same OS
## preference through DisplayServer.

const SLOW_FRAME_MS := 50.0
const SLOW_SUSTAIN_MS := 10000.0
const WARMUP_MS := 5000.0
const MAX_COUNTED_FRAME_MS := 250.0
const SMOOTHING := 0.1

var _first := -1.0
var _last := -1.0
var _smoothed := -1.0
var _slow_since := -1.0
var _latched := false


## Feed every rendered frame's clock (ms).
func record_frame(now_ms: float) -> void:
	if _latched:
		return
	var previous := _last
	_last = now_ms
	if _first < 0.0:
		_first = now_ms
	if previous < 0.0 or now_ms - _first < WARMUP_MS:
		return
	var frame := now_ms - previous
	if frame <= 0.0 or frame > MAX_COUNTED_FRAME_MS:
		return
	_smoothed = frame if _smoothed < 0.0 else _smoothed + (frame - _smoothed) * SMOOTHING
	if _smoothed <= SLOW_FRAME_MS:
		_slow_since = -1.0
		return
	if _slow_since < 0.0:
		_slow_since = now_ms
	if now_ms - _slow_since >= SLOW_SUSTAIN_MS:
		_latched = true
		print("[unit-motion] slow device (~%dms/frame): map units now stand still" % roundi(_smoothed))


static func prefers_reduced_motion() -> bool:
	return DisplayServer.accessibility_should_reduce_animation() == 1


func should_animate() -> bool:
	return not _latched and not prefers_reduced_motion()
