class_name BldForts
extends RefCounted
## Forts on the map (row M60; client-map-3d-fort-overlay.ts with
## client-map-3d-fortification-instances.ts): four walls and four corner
## towers per tier in the tier's stone, wood or metal; every wall facing a
## standing fort of the same owner is left open so a block of forts reads as
## one fortification (fortificationOpeningForTile). A fort being built or
## removed rises or falls in CONSTRUCTION_PHASES height bands (M34, the
## construction window of client-construction-phase.ts); an upgrade keeps the
## standing tier at full height. A fort captured with its tile stands breached
## while the capture hold lasts (M56; BldFortBreach). Plain boxes as on the
## web, one MultiMesh per piece and tier (BldBatch).

const TILE_HALF := 0.46
const WALL_LENGTH := 0.86
const WALL_THICKNESS := 0.08
const WALL_HEIGHT := 0.42
const WALL_OFFSET := TILE_HALF - WALL_THICKNESS * 0.5
const TOWER_SIDE := 0.16
const TOWER_HEIGHT := 0.58
const TOWER_OFFSET := TILE_HALF - TOWER_SIDE * 0.5
const PHASES := 4
const FALLBACK_DURATION_MS := 300000.0
const DIMS := {"wall_length": WALL_LENGTH, "wall_height": WALL_HEIGHT, "wall_thickness": WALL_THICKNESS, "wall_offset": WALL_OFFSET, "tower_side": TOWER_SIDE, "tower_height": TOWER_HEIGHT, "tower_offset": TOWER_OFFSET}
## Tier -> [wall colour, tower colour, wall roughness, tower roughness, metalness].
const TIERS := {
	"FORT": ["#aea99c", "#b8b3a4", 0.92, 0.88, 0.0],
	"PALISADE": ["#8a6a47", "#9a7a55", 0.9, 0.88, 0.0],
	"TITANIUM_BASTION": ["#9aa7b3", "#b0bdc9", 0.45, 0.4, 0.72],
	"THUNDER_BASTION": ["#4e5864", "#5e6874", 0.4, 0.35, 0.82],
}
const SIDES := {"N": Vector2i(0, -1), "E": Vector2i(1, 0), "S": Vector2i(0, 1), "W": Vector2i(-1, 0)}
const CORNERS := [Vector2(-1, -1), Vector2(1, -1), Vector2(-1, 1), Vector2(1, 1)]
const MAX_PIECES := 48

var batch: BldBatch
var session: LiveSession
var world: WorldData
## Tile index -> wall-clock ms when it must be redrawn (next phase, end of capture hold).
var due := {}


func _init(into: BldBatch, live: LiveSession, world_data: WorldData) -> void:
	batch = into
	session = live
	world = world_data
	for tier: String in TIERS:
		var look: Array = TIERS[tier]
		var wall := _material(look[0], look[2], look[4])
		var tower := _material(look[1], look[3], look[4])
		batch.define("bld-fort-wall-x-" + tier, [[_box(Vector3(WALL_LENGTH, WALL_HEIGHT, WALL_THICKNESS), wall), Transform3D.IDENTITY]])
		batch.define("bld-fort-wall-z-" + tier, [[_box(Vector3(WALL_THICKNESS, WALL_HEIGHT, WALL_LENGTH), wall), Transform3D.IDENTITY]])
		batch.define("bld-fort-tower-" + tier, [[_box(Vector3(TOWER_SIDE, TOWER_HEIGHT, TOWER_SIDE), tower), Transform3D.IDENTITY]])
		batch.define("bld-fort-block-" + tier, [[_box(Vector3.ONE, wall), Transform3D.IDENTITY]])


static func _material(color: String, roughness: float, metallic: float) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.albedo_color = Color(color)
	material.roughness = roughness
	material.metallic = metallic
	return material


static func _box(size: Vector3, material: Material) -> BoxMesh:
	var mesh := BoxMesh.new()
	mesh.size = size
	mesh.material = material
	return mesh


## isFortDefending: standing, or mid-upgrade (the old tier still stands).
static func defending(fort: Variant) -> bool:
	return fort is Dictionary and (fort.get("status") == "active" or (fort.get("status") == "under_construction" and fort.get("upgradingFrom") != null))


static func tier(fort: Dictionary) -> String:
	var variant := String(fort.get("variant", "FORT"))
	if fort.get("status") == "active":
		variant = String(fort.get("variant", "FORT"))
	elif fort.get("status") == "under_construction" and fort.get("upgradingFrom") != null:
		variant = String(fort["upgradingFrom"])
	return variant if TIERS.has(variant) else "FORT"


