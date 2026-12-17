class_name ForestLayersTest
extends RefCounted
## Regression: a live (/world-layers) world must put forest exactly where the
## web does. The fixture is a 20x20 window of the gateway's served layers at
## ai-3's home on seed 22, continents, worldgen v14; its `forest` list is
## where packages/shared isForestTileAt says forest grows. The served biome
## layer is the visual biome, which from v9 never says GRASS, so a GRASS-only
## check found no forest at all there.

const FIXTURE := "res://tests/fixtures/forest_layers_v14.json"


static func run(check: Callable) -> void:
	var meta: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(FIXTURE))
	var world := WorldData.from_layers(meta)
	check.call(world != null, "forest fixture decodes as /world-layers")
	if world == null:
		return
	var expected := {}
	for index in meta["forest"]:
		expected[int(index)] = true
	check.call(expected.size() > 40, "fixture window is mostly forest on the web")
	var wrong: Array[String] = []
	for index in world.width * world.height:
		if world.is_forest(index) != expected.has(index):
			wrong.append("%d,%d" % [196 + index % world.width, 23 + index / world.width])
	check.call(wrong.is_empty(), "live-layer forest matches the web's isForestTileAt (%d tiles differ: %s)" % [wrong.size(), ", ".join(wrong.slice(0, 8))])
