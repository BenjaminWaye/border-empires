class_name WldLayers
extends RefCounted
## Map layer rows M65-M79 of docs/web-ui-map.md that live play adds on top of
## LiveGame: watchtowers, waystations and frontier deposits (WldSites),
## harbour quays and slipways (WldHarbour), the selected town's support plots
## (WldTownSupport), and the remembered-land wash (WldFogWash). The Insurgent mark is
## CombatMapInsignia (combat helper).
##
## Test flag `--wld-inject=<kind>:x,y` feeds the real server tile shapes
## (TILE_DELTA_BATCH) for a site the local world does not have near the
## player: watchtower (dormant at x,y; lit and flaring at x+2,y), waystation
## (sealed at x,y) and fog (FOG on the known tiles within 5 of x,y); select
## sets the map selection to x,y without opening a panel (support plots);
## calm closes the House-recovery dialog so test shots see the map.


static func attach(game: LiveGame) -> void:
	WldSites.attach(game)
	WldHarbour.attach(game)
	WldTownSupport.attach(game)
	WldFogWash.attach(game)
	WldMonorail.attach(game)
	WldRelics.attach(game)
	if game.host._args.has("wld-inject"):
		game.get_tree().create_timer(14.0).timeout.connect(func() -> void: inject(game, String(game.host._args["wld-inject"])))


static func inject(game: LiveGame, spec: String) -> void:
	var session := game.session
	for item in spec.split(";"):
		var parts := item.split(":")
		var at := parts[1].split(",") if parts.size() > 1 else PackedStringArray(["0", "0"])
		var x := int(at[0])
		var y := int(at[1])
		var tiles: Array = []
		match parts[0]:
			"watchtower":
				tiles.append({"x": x, "y": y, "watchtowerJson": JSON.stringify({"activated": false})})
				tiles.append({"x": x + 2, "y": y, "watchtowerJson": JSON.stringify({"activated": true, "revealUntil": session.now_ms() + 120000.0})})
			"waystation":
				tiles.append({"x": x, "y": y, "waystationJson": JSON.stringify({"activated": false})})
			"roads":
				# Our own settled strip with a town at each end and a branch to a third:
				# the road network and its monorail line; x,y is the strip's west end (-1,-1: by home).
				if x < 0:
					x = session.home % game.world.width + 2
					y = session.home / game.world.width + 3
				for dx in 9:
					tiles.append(_own_tile(game, x + dx, y, "TOWN" if dx == 0 or dx == 8 else ""))
				for dy in range(1, 4):
					tiles.append(_own_tile(game, x + 4, y + dy, "CITY" if dy == 3 else ""))
			"look":
				# Camera to x,y (-1,-1: home + (6,4)); the distance follows as look:x,y:distance.
				if x < 0:
					x = session.home % game.world.width + 6
					y = session.home / game.world.width + 4
				game.host.rig.jump_to(Vector3(x + 0.5, 0, y + 0.5), float(parts[2]) if parts.size() > 2 else 8.0, 0.0)
				continue
			"dock":
				# A dock of ours on the first coast tile within 14 of home (the web draws the quay from `dockId`).
				var coast := _find(game, true)
				tiles.append({"x": coast.x, "y": coast.y, "dockId": "test-dock", "ownerId": session.self_id, "ownershipState": "SETTLED"})
				print("wld dock at %d,%d" % [coast.x, coast.y])
				game.host.rig.jump_to(Vector3(coast.x + 0.5, 0, coast.y + 0.5), 6.0, 0.0)
			"camp":
				var land := _find(game, false)
				tiles.append({"x": land.x, "y": land.y, "ownerId": "barbarian-1", "ownershipState": "SETTLED"})
				print("wld camp at %d,%d" % [land.x, land.y])
				game.host.rig.jump_to(Vector3(land.x + 0.5, 0, land.y + 0.5), 3.0, 0.0)
			"relic":
				# A relic site (relicVersion 1) on the first land tile near home: relic:0,0:TYPE:owned|garrisoned|depleted (M70).
				var site := _find(game, false)
				var wonder := {"type": parts[2] if parts.size() > 2 else "FOUNDRY_HEART", "relicVersion": 1, "remainingUses": 0 if parts.size() > 3 and parts[3] == "depleted" else 3}
				var tile := {"x": site.x, "y": site.y, "naturalWonderJson": JSON.stringify(wonder)}
				if parts.size() > 3 and parts[3] != "free":
					tile["ownerId"] = session.self_id
					tile["ownershipState"] = "SETTLED" if parts[3] != "owned" else "FRONTIER"
				if parts.size() > 3 and parts[3] == "free":
					tiles.append({"x": site.x, "y": site.y, "ownershipClearOnly": true})  # the tile near home is ours: free it first
				tiles.append(tile)
				print("wld relic at %d,%d" % [site.x, site.y])
				game.host.rig.jump_to(Vector3(site.x + 0.5, 0, site.y + 0.5), float(parts[4]) if parts.size() > 4 else 7.0, 0.0)
			"calm":
				if FlowGame.current != null and FlowGame.current.afc != null:
					FlowGame.current.afc._dismiss()
				continue
			"wall":
				# An aether wall of length 3 along the north edge of x,y (the shape of AETHER_WALL_UPDATE), 5 minutes left.
				if x < 0:
					x = session.home % game.world.width + 4
					y = session.home / game.world.width + 4
				session._on_message("AETHER_WALL_UPDATE", {"type": "AETHER_WALL_UPDATE", "walls": [{"wallId": "test-wall", "origin": {"x": x, "y": y}, "direction": "N", "length": 3, "endsAt": session.now_ms() + 300000.0}]})
				game.host.rig.jump_to(Vector3(x + 1.5, 0, y + 0.5), 4.0, 0.0)
				print("wld wall at %d,%d" % [x, y])
				continue
			"select":
				game.host.selected = WorldWrap.index(game.world, x, y)
				continue
			"fog":
				for dy in range(-5, 6):
					for dx in range(-5, 6):
						var index := WorldWrap.index(game.world, x + dx, y + dy)
						if session.tiles.has(index):
							tiles.append({"x": index % game.world.width, "y": index / game.world.width, "visibilityState": "FOG"})
		print("wld inject %s: %d tiles" % [parts[0], tiles.size()])
		session._on_message("TILE_DELTA_BATCH", {"type": "TILE_DELTA_BATCH", "tiles": tiles})


