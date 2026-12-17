class_name FxCastMonumentPulse
extends FxEffect
## Single-point activation pulse of the monument abilities, the web's
## client-map-3d-monument-pulse-fx: a flash disc and a ring that swells out.
## Red (#ff5533) for a Sovereign Siege Engine strike on its target, gold
## (#ffd166) for an Imperial Exchange levy on the Exchange. FxCasts plays the
## matching recipe on top.

const DURATION_MS := 1400.0
const FLASH_END_MS := 220.0
const STRIKE_RED := "#ff5533"
const LEVY_GOLD := "#ffd166"

var color := STRIKE_RED
var _ring: MeshInstance3D
var _flash: MeshInstance3D


func _init(rgb := STRIKE_RED) -> void:
	color = rgb


func begin() -> void:
	duration_ms = DURATION_MS
	_ring = kit.part(root, FxKitMeshes.ring(0.1, 0.4, 32), color)
	_ring.rotation.x = -PI / 2.0
	_ring.position.y = 0.01
	_flash = kit.part(root, FxKitMeshes.cylinder(0.5, 0.5, 0.04, 16), color, FxKit.ADD, true)
	_flash.position.y = 0.02


func update(age: float, _now: float) -> bool:
	root.position.y += 0.02
	var flash_t := FxKit.clamp01(age / FLASH_END_MS)
	var expand_t := FxKit.phase(age, FLASH_END_MS, DURATION_MS)
	_ring.scale = Vector3.ONE * (1.0 + FxKit.ease_out(expand_t) * 2.4)
	FxKit.fade(_ring, 0.9 * flash_t if age < FLASH_END_MS else 0.9 * (1.0 - expand_t))
	FxKit.fade(_flash, 0.75 * flash_t if age < FLASH_END_MS else 0.75 * (1.0 - flash_t))
	return true
