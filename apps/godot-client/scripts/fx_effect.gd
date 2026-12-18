class_name FxEffect
extends RefCounted
## One one-shot map effect played by FxKit (see fx_kit.gd for the whole API).
## Subclasses build their parts under `root` in begin() and move them in
## update(); FxKit places `root` at the copy of `anchor` nearest the camera
## every frame (the world wraps), steps update() and, once `duration_ms` has
## passed (or update() returns false), hands every part back to its pools.

## World point the effect stands on (tile centre at ground height).
var anchor := Vector3.ZERO
## Clock the effect started on (Time.get_ticks_msec()).
var started_ms := 0.0
## How long the effect plays; it ends on its own after this.
var duration_ms := 1000.0
## Node the effect draws under (pooled by FxKit; empty until begin()).
var root: Node3D
var kit: FxKit


## Builds the effect's parts under `root` (kit.part(), kit.billboard(), ...).
func begin() -> void:
	pass


## Moves everything to where it is `age_ms` after the start; return false to end early.
func update(_age_ms: float, _now_ms: float) -> bool:
	return true


## Called once when the effect ends, before its parts go back to the pools.
func finish() -> void:
	pass
