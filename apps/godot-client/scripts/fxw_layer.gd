class_name FxwLayer
extends Node
## Map layer rows M13-M21 (docs/web-ui-map.md 3b): watches the server's
## messages and starts the matching effect, as the web's tile-delta handler and
## fx queues do. Before a TILE_DELTA_BATCH merges it notes what each tile was
## (owner, ownership, town tier, capture shock); once the map has redrawn it
## compares: our tile taken -> battle flash (M21), SETTLED -> FRONTIER under
## one owner -> unsettle (M16), our town a tier up -> growth (M17), a fresh
## capture shock -> "-N pop" (M20). A new battle with an active siege
## structure of the attacker in aura range -> siege fire (M14).
## SKY_DOCK_BOMBARD_RESULT -> bombard (M13), SCORCH_MARKS -> scorch (M15),
## MUSTER_CAPTURED / MUSTER_LOST -> floating text (M20).
##
## --fxw-test=<bombard|siege|tower|dread|unsettle|town|flash|muster|shock|scorch>
## injects the real server message shape a few seconds after joining.

const AURA_RADIUS := 5  # OUTPOST_AURA_RADIUS (packages/shared/src/outpost-aura)
const AIM_MS := 3000.0  # SIEGE_AIM_DURATION_MS: one shot per tile in this window
const BOMBARD_FLASH := Color(1, 0.67, 0.27)
const BOMBARD_HOT := Color(1, 0.4, 0.13)

var game: LiveGame
var flash: FxwBattleFlash
var growth: FxwTownGrowth
var scorch: FxwScorchMarks
var floats: FxwFloatingText
## index -> what the tile was before the batch merged.
var _before := {}
var _shock_seen := {}
var _fired := {}
var _delivering := {}
static var _offsets: Array[Vector2i] = []


static func attach(live: LiveGame) -> FxwLayer:
	var layer := FxwLayer.new()
	layer.name = "FxwLayer"
	layer.game = live
	live.add_child(layer)
	layer.flash = FxwBattleFlash.new(live)
	live.add_child(layer.flash)
	layer.growth = FxwTownGrowth.new(live)
	live.add_child(layer.growth)
	layer.scorch = FxwScorchMarks.new(live)
	live.add_child(layer.scorch)
	layer.floats = FxwFloatingText.attach(live)
	live.session.raw.connect(layer._on_raw)
	live.session.tiles_changed.connect(layer._on_tiles_changed)  # after LiveGame's own redraw
	var test := String(live.host._args.get("fxw-test", ""))
	if test != "":
		if bool(live.session.get("_joined")):
			layer._test.call_deferred(test)
		else:
			live.session.joined.connect(func() -> void: layer._test(test), CONNECT_ONE_SHOT)
	return layer


func _kit() -> FxKit:
	if FxKit.current == null or not is_instance_valid(FxKit.current):
		FxKit.attach(game.sites)  # a Node3D at the world origin
	return FxKit.current


func _index(body: Dictionary) -> int:
	return game.world.index_of(int(body.get("x", 0)), int(body.get("y", 0)))


func _on_raw(type: String, body: Dictionary) -> void:
	match type:
		"TILE_DELTA_BATCH":
			for update: Variant in body.get("tiles", []):
				if update is Dictionary and update.has("x") and update.has("y"):
					_note(_index(update), update)
		"SKY_DOCK_BOMBARD_RESULT":
			_bombard(body)
		"SCORCH_MARKS":
			scorch.apply(body.get("marks"), game.session.now_ms())
		"MUSTER_CAPTURED", "MUSTER_LOST":
			floats.on_muster(type, body)
		"INIT":
			scorch.backfill()


func _note(index: int, update: Dictionary) -> void:
	var was := game.session.tile(index)
	if not _before.has(index):
		_before[index] = {"ownerId": String(was.get("ownerId", "")), "ownershipState": String(was.get("ownershipState", "")), "tier": FxwTownGrowth.tier_of(was), "shipped": _shipped(was)}
	_holo(index, was, update)
	var combat: Variant = update.get("combatJson")
	if combat is String and combat != "":
		var parsed: Variant = JSON.parse_string(combat)
		if parsed is Dictionary and parsed.get("attackerOwnerId") is String:
			_siege_fire(index, String(parsed["attackerOwnerId"]))