## Open sides: walls toward a standing fort of the same owner.
func open_sides(index: int, fort: Dictionary) -> Array:
	var open: Array = []
	if not defending(fort):
		return open
	var owner := String(fort.get("ownerId", session.tile(index).get("ownerId", "")))
	var x := index % world.width
	var y := index / world.width
	for side: String in SIDES:
		var step: Vector2i = SIDES[side]
		var other: Dictionary = session.tile(world.index_of(posmod(x + step.x, world.width), posmod(y + step.y, world.height)))
		var neighbour: Variant = other.get("fort")
		if defending(neighbour) and String(neighbour.get("ownerId", other.get("ownerId", ""))) == owner:
			open.append(side)
	return open


## Bands standing (1..PHASES) while building or removing; PHASES otherwise.
func bands(index: int, fort: Dictionary, now: float) -> int:
	var status := String(fort.get("status", ""))
	if (status != "under_construction" and status != "removing") or fort.get("completesAt") == null or fort.get("upgradingFrom") != null:
		return PHASES
	var completes := float(fort["completesAt"])
	var started := float(fort["startedAt"]) if fort.get("startedAt") != null else completes - FALLBACK_DURATION_MS
	if completes <= started:
		return PHASES
	var at := float(fort["pausedAt"]) if status == "under_construction" and fort.get("pausedAt") != null else now
	var raw := (at - started) / (completes - started)
	var phase := mini(PHASES - 1, int(floor(clampf(raw, 0.0, 1.0) * PHASES)))
	if raw < 1.0 and fort.get("pausedAt") == null:
		due[index] = started + (phase + 1.0) / PHASES * (completes - started)
	return phase + 1 if status == "under_construction" else PHASES - phase


## Draws (or clears) the fort on `index`; returns true when one stands there.
func draw(index: int) -> bool:
	var state := session.tile(index)
	var fort: Variant = state.get("fort")
	due.erase(index)
	var key := "fort:%d:" % index
	if not (fort is Dictionary) or world.terrain[index] != WorldData.TERRAIN_LAND:
		for i in MAX_PIECES:
			batch.put(key + str(i), "")
		return false
	var now := session.now_ms()
	var kind := tier(fort)
	var x := index % world.width + 0.5
	var z := index / world.width + 0.5
	var origin := Vector3(x, maxf(world.height_at(x, z), 0.0), z)
	var height := float(bands(index, fort, now)) / PHASES
	var open := open_sides(index, fort)
	var breach := {}
	var hold := float(state.get("captureHoldUntil", 0.0)) if state.get("captureHoldUntil") != null else 0.0
	if height >= 1.0 and defending(fort) and String(state.get("ownershipState", "")) == "FRONTIER" and hold > now:
		var seed := int(index % world.width) * 73 + int(index / world.width) * 151 + int(hold) % 997
		breach = BldFortBreach.layout(DIMS, seed, open)
		due[index] = hold
	var n := 0
	for side: String in SIDES:
		if side in open:
			continue
		var along_x := side == "N" or side == "S"
		var model := ("bld-fort-wall-x-" if along_x else "bld-fort-wall-z-") + kind
		if breach.get("direction", "") == side:
			for stub: Array in breach["stubs"]:
				var scale := Vector3(stub[2] / WALL_LENGTH if along_x else 1.0, stub[3], 1.0 if along_x else stub[2] / WALL_LENGTH)
				batch.put(key + str(n), model, Transform3D(Basis.from_scale(scale), origin + Vector3(stub[0], WALL_HEIGHT * 0.5 * stub[3], stub[1])))
				n += 1
			continue
		var step: Vector2i = SIDES[side]
		batch.put(key + str(n), model, Transform3D(Basis.from_scale(Vector3(1, height, 1)), origin + Vector3(step.x * WALL_OFFSET, WALL_HEIGHT * 0.5 * height, step.y * WALL_OFFSET)))
		n += 1
	for c in 4:
		var corner: Vector2 = CORNERS[c]
		var fraction := height * (float(breach["stump"]) if not breach.is_empty() and int(breach["snapped_corner"]) == c else 1.0)
		batch.put(key + str(n), "bld-fort-tower-" + kind, Transform3D(Basis.from_scale(Vector3(1, fraction, 1)), origin + Vector3(corner.x * TOWER_OFFSET, TOWER_HEIGHT * 0.5 * fraction, corner.y * TOWER_OFFSET)))
		n += 1
	if not breach.is_empty():
		batch.put(key + str(n), "bld-fort-tower-" + kind, BldFortBreach.block_transform(breach["fallen_top"], origin))
		n += 1
		for block: Array in breach["blocks"]:
			if n >= MAX_PIECES:
				break
			batch.put(key + str(n), "bld-fort-block-" + kind, BldFortBreach.block_transform(block, origin))
			n += 1
	for i in range(n, MAX_PIECES):
		batch.put(key + str(i), "")
	return true
