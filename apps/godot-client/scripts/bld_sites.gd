class_name BldSites
extends Node
## Map-layer buildings, rows M57-M64 of docs/web-ui-map.md, on top of what
## LiveGame._draw_site places through Sites. `adjust` is its one hook, run on
## a tile's wanted models before they are crowded together:
##   - M60/M62: a fort is drawn here as walls ringing the tile (BldForts), so
##     a Relay Beacon or building inside it stands at full size in the middle
##     (stackedRelayBeaconForTile) instead of shrinking beside a fort model;
##   - M63: an Aether Tower switched off (observatory "inactive") swaps to its
##     dimmed bake (aetherTowerDisabled);
##   - M61: a Siege Battery turns to the nearest rival tile within 6
##     (siegeBatteryFacingRadiansForTile).
## After Sites has placed the tile (deferred), it docks the AFC's modules in
## their sockets (M58), draws the fort, and keeps the rig on every tile a
## working refinery processes (M64, bldy_refinery.gd). Work is per changed
## tile only; phase and capture-hold redraws are timed per tile.

const FACING_RADIUS := 6

static var current: BldSites
static var _facing_offsets: Array = []

var game: LiveGame
var batch := BldBatch.new()
var forts: BldForts
var aether: BldAether
var life: BldAfcLife
var mods: BldxModules
var cuts: BldxSites
var pods: BldxPods
var _pending := {}
## Siege structure tile -> [yaw, until ms] while it turns toward a battle (M61).
var _aim := {}
## Siege structure tile -> Vector2 offset while its gun kicks back (M61).
var _recoil := {}
## Relay Beacon tile -> wall-clock ms of its next construction band.
var beacon_due := {}
var _drain_queued := false
## M64: the rigs on a working refinery's field, from the shared rules (bldy_refinery.gd).
var refinery: BldyRefinery
var _clock := 0.0


static func attach(live: LiveGame) -> void:
	var node := BldSites.new()
	node.name = "BldSites"
	node.game = live
	current = node
	live.add_child(node)
	node.add_child(node.batch)
	node.batch.setup(live.world, live.sites.library)
	node.life = BldAfcLife.new(node.batch)
	node.add_child(node.life)
	node.mods = BldxModules.new(node.batch)  # M58: the modules' idle animations
	node.add_child(node.mods)
	node.cuts = BldxSites.new(live)  # M34: phase-gated structures under construction
	node.add_child(node.cuts)
	node.pods = BldxPods.new(live.session, live.world)  # M34: the AFC's parts pods
	node.add_child(node.pods)
	node.aether = BldAether.new(node.batch, live.session, live.world)
	node.add_child(node.aether)
	node.forts = BldForts.new(node.batch, live.session, live.world)
	node.refinery = BldyRefinery.new(live, node.batch)
	BldyLinks.attach(live, node.refinery)  # M56: district links, refinery supply lines and goods
	BldyAfcFinish.apply.call_deferred(live.sites.library)  # M57: the AFC's brushed-metal roughness and relief
	if live.host._args.has("bld-test"):
		var look := String(live.host._args.get("bld-test", ""))
		live.get_tree().create_timer(4.0).timeout.connect((BldxTest.inject if look in BldxTest.LOOKS else BldTest.inject).bind(live))


func _exit_tree() -> void:
	if current == self:
		current = null