static func _calm(game: LiveGame) -> void:
	if FlowGame.current != null and FlowGame.current.afc != null:
		FlowGame.current.afc._dismiss()


## A settled tile of ours in the shape of a TILE_DELTA tile; a town when `tier` is set.
static func _own_tile(game: LiveGame, x: int, y: int, tier: String) -> Dictionary:
	var tile := {"x": x, "y": y, "ownerId": game.session.self_id, "ownershipState": "SETTLED"}
	if tier != "":
		tile["townJson"] = JSON.stringify({"populationTier": tier, "type": "MARKET", "name": "Test"})
	return tile


## The nearest LAND tile to home (x offset 5) that is a beach when `coast` is set, searching outward.
static func _find(game: LiveGame, coast: bool) -> Vector2i:
	var home := game.session.home
	var hx := home % game.world.width
	var hy := home / game.world.width
	for radius in range(2, 15):
		for dy in range(-radius, radius + 1):
			for dx in range(-radius, radius + 1):
				if maxi(absi(dx), absi(dy)) != radius or (not coast and dx < 5):
					continue
				var index := WorldWrap.index(game.world, hx + dx, hy + dy)
				if game.world.terrain[index] != WorldData.TERRAIN_LAND or game.session.tiles.get(index, {}).has("town"):
					continue
				if not coast:
					return Vector2i(hx + dx, hy + dy)
				for d in WldFishing.CARDINALS:
					var t := game.world.terrain[WorldWrap.index(game.world, hx + dx + d.x, hy + dy + d.y)]
					if t == WorldData.TERRAIN_SEA or t == WorldData.TERRAIN_COASTAL_SEA:
						return Vector2i(hx + dx, hy + dy)
	return Vector2i(hx, hy)