func _on_tiles_changed(_indices: PackedInt32Array) -> void:
	if _before.is_empty():
		return
	var me := game.session.self_id
	var before := _before
	_before = {}
	for index: int in before:
		var was: Dictionary = before[index]
		var now := game.session.tile(index)
		var owner := String(now.get("ownerId", ""))
		if was["ownerId"] == me and me != "" and owner != "" and owner != me:
			flash.lost(index)
		if was["ownershipState"] == "SETTLED" and String(now.get("ownershipState", "")) == "FRONTIER" and was["ownerId"] != "" and was["ownerId"] == owner:
			if game.host._args.has("fxw-test"):
				print("fxw unsettle at %d" % index)
			FxwUnsettle.play(_kit(), FxwMarks.anchor(game, index))
		var step := FxwTownGrowth.step(was, now, me)
		if not step.is_empty():
			growth.start(index, step[0], step[1])
			var town: Variant = now.get("town")
			var town_name := String(town.get("name", "")) if town is Dictionary else ""
			game.session.notice.emit(FxwTownGrowth.feed_line(town_name, step[1]), "info", index)
		_capture_shock(index, now)
		var shipped := _shipped(now)
		if int(was["shipped"]) >= 0 and shipped > int(was["shipped"]) and owner == me:
			_deliver(index)


## snapshotSalvageLoadsShipped: loads shipped from a known Reclamation Works, else -1.
static func _shipped(tile: Dictionary) -> int:
	var works: Variant = tile.get("economicStructure")
	if works is Dictionary and String(works.get("type", "")) == "RECLAMATION_WORKS":
		return int(works.get("salvageLoadsShipped", 0))
	return -1


## emitSalvageDeliveries: our Works shipped a load; one ship per Works at a time (at most two on screen).
func _deliver(index: int) -> void:
	var now := float(Time.get_ticks_msec())
	if now - float(_delivering.get(index, -FxwSalvageTimeline.TOTAL_MS)) < FxwSalvageTimeline.TOTAL_MS:
		return
	for key: int in _delivering.keys():
		if now - float(_delivering[key]) >= FxwSalvageTimeline.TOTAL_MS:
			_delivering.erase(key)
	if _delivering.size() >= 2:
		return
	_delivering[index] = now
	var w := game.world.width
	var h := game.world.height
	var me := game.session.self_id
	var marchers := FxwSalvageTimeline.targets(func(dx: int, dy: int) -> bool:
		return String(game.session.tile(posmod(index / w + dy, h) * w + posmod(index % w + dx, w)).get("ownerId", "")) == me)
	_kit().play(FxwSalvageDelivery.new(game, AmbientKit.owner_color(game.session, me), marchers), FxwMarks.anchor(game, index))


## detectWaystationOpenings: a dormant, seen rig the batch reports collected (before the merge clears it).
func _holo(index: int, was: Dictionary, update: Dictionary) -> void:
	var raw: Variant = update.get("waystationJson")
	var before: Variant = was.get("waystation")
	if not (raw is String) or raw == "" or not (before is Dictionary) or bool(before.get("activated", false)) or bool(was.get("fogged", false)):
		return
	var record: Variant = JSON.parse_string(raw)
	if not (record is Dictionary) or not bool(record.get("activated", false)):
		return
	var stamped: Variant = record.get("activatedAt")
	if (stamped is float or stamped is int) and game.session.now_ms() - float(stamped) > FxwHoloOpen.MAX_RECORD_AGE_MS:
		return  # a consumed site being re-sent
	var me := game.session.self_id
	var mine: bool = me != "" and String(record.get("activatedByPlayerId", "")) == me
	if game.host._args.has("fxw-test"):
		var cam := game.get_viewport().get_camera_3d()
		print("fxw holo opening at %d, screen %s" % [index, cam.unproject_position(FxwMarks.anchor(game, index, 0.0))])
	_kit().play(FxwHoloOpen.new(mine, float(index)), FxwMarks.anchor(game, index, 0.0))


## addTownCaptureShock: "-N pop" once per fresh shock.
func _capture_shock(index: int, state: Dictionary) -> void:
	var town: Variant = state.get("town")
	var until: Variant = town.get("captureShockUntil") if town is Dictionary else null
	if not (until is float or until is int) or float(until) <= game.session.now_ms():
		_shock_seen.erase(index)
		return
	if float(until) <= float(_shock_seen.get(index, 0.0)):
		return
	_shock_seen[index] = float(until)
	var before: Variant = town.get("populationBeforeCapture")
	var after: Variant = town.get("population")
	if (before is float or before is int) and (after is float or after is int) and float(before) > float(after):
		floats.spawn(index, "-%d pop" % maxi(1, roundi(float(before) - float(after))))


