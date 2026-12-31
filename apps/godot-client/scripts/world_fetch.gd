class_name WorldFetch
extends Node
## Gets the map of the world a server is running: from this device's cache,
## else from the server's /world-layers, else from a map bundled with the app.

signal progress(text: String)

const TRIES := 12


## Resolves to a WorldData, or null with `failure` set.
var failure := ""


func fetch(ws_url: String, season: Dictionary) -> WorldData:
	var seed_value := int(season.get("worldSeed", 0))
	var style := String(season.get("mapStyle", "continents"))
	var version := int(season.get("worldgenVersion", 1))
	var cache := "user://worlds/world-%d-%s-v%d.json" % [seed_value, style, version]
	var cached_text := FileAccess.get_file_as_string(cache) if FileAccess.file_exists(cache) else ""
	# A map kept from before the server sent the building ground is fetched again, and used only if that fails.
	var older: WorldData = null
	if not cached_text.is_empty():
		var cached: Variant = JSON.parse_string(cached_text)
		if cached is Dictionary:
			var world := WorldData.from_layers(cached)
			if world != null and not world.site_ground.is_empty():
				return world
			older = world
	var base := ws_url.replace("wss://", "https://").replace("ws://", "http://")
	base = base.substr(0, base.find("/", base.find("://") + 3)) if base.find("/", base.find("://") + 3) >= 0 else base
	var url := "%s/world-layers?seed=%d&style=%s&version=%d" % [base, seed_value, style, version]
	for attempt in TRIES:
		progress.emit("Fetching the map...")
		var request := HTTPRequest.new()
		request.accept_gzip = true
		add_child(request)
		if request.request(url) != OK:
			request.queue_free()
			break
		var reply: Array = await request.request_completed
		request.queue_free()
		if reply[0] == HTTPRequest.RESULT_SUCCESS and reply[1] == 200:
			var text := (reply[3] as PackedByteArray).get_string_from_utf8()
			var parsed: Variant = JSON.parse_string(text) if not text.is_empty() else null
			var world: WorldData = WorldData.from_layers(parsed) if parsed is Dictionary and parsed.has("data") else null
			if world != null:
				DirAccess.make_dir_recursive_absolute("user://worlds")
				# Write beside, then rename: another run never reads a half-written cache.
				var partial := cache + ".part%d" % OS.get_process_id()
				var file := FileAccess.open(partial, FileAccess.WRITE)
				if file != null:
					file.store_string(text)
					file.close()
					DirAccess.rename_absolute(partial, cache)
				return world
			break
		# 429: the server is still preparing this map.
		if reply[0] != HTTPRequest.RESULT_SUCCESS or reply[1] != 429:
			break
		progress.emit("The server is preparing the map...")
		await get_tree().create_timer(3.0).timeout
	if older != null:
		return older
	var bundled := "res://data/world-%d-%s" % [seed_value, style]
	if FileAccess.file_exists(bundled + ".json"):
		var world := WorldData.load_from(bundled + ".json", bundled + ".bin.gz")
		world.forget_unseen()
		return world
	failure = "This server does not offer its map yet (seed %d, %s)." % [seed_value, style]
	return null
