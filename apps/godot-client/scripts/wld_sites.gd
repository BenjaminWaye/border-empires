class_name WldSites
extends Node
## Map-layer sites the web's true-3D tile loop draws from server tile state
## (packages/client/src/client-map-3d/client-map-3d.ts):
##   - waystations, sealed under their orb or opened
##     (client-map-3d-waystation-overlay.ts);
##   - the frontier deposits' raw sites, hidden once their own building stands
##     on the tile (client-map-3d-resource-overlay.ts, network-resource-3d.ts).
## Models are the web factories baked by tools/export-models.mts and drawn
## through Sites (one MultiMesh per part). Remembered (fogged) tiles keep the
## site as last seen, standing still, as on the web.

## Frontier deposits and the building that replaces each raw site
## (packages/shared/src/resource-networks/resource-networks.ts).
const NETWORK_BUILDINGS := {"LUXURY_BIOTA": "CULTIVATION_ESTATE", "PRECURSOR_SALVAGE": "RECLAMATION_WORKS"}

var game: LiveGame


static func attach(live_game: LiveGame) -> WldSites:
	var node := WldSites.new()
	node.name = "WldSites"
	node.game = live_game
	live_game.add_child(node)
	live_game.session.tiles_changed.connect(node._on_tiles_changed)
	return node


func _on_tiles_changed(indices: PackedInt32Array) -> void:
	for index in indices:
		if index >= 0:
			draw(index)
	game.sites.flush()


func draw(index: int) -> void:
	var state: Dictionary = game.session.tiles.get(index, {})
	var land := game.world.terrain[index] == WorldData.TERRAIN_LAND
	var x := index % game.world.width
	var y := index / game.world.width
	var way: Variant = state.get("waystation")
	game.sites.put("way", index, ("waystation-open" if bool(way.get("activated", false)) else "waystation") if way is Dictionary and land else "")
	game.sites.put("deposit", index, network_site(state, x, y))
	if way is Dictionary and land and game.host.trees != null:
		game.host.trees.open_site(index)


## The raw-site model of a frontier deposit, or "" (none, or built over).
static func network_site(state: Dictionary, x: int, y: int) -> String:
	var resource := String(state.get("resource", ""))
	if not NETWORK_BUILDINGS.has(resource):
		return ""
	var built: Variant = state.get("economicStructure")
	if built is Dictionary and String(built.get("type", "")) == NETWORK_BUILDINGS[resource]:
		return ""
	return "%s-%d" % [resource.to_lower().replace("_", "-"), network_variant(x, y)]


## networkVariantForTile (client-resource-networks/network-variants.ts).
static func network_variant(x: int, y: int) -> int:
	var a := ((x + 1) * 374761393) & 0xFFFFFFFF
	var b := ((y + 1) * 668265263) & 0xFFFFFFFF
	return (a ^ b) % 3