## handleSkyDockBombardResult: the strike and its feed line.
func _bombard(body: Dictionary) -> void:
	var index := _index(body)
	var tiles: Array = body.get("tiles", []) if body.get("tiles") is Array else []
	if not tiles.is_empty():
		var script := func(sim: FxParticleSim, rand: RandomNumberGenerator, density: float) -> Array:
			var marks: Array = []
			for t: Variant in tiles:
				if not (t is Dictionary):
					continue
				var x := float(t.get("dx", 0))
				var z := float(t.get("dy", 0))
				var at := FxwRecipeBombard.tile(sim, rand, x, z, String(t.get("outcome", "")) == "hit", density)
				marks.append({"kind": "flash", "x": x, "z": z, "atSec": at, "durationSec": 0.18, "radius": 0.42, "color": BOMBARD_FLASH, "alpha": 0.9})
				marks.append({"kind": "ring", "x": x, "z": z, "atSec": at, "durationSec": 0.6, "fromRadius": 0.38, "radius": 0.38 * 3.4, "color": BOMBARD_HOT, "alpha": 0.8})
			return marks
		_kit().play(FxScriptEffect.new(script), FxwMarks.anchor(game, index))
	var targetable := int(body.get("targetableTiles", 0))
	var hit := int(body.get("hitTiles", 0))
	var missed := int(body.get("missedTiles", 0))
	var line := "Bombardment found no enemy tiles in range."
	if targetable > 0 and missed == 0:
		line = "Bombardment hit all %d target tile%s." % [hit, "" if hit == 1 else "s"]
	elif targetable > 0:
		line = "Bombardment hit %d/%d tiles — %d missed (forts reduce hit chance)." % [hit, targetable, missed]
	game.session.notice.emit(line, "combat", index)


static func _range_offsets() -> Array[Vector2i]:
	if _offsets.is_empty():
		for dy in range(-AURA_RADIUS, AURA_RADIUS + 1):
			for dx in range(-AURA_RADIUS, AURA_RADIUS + 1):
				if dx != 0 or dy != 0:
					_offsets.append(Vector2i(dx, dy))
		_offsets.sort_custom(func(a: Vector2i, b: Vector2i) -> bool: return a.length_squared() < b.length_squared())
	return _offsets


## triggerSiegeBombardmentForNewBattle: the attacker's nearest active siege structure fires.
func _siege_fire(target: int, attacker: String) -> void:
	var now := float(Time.get_ticks_msec())
	if now - float(_fired.get(target, -AIM_MS)) < AIM_MS:
		return
	var w := game.world.width
	var h := game.world.height
	var tx := target % w
	var ty := target / w
	var source := -1
	if _boosts(target, attacker):
		source = target
	else:
		for o in _range_offsets():
			var i := posmod(ty + o.y, h) * w + posmod(tx + o.x, w)
			if _boosts(i, attacker):
				source = i
				break
	if source < 0:
		return
	_fired[target] = now
	BldSites.aim(source, target)  # M61: the structure turns to its target
	for key: int in _fired.keys():
		if now - float(_fired[key]) >= AIM_MS:
			_fired.erase(key)
	var tier := String((game.session.tile(source)["siegeBattery"] as Dictionary).get("variant", "SIEGE_BATTERY"))
	var offset := WorldWrap.delta(Vector2(tx, ty), Vector2(source % w, source / w), Vector2(w, h))
	var at := FxwMarks.anchor(game, target)
	var rise := FxwMarks.anchor(game, source).y - at.y
	var script := func(sim: FxParticleSim, rand: RandomNumberGenerator, density: float) -> Array:
		return FxwRecipeSiege.fire(sim, rand, density, tier, true, offset, rise)
	_kit().play(FxScriptEffect.new(script), at)


func _boosts(index: int, attacker: String) -> bool:
	var tile := game.session.tile(index)
	var battery: Variant = tile.get("siegeBattery")
	return String(tile.get("ownerId", "")) == attacker and battery is Dictionary and String(battery.get("ownerId", "")) == attacker and String(battery.get("status", "")) == "active"


func _test(name_: String) -> void:
	await get_tree().create_timer(4.0).timeout
	FxwLayerTests.run(self, name_)
