class_name BldxModules
extends Node
## Row M58: the idle animations of the AFC modules. Six of the 22 modules move
## on the web (their update(nowMs): the Industrial Tooling spindle and drive
## wheel, the Titanium Forge glow, the Siege Lens core, the Hive Mind scan ring,
## the Hive Mind II signal ring and bridge pulse, the Catalyst Fabricator port
## arcs). tools/bldx-bake.mts bakes each as a static module without its moving
## parts (bldx-mod-<tech>-static) plus one glb per moving group at its rest
## pose, and records the group's motion over a period from the web's own
## update() (BldxModTracks). Here each group is its rest-pose glb on the
## module's socket, re-posed at 20 Hz by that track. The 16 still modules keep
## their baked bld-afc-module-<tech> glb. Reduced motion (ScoutMotionGate, the
## web's unit motion gate) leaves every part at rest; the process only runs
## while an AFC with an animated module stands and motion is allowed.

const STEP := 0.05
const ANIMATED := ["trade", "masonry", "siegecraft", "muster-discipline", "muster-command", "advanced-synthetication"]

## The same gate the unit and crew layers use: OS preference plus the slow-device latch.
var _gate := ScoutMotionGate.new()
var _batch: BldBatch
## "tech" -> Array of group numbers, from the baked tracks.
var _groups := {}
## "<afc tile>:<socket>" -> [socket transform in the world, tech, time offset ms].
var _live := {}
## "<tech>|<group>" -> [period ms, PackedFloat32Array of the samples].
var _tracks := {}
var _clock := 0.0


func _init(into: BldBatch) -> void:
	_batch = into
	for key: String in BldxModTracks.TRACKS:
		var parts := key.split("|")
		if not _groups.has(parts[0]):
			_groups[parts[0]] = []
		(_groups[parts[0]] as Array).append(int(parts[1]))
		var track: Array = BldxModTracks.TRACKS[key]
		_tracks[key] = [float(track[0]), PackedFloat32Array(track[1])]
	set_process(false)


## The module's glb: the static bake when its moving parts are drawn
## separately, else the plain baked module.
func model_for(tech: String) -> String:
	if _groups.has(tech) and _batch.has("bldx-mod-%s-static" % tech):
		return "bldx-mod-%s-static" % tech
	return BldAfc.module_model(tech)


## Called with the AFC's docked modules each time its tile is redrawn.
func sync(index: int, placed: Variant, modules: Array) -> void:
	for k in BldAfc.SOCKET_COUNT:
		var key := "%d:%d" % [index, k]
		var tech := String(modules[k]) if placed is Transform3D and k < modules.size() else ""
		if tech == "" or not _groups.has(tech) or not _batch.has("bldx-mod-%s-static" % tech):
			_clear(key)
			continue
		var at: Transform3D = (placed as Transform3D) * BldAfc.socket(k)
		_live[key] = [at, tech, float((index * 977 + k * 331) % 1000) / 1000.0]
		for group: int in _groups[tech]:
			_batch.put("bldxm:%s:%d" % [key, group], "bldx-mod-%s-m%d" % [tech, group], at)
	set_process(not _live.is_empty() and _gate.should_animate())


func _clear(key: String) -> void:
	if not _live.has(key):
		return
	var tech: String = _live[key][1]
	for group: int in _groups[tech]:
		_batch.put("bldxm:%s:%d" % [key, group], "")
	_live.erase(key)


func _process(delta: float) -> void:
	_gate.record_frame(Time.get_ticks_msec())
	_clock += delta
	if _clock < STEP:
		return
	_clock = 0.0
	if not _gate.should_animate():  # OS reduced motion, or the slow-device latch: stand still
		set_process(false)
		return
	var now := float(Time.get_ticks_msec())
	for key: String in _live:
		var entry: Array = _live[key]
		for group: int in _groups[entry[1]]:
			var track: Array = _tracks["%s|%d" % [entry[1], group]]
			var at := float(track[0])
			var local := fposmod(now + float(entry[2]) * at, at) / at * BldxModTracks.SAMPLES
			_batch.put("bldxm:%s:%d" % [key, group], "bldx-mod-%s-m%d" % [entry[1], group], (entry[0] as Transform3D) * sample(track[1], local))


## The track's transform at `position` samples along it, wrapping at the period.
static func sample(track: PackedFloat32Array, position: float) -> Transform3D:
	var i := int(floor(position)) % BldxModTracks.SAMPLES
	var j := (i + 1) % BldxModTracks.SAMPLES
	var f: float = position - floor(position)
	var a := _read(track, i)
	var b := _read(track, j)
	var q := (a[1] as Quaternion).slerp(b[1], f)
	var s: Vector3 = (a[2] as Vector3).lerp(b[2], f)
	return Transform3D(Basis(q) * Basis.from_scale(s), (a[0] as Vector3).lerp(b[0], f))


static func _read(track: PackedFloat32Array, i: int) -> Array:
	var o := i * 10
	return [Vector3(track[o], track[o + 1], track[o + 2]), Quaternion(track[o + 3], track[o + 4], track[o + 5], track[o + 6]), Vector3(track[o + 7], track[o + 8], track[o + 9])]
