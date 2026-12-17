class_name CombatMapTest
extends Node
## Test flag `--combat-map-test=<part>`: feeds the real server message shapes
## for the combat map layer around the logged-in player's home, then points
## the camera there. Client-side only (nothing is sent to the server except
## the March sheet's own ATTACK_PREVIEWs). Parts:
##   aftermath  TILE_DELTA_BATCH with war scars (cold and fresh), a razed Relay
##              Beacon and siege tower, a held captured fort, resource and dock
##   battle     TILE_DELTA carrying combatJson (one won, one lost) plus a held
##              tile for a garrison
##   march      COMBAT_START with transitEndsAt/musterOrigin, INSURGENT_MARCH
##              with a walk leg and a sail leg
##   arrow      opens the March sheet from home to an enemy tile
##   incursion  a rival pocket beside home (hatch + spiked front line, M46)
##   insignia   Insurgent FRONTIER tiles around home

var layer: CombatMapLayer
var part := ""


func _init(owner_layer: CombatMapLayer, which: String) -> void:
	layer = owner_layer
	part = which


func _ready() -> void:
	get_tree().create_timer(8.0).timeout.connect(_inject)


func _inject() -> void:
	var session := layer.session
	if session.home < 0 or session.self_id == "":
		get_tree().create_timer(1.0).timeout.connect(_inject)
		return
	var world := layer.world
	var hx := session.home % world.width
	var hy := session.home / world.width
	var now := session.now_ms()
	var me := session.self_id
	var tiles: Array = []
	var look := Vector3(hx + 0.5, 0.0, hy + 0.5)
	var zoom := 9.0
	var at := func(dx: int, dy: int) -> Vector2i: return Vector2i(posmod(hx + dx, world.width), posmod(hy + dy, world.height))
	var land := func(dx: int, dy: int) -> bool:
		var p: Vector2i = at.call(dx, dy)
		return layer.is_land(world.index_of(p.x, p.y))
	match part:
		"aftermath":
			var specs := [
				{"warScarLevel": 2, "warScarUntil": now + 20.0 * 3600000.0},
				{"warScarLevel": 5, "warScarUntil": now + 23.5 * 3600000.0},
				{"razedWreck": "RELAY_BEACON", "razedWreckUntil": now + 3600000.0},
				{"razedWreck": "SIEGE_TOWER", "razedWreckUntil": now + 3600000.0},
				{"ownerId": me, "ownershipState": "FRONTIER", "captureHoldUntil": now + 600000.0, "fortJson": JSON.stringify({"status": "active", "variant": "FORT"})},
				{"ownerId": me, "ownershipState": "FRONTIER", "captureHoldUntil": now + 600000.0, "resource": "FARM"},
			]
			var n := 0
			for dy in range(-3, 4):
				for dx in range(-3, 4):
					if n < specs.size() and (dx != 0 or dy != 0) and land.call(dx, dy) and (dx + dy) % 2 == 0:
						var p: Vector2i = at.call(dx, dy)
						var tile: Dictionary = specs[n].duplicate()
						tile["x"] = p.x
						tile["y"] = p.y
						tiles.append(tile)
						n += 1
			session.call("_on_message", "TILE_DELTA_BATCH", {"type": "TILE_DELTA_BATCH", "tiles": tiles})
		"battle":
			var a: Vector2i = at.call(2, 0)
			var b: Vector2i = at.call(-2, 1)
			var held: Vector2i = at.call(0, 2)
			session.call("_on_message", "TILE_DELTA", {"type": "TILE_DELTA", "updates": [
				{"x": a.x, "y": a.y, "ownerId": me, "ownershipState": "FRONTIER", "captureHoldUntil": now + 600000.0, "combatJson": JSON.stringify({"originX": a.x - 1, "originY": a.y, "attackerOwnerId": me, "defenderOwnerId": "barbarian-1", "attackerWon": true})},
				{"x": b.x, "y": b.y, "combatJson": JSON.stringify({"originX": b.x, "originY": b.y - 1, "attackerOwnerId": "barbarian-1", "defenderOwnerId": me, "attackerWon": false, "attackerGear": {"planetaryDefense": true}})},
				{"x": held.x, "y": held.y, "ownerId": me, "ownershipState": "FRONTIER", "captureHoldUntil": now + 600000.0},
			]})
		"sail":
			# A company whose muster flag lies across water: the route is one boat crossing.
			var from_sea: Vector2i = at.call(-3, -3)
			var to_land: Vector2i = at.call(2, 1)
			session.call("_on_message", "COMBAT_START", {"type": "COMBAT_START", "commandId": "test-sail", "actionType": "ATTACK", "origin": {"x": to_land.x, "y": to_land.y}, "target": {"x": to_land.x + 1, "y": to_land.y}, "resolvesAt": now + 910000.0, "transitEndsAt": now + 900000.0, "musterOrigin": {"x": from_sea.x, "y": from_sea.y}})
			look = Vector3(from_sea.x + 1.0, 0.0, from_sea.y + 1.0)
			zoom = 4.0
		"queued":
			for k in range(-2, 3):
				var p: Vector2i = at.call(k, 2)
				session.call("_on_message", "ACTION_ACCEPTED", {"type": "ACTION_ACCEPTED", "commandId": "test-queued-%d" % k, "actionType": "ATTACK", "origin": {"x": p.x, "y": p.y - 1}, "target": {"x": p.x, "y": p.y}, "resolvesAt": now + 600000.0})
			zoom = 6.0
		"supply":
			# A frontier arm of ours hanging off a settled tile by one cut tile, past our reach.
			var n := 0
			for dx in range(1, 12):
				if land.call(dx, -3):
					var p: Vector2i = at.call(dx, -3)
					tiles.append({"x": p.x, "y": p.y, "ownerId": me, "ownershipState": "FRONTIER"})
					n += 1
			session.call("_on_message", "TILE_DELTA_BATCH", {"type": "TILE_DELTA_BATCH", "tiles": tiles})
			var model := CombatMapSupplyModel.compute(session.tiles, me, session.reach, [], world.width, world.height)
			print("combat map test: supply frontier tiles ", n, " links ", model["links"].size(), " cuts ", model["cuts"])
			zoom = 8.0
			look = Vector3(hx + 5.0, 0.0, hy - 3.0)
		"march":
			zoom = 5.0
			look = Vector3(hx + 2.5, 0.0, hy + 1.5)
			var to: Vector2i = at.call(4, 2)
			session.call("_on_message", "COMBAT_START", {"type": "COMBAT_START", "commandId": "test-march", "actionType": "ATTACK", "origin": {"x": to.x, "y": to.y}, "target": {"x": to.x + 1, "y": to.y}, "resolvesAt": now + 910000.0, "transitEndsAt": now + 900000.0, "musterOrigin": {"x": hx, "y": hy + 3}})
			var camp: Vector2i = at.call(-4, -3)
			var mid: Vector2i = at.call(-1, -1)
			session.call("_on_message", "INSURGENT_MARCH", {"type": "INSURGENT_MARCH", "commandId": "test-insurgent", "actionType": "ATTACK", "campX": camp.x, "campY": camp.y, "fromX": hx, "fromY": hy - 1, "transitEndsAt": now + 900000.0, "resolvesAt": now + 903000.0, "marchMs": 900000.0,
				"legs": [{"kind": "WALK", "points": [[camp.x, camp.y], [camp.x + 1, camp.y + 1], [camp.x + 2, camp.y + 2], [mid.x, mid.y]]}, {"kind": "SAIL", "from": [mid.x, mid.y], "to": [hx, hy - 1]}], "legMs": [450000.0, 450000.0]})
		"arrow":
			# Rival tiles on the straight line from home to the target, and the server's own
			# ATTACK_PREVIEW_RESULT shapes for the sheet's march and for each tile on the way.
			var line: Array[int] = []
			for dx in range(2, 7):
				var p: Vector2i = at.call(dx, 0)
				line.append(world.index_of(p.x, p.y))
				tiles.append({"x": p.x, "y": p.y, "ownerId": "barbarian-1", "ownershipState": "SETTLED"})
			session.call("_on_message", "TILE_DELTA_BATCH", {"type": "TILE_DELTA_BATCH", "tiles": tiles})
			var target: int = line[line.size() - 1]
			layer.orders.open_march(session.home, target)
			get_tree().create_timer(2.0).timeout.connect(func() -> void:
				session.call("_on_message", "ATTACK_PREVIEW_RESULT", {"type": "ATTACK_PREVIEW_RESULT", "requestId": "march:%d" % target, "valid": true, "winChance": 0.64}))
			# The local server answers the arrow's own previews "invalid" for these made-up tiles;
			# keep the on-the-way odds pinned so the labels can be seen.
			var pin := Timer.new()
			pin.wait_time = 0.4
			pin.autostart = true
			pin.timeout.connect(func() -> void:
				var odds := [0.31, 0.45, 0.58, 0.8]
				for i in range(line.size() - 1):
					layer.arrow._odds[line[i]] = odds[i])
			add_child(pin)
			zoom = 6.0
			look = Vector3(hx + 4.0, 0.0, hy + 1.0)
		"incursion":
			# A rival pocket (settled, in our reach) beside our own land: the hatch and spiked front line.
			for dy in range(-1, 2):
				for dx in range(1, 3):
					if land.call(dx, dy):
						var p: Vector2i = at.call(dx, dy)
						tiles.append({"x": p.x, "y": p.y, "ownerId": "ai-2", "ownershipState": "SETTLED", "reachOwnerId": me})
			session.call("_on_message", "TILE_DELTA_BATCH", {"type": "TILE_DELTA_BATCH", "tiles": tiles})
			look = Vector3(hx + 2.0, 0.0, hy + 1.0)
			zoom = 7.0
		"insignia":
			for dy in range(-4, 5):
				for dx in range(3, 7):
					if land.call(dx, dy):
						var p: Vector2i = at.call(dx, dy)
						tiles.append({"x": p.x, "y": p.y, "ownerId": "barbarian-1", "ownershipState": "FRONTIER"})
			session.call("_on_message", "TILE_DELTA_BATCH", {"type": "TILE_DELTA_BATCH", "tiles": tiles})
	print("combat map test: injected ", part, " around ", hx, ",", hy)
	layer.orders.game.host.rig.jump_to(look, zoom, layer.orders.game.host.rig.yaw)
	if FlowGame.current != null and FlowGame.current.afc != null and FlowGame.current.afc.is_open:
		FlowGame.current.afc.close_dialog()  # player-1's AFC recovery popup would cover the map
	get_tree().create_timer(3.0).timeout.connect(func() -> void:
		var placed: Array = []
		for node: Node in layer.aftermath.get_children():
			if node.has_meta("model"):
				placed.append("%s@%s" % [node.get_meta("model"), (node as Node3D).position])
		print("combat map test: wrecks ", placed, " marks ", layer.aftermath._marks.multimesh.instance_count, " insignia ", layer.insignia._mesh.multimesh.instance_count, " marches ", layer.transit.marches.keys(), " squad nodes ", layer.transit.squads.get_child_count(), " boats ", layer.transit.boats.get_child_count(), " supply mesh ", layer.supply._mesh.mesh != null, " aabb ", (layer.supply._mesh.get_aabb() if layer.supply._mesh.mesh != null else AABB()), " queued ", layer.queued._mesh.multimesh.instance_count))
