class_name BldyRefinery
extends RefCounted
## M64 on the shared refinery rules: a working refinery shows the rig on every
## settled tile of its field that its owner holds (Umbrite rig, Mine, Crystal
## Mine), the bare deposit hidden under it (buildRefineryScene `refined`,
## client-map-3d-raw-resource-dispatch.ts). The status is the web's: the local
## evaluation of the owner's own tiles (bldy_refinery_view.gd), re-run for each
## refinery of ours near a changed tile, never a scan of the map. The scene's
## statuses (index -> status) also feed the supply lines (bldy_links.gd).

## Refinery type -> [field resource, model on each processed tile].
const REFINED := {"UMBRITE_REFINERY": ["UMBRITE", "bld-umbrite-rig"], "TITANIUM_REFINERY": ["TITANIUM", "bld-mine"], "CRYSTAL_REFINERY": ["GEMS", "bld-crystal-mine"]}
## A refinery is re-read for a change this far from it: reach + ring, twice (a rival's field and the land between).
const NEAR := 2 * (RefineryRules.REACH_LAND_TILES + RefineryRules.MAX_SUPPORT_RING_RADIUS)

var game: LiveGame
var batch: BldBatch
var view: BldyRefineryView
## Refinery tile -> its client status (own refineries only, working or not).
var statuses := {}
## Refinery tile -> [tiles showing the rig]; field tile -> refinery.
var _refined := {}
var _field_of := {}
## Fired with the refinery tile indexes whose status was just re-read.
signal changed(indices: Array)


func _init(live: LiveGame, parts: BldBatch) -> void:
	game = live
	batch = parts
	view = BldyRefineryView.new(live.session, live.world)


## Re-reads every refinery of ours a change in `indices` can touch.
func refresh(indices: Array) -> void:
	var session := game.session
	var world := game.world
	if session.own_works.is_empty() and statuses.is_empty():
		return
	view.reset()
	var dirty := {}
	for index: int in indices:
		if _field_of.has(index):
			dirty[_field_of[index]] = true
		if statuses.has(index):
			dirty[index] = true
	var size := Vector2(world.width, world.height)
	for refinery: int in session.own_works:
		if dirty.has(refinery) or not REFINED.has(String(session.own_works[refinery])):
			continue
		var at := Vector2(refinery % world.width, refinery / world.width)
		for index: int in indices:
			var step := WorldWrap.delta(at, Vector2(index % world.width, index / world.width), size)
			if absf(step.x) <= NEAR and absf(step.y) <= NEAR:
				dirty[refinery] = true
				break
	for refinery: int in dirty:
		_apply(refinery)
	if not dirty.is_empty():
		changed.emit(dirty.keys())


func _apply(refinery: int) -> void:
	var world := game.world
	var works: Variant = game.session.own_works.get(refinery)
	var status := {}
	if works != null and REFINED.has(String(works)):
		status = view.status(refinery)
	if status.is_empty():
		statuses.erase(refinery)
	else:
		statuses[refinery] = status
	var kind: Array = REFINED[String(status["type"])] if not status.is_empty() else []
	var rigs := {}
	var field := {}
	if not kind.is_empty() and status["working"]:
		for key: String in status["processedTileKeys"]:
			var parts := key.split(",")
			rigs[world.index_of(int(parts[0]), int(parts[1]))] = true
		for tile: Dictionary in status["fieldTiles"]:
			field[world.index_of(int(tile["x"]), int(tile["y"]))] = true
	var previous: Array = _refined.get(refinery, [{}, {}])
	for tile: int in previous[0]:
		if not field.has(tile):
			_field_of.erase(tile)
	for tile: int in previous[1]:
		if not rigs.has(tile):
			batch.put("urig:%d" % tile, "")
			BldDeposit.show_at(tile)
	for tile: int in field:
		_field_of[tile] = refinery
	for tile: int in rigs:
		var x := tile % world.width + 0.5
		var z := tile / world.width + 0.5
		batch.put("urig:%d" % tile, kind[1], Transform3D(Basis.IDENTITY, Vector3(x, maxf(world.height_at(x, z), 0.0), z)))
		BldDeposit.hide_at(game.host.props, world, tile)  # the rig stands in for the bare deposit
		if game.host.trees != null:
			game.host.trees.open_site(tile)
	if field.is_empty():
		_refined.erase(refinery)
	else:
		_refined[refinery] = [field, rigs]