## Hook from LiveGame._draw_site: adjusts the tile's wanted models in place.
static func adjust(index: int, state: Dictionary, wanted: Dictionary) -> void:
	if current == null:
		return
	current._pending[index] = true
	if not current._drain_queued:
		current._drain_queued = true
		current._drain.call_deferred()
	if state.has("afc") and current.game.host.trees != null:
		BldDeposit.hide_pad(current.game.host.props, current.game.world, index, 1.65)  # rocks and props under the pad
		BldPad.level(current.game.host, current.game.world, index)  # M59: hill domes under the footprint
		current.game.host.trees.clear_pad(index)  # forest under the AFC's footprint is cleared, as on the web
	if state.get("fort") is Dictionary and current.forts != null:
		wanted.erase("fort")
		if current.game.host.trees != null:
			current.game.host.trees.open_site(index)
	var works: Variant = state.get("economicStructure")
	if wanted.has("econ") and works is Dictionary and String(works.get("type", "")) == "RELAY_BEACON":
		current._beacon_bands(index, state, works, wanted["econ"])  # M34: the beacon goes up band by band
	if wanted.has("econ") and works is Dictionary and String(works.get("type", "")) == "MINE" and current.batch.has("bld-mine"):
		wanted["econ"][0] = "bld-crystal-mine" if current._resource(index) == "GEMS" else "bld-mine"  # M56: the web's Mine / Crystal Mine
	if wanted.has("econ") and FxWorldbreakerGun.hides(index):
		wanted["econ"][0] = ""  # the gun stands there in moving pieces while it fires; its place among the tile's models is kept
	var tower: Variant = state.get("observatory")
	if wanted.has("tower") and tower is Dictionary and String(tower.get("status", "")) == "inactive" and current.batch.has("bld-observatory-dim"):
		wanted["tower"][0] = "bld-observatory-dim"
	var siege: Variant = state.get("siegeBattery")
	if wanted.has("siege") and siege is Dictionary:
		var aimed: Variant = current._aim.get(index)  # M61: turned toward the battle it is firing on
		if aimed != null and float(aimed[1]) > Time.get_ticks_msec():
			wanted["siege"][1] = float(aimed[0])
			if current._recoil.has(index):
				wanted["siege"].append(current._recoil[index])
		elif String(siege.get("variant", "SIEGE_BATTERY")) == "SIEGE_BATTERY":
			wanted["siege"][1] = current._battery_facing(index, String(siege.get("ownerId", state.get("ownerId", ""))))
	current.cuts.adjust(index, state, wanted)  # M34: bands of a structure going up; tower and battery stand whole


## M61 (siegeAimAwareFacingRadiansForTile): the siege structure at `source` turns
## to the battle tile `target` for the aim window, then back. Called by FxwLayer
## when it plays the siege shot.
static func aim(source: int, target: int) -> void:
	if current == null:
		return
	var world := current.game.world
	var step := WorldWrap.delta(Vector2(source % world.width, source / world.width), Vector2(target % world.width, target / world.width), Vector2(world.width, world.height))
	if step == Vector2.ZERO:
		return
	current._aim[source] = [atan2(step.x, step.y), Time.get_ticks_msec() + FxwLayer.AIM_MS]
	current.game.session.tiles_changed.emit(PackedInt32Array([source]))
	current._kick(source, Vector2(sin(current._aim[source][0]), cos(current._aim[source][0])))
	current.game.get_tree().create_timer(FxwLayer.AIM_MS / 1000.0 + 0.1).timeout.connect(func() -> void:
		current._aim.erase(source)
		current.game.session.tiles_changed.emit(PackedInt32Array([source])))


func session_has_tower(index: int) -> bool:
	return game.session.tile(index).get("observatory") is Dictionary


## clientConstructionPhase for a Relay Beacon: bands standing (1..4) while it is
## built or removed, drawn as that fraction of its height (the model scales as a
## whole); the next band redraws the tile on schedule.
func _beacon_bands(index: int, state: Dictionary, works: Dictionary, entry: Array) -> void:
	beacon_due.erase(index)
	var status := String(works.get("status", ""))
	if status != "under_construction" and status != "removing":
		return
	var had_fort: bool = state.get("fort") is Dictionary
	var bands := forts.bands(index, works, game.session.now_ms())
	if forts.due.has(index) and not had_fort:
		beacon_due[index] = forts.due[index]
		forts.due.erase(index)
	entry[2] = float(bands) / BldForts.PHASES


