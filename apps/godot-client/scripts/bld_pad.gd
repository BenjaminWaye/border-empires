class_name BldPad
extends RefCounted
## Row M59 (client-map-3d-afc-hill-cut.ts): an AFC cuts the hill domes round it
## to ground within 1.65 tiles and fades them back by 1.85 (smoothstep), purely
## visual. The pad centres live in WorldHills.pads, which both the GDScript hill
## height and the hill bake shader read; a new pad re-bakes the hill texture once
## (coalesced). Nothing else on the map changes.

static var _padded := {}
static var _rebake_queued := false


## Adds the AFC's pad when a hill lies within its fade radius; true when added.
static func level(host: Node, world: WorldData, index: int) -> bool:
	if world.hill_flags.is_empty() or _padded.has(index):
		return false
	_padded[index] = true
	var near := false
	for dy in range(-2, 3):
		for dx in range(-2, 3):
			var tile := WorldWrap.index(world, index % world.width + dx, index / world.width + dy)
			near = near or world.hill_flags[tile] & 1 != 0
	if not near or WorldHills.pads.size() >= WorldHills.MAX_PADS:
		return false
	WorldHills.pads.append(Vector2(index % world.width + 0.5, index / world.width + 0.5))
	if not _rebake_queued:
		_rebake_queued = true
		_rebake.call_deferred(host)
	return true


static func _rebake(host: Node) -> void:
	_rebake_queued = false
	var terrain: Terrain = host.terrain
	if terrain == null or terrain.material == null:
		return
	terrain._bake_hills()