## The gun kicks back along its barrel when the shot leaves (FIRE_DELAY 0.18 s)
## and eases home over 0.4 s; a Siege Battery only, a tower has no gun to kick.
func _kick(source: int, forward: Vector2) -> void:
	var siege: Variant = game.session.tile(source).get("siegeBattery")
	if not (siege is Dictionary and String(siege.get("variant", "SIEGE_BATTERY")) == "SIEGE_BATTERY") or ScoutMotionGate.prefers_reduced_motion():
		return
	await game.get_tree().create_timer(FxwRecipeSiege.FIRE_DELAY_SEC).timeout
	for step in 8:
		var fall := 1.0 - float(step) / 8.0
		_recoil[source] = -forward * 0.12 * fall * fall
		game.session.tiles_changed.emit(PackedInt32Array([source]))
		await game.get_tree().create_timer(0.05).timeout
	_recoil.erase(source)
	game.session.tiles_changed.emit(PackedInt32Array([source]))


func _drain() -> void:
	_drain_queued = false
	var indices := _pending.keys()
	_pending.clear()
	var forts_to_draw := {}
	for index: int in indices:
		_draw_modules(index)
		forts_to_draw[index] = true
		for step: Vector2i in BldForts.SIDES.values():
			var next := _step(index, step)
			if game.session.tile(next).get("fort") is Dictionary:
				forts_to_draw[next] = true
		if session_has_tower(index) or not aether._drawn.is_empty():
			aether.refresh(index)
	for index: int in forts_to_draw:
		forts.draw(index)
	refinery.refresh(indices)  # M64: re-read the refineries of ours a change reaches
	set_process(not forts.due.is_empty() or not beacon_due.is_empty())


func _process(delta: float) -> void:
	_clock += delta
	if _clock < 0.5:
		return
	_clock = 0.0
	var now := game.session.now_ms()
	for index: int in forts.due.keys():
		if float(forts.due[index]) <= now:
			forts.draw(index)
	for index: int in beacon_due.keys():
		if float(beacon_due[index]) <= now:
			beacon_due.erase(index)
			game.session.tiles_changed.emit(PackedInt32Array([index]))
	set_process(not forts.due.is_empty() or not beacon_due.is_empty())


## The AFC's docked modules, in socket order, on the AFC as Sites placed it.
func _draw_modules(index: int) -> void:
	var afc: Variant = game.session.tile(index).get("afc")
	var placed: Variant = game.sites._placed.get("afc", {}).get("afc:%d" % index)
	var modules: Array = afc.get("modules", []) if afc is Dictionary and afc.get("modules") is Array else []
	life.set_afc(index, placed)  # M57: the core breathes
	for k in BldAfc.SOCKET_COUNT:
		var model := mods.model_for(String(modules[k])) if placed is Transform3D and k < modules.size() else ""
		batch.put("afcm:%d:%d" % [index, k], model, (placed as Transform3D) * BldAfc.socket(k) if model != "" else Transform3D.IDENTITY)
	mods.sync(index, placed, modules)


## siegeBatteryFacingRadiansForTile: yaw toward the nearest tile owned by someone else.
func _battery_facing(index: int, owner: String) -> float:
	if owner == "":
		return 0.0
	if _facing_offsets.is_empty():
		for dy in range(-FACING_RADIUS, FACING_RADIUS + 1):
			for dx in range(-FACING_RADIUS, FACING_RADIUS + 1):
				if dx != 0 or dy != 0:
					_facing_offsets.append(Vector2i(dx, dy))
		_facing_offsets.sort_custom(func(a: Vector2i, b: Vector2i) -> bool: return a.length_squared() < b.length_squared())
	for offset: Vector2i in _facing_offsets:
		var other := String(game.session.tile(_step(index, offset)).get("ownerId", ""))
		if other != "" and other != owner:
			return atan2(offset.x, offset.y)
	return 0.0


func _step(index: int, step: Vector2i) -> int:
	var world := game.world
	return world.index_of(posmod(index % world.width + step.x, world.width), posmod(index / world.width + step.y, world.height))


func _resource(index: int) -> String:
	var given := String(game.session.tile(index).get("resource", ""))
	if given != "":
		return given
	var code: int = game.world.resource[index]
	return String(WorldData.RESOURCE_NAMES[code]).to_upper() if code < WorldData.RESOURCE_NAMES.size() else ""
