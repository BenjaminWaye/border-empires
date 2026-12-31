class_name FxCasts
extends Node
## Starts the map's cast effects the way the web does (client-map-3d-fx-cast-
## overlays.ts and the queues filled in client-action-flow.ts,
## client-crystal-targeting.ts, client-afc-tower-action.ts): every crystal and
## monument ability plays its bespoke 3D layer plus its physics recipe on the
## caster's own client right after the command is sent; survey pings come from
## SURVEY_SWEEP_RESULT; a Worldbreaker Shot plays for everyone, the caster too,
## from its SOVEREIGN_SIEGE_ENGINE_STRIKE_ANNOUNCEMENT (the charge at the
## engine, the shell at the target and the world shake, all on
## WorldbreakerTimeline); a module docking on one of our
## AFCs (TILE_DELTA_BATCH) plays the module delivery.
##
## Test flag: --fx-test=<names> (comma list, or "all") fires the casts at the
## camera's tile with the real command shapes (nothing is sent to the server),
## and injects the real SURVEY_SWEEP_RESULT / strike announcement / module
## TILE_DELTA_BATCH messages; --fx-shots=<dir> saves pictures during each
## (fx_casts_test.gd).

## Web: MARKER_RISE_ABOVE_HEIGHTFIELD.
const MARKER_RISE := 0.012
## Command type -> where its effect stands: "xy", "from", "to" or "selected" (the tile the player acted on).
const CASTS := {
	"AETHER_LANCE": "xy", "SURVEY_SWEEP": "xy", "SIPHON_TILE": "xy", "RETORT_RECAST": "xy",
	"REVEAL_EMPIRE": "selected", "REVEAL_EMPIRE_STATS": "selected",
	"IMPERIAL_EXCHANGE_LEVY": "from",
	"AEGIS_LOCK": "from", "ASTRAL_DOCK_LAUNCH": "from",
}

static var current: FxCasts

var game: LiveGame
var kit: FxKit
var _pings: FxSurveyPings
var _seen_strikes := {}
## Own AFC tile -> its docked modules last seen (snapshotAfcModules).
var _modules := {}


static func attach(live: LiveGame) -> FxCasts:
	var casts := FxCasts.new()
	casts.name = "FxCasts"
	casts.game = live
	casts.kit = FxKit.attach(live.sites)
	current = casts
	FxWorldbreakerGun.reset()
	live.add_child(casts)
	live.session.sent.connect(casts._on_sent)
	live.session.raw.connect(casts._on_raw)
	live.session.tiles_changed.connect(casts._on_tiles_changed)
	# INIT is not a delivery: forget what we knew so a reconnect replays nothing.
	live.session.joined.connect(func() -> void: casts._modules.clear())
	if live.host._args.has("fx-test"):
		FxCastsTest.attach(casts)
	return casts


func _exit_tree() -> void:
	if current == self:
		current = null


## World point at the centre of tile `index`, on the ground (the web's aetherBridgeTileSurfaceY + rise).
func ground_at(index: int) -> Vector3:
	var x := index % game.world.width + 0.5
	var z := index / game.world.width + 0.5
	return Vector3(x, maxf(game.world.height_at(x, z), 0.0) + MARKER_RISE, z)


func _index(x: Variant, y: Variant) -> int:
	if x == null or y == null:
		return -1
	return posmod(int(y), game.world.height) * game.world.width + posmod(int(x), game.world.width)


func _on_sent(type: String, fields: Dictionary) -> void:
	if not CASTS.has(type):
		return
	var index := -1
	match String(CASTS[type]):
		"xy":
			index = _index(fields.get("x"), fields.get("y"))
		"from":
			index = _index(fields.get("fromX"), fields.get("fromY"))
		"to":
			index = _index(fields.get("toX"), fields.get("toY"))
		"selected":
			index = int(game.host.selected)
	if index >= 0:
		cast(type, index, fields)


## Plays `type`'s cast effect at tile `index` (fields: the command's own, e.g. targetResource).
func cast(type: String, index: int, fields := {}) -> void:
	var at := ground_at(index)
	match type:
		"AETHER_LANCE":
			_both(FxCastAetherPurge.new(), Callable(FxRecipeAetherLance, "aether_lance_fx"), at)
		"SURVEY_SWEEP":
			_both(FxCastSurveySweep.new(), Callable(FxRecipeSurveySweep, "survey_sweep_fx"), at)
		"SIPHON_TILE":
			_both(FxCastSiphon.new(), Callable(FxRecipeSiphon, "siphon_fx"), at)
		"RETORT_RECAST":
			var target := String(fields.get("targetResource", "GEMS"))
			_both(FxCastRetort.new(target), Callable(FxRecipeRetortRecast, "retort_recast_fx").bind(target), at)
		"REVEAL_EMPIRE":
			_both(FxCastRevealEmpire.new(), Callable(FxRecipeRevealEmpire, "reveal_empire_fx"), at)
		"REVEAL_EMPIRE_STATS":
			_both(FxCastRevealStats.new(), Callable(FxRecipeRevealEmpireStats, "reveal_empire_stats_fx"), at)
		"SOVEREIGN_SIEGE_ENGINE_STRIKE":
			# No flat pulse: the blast is volume and real light, and lands on the timeline.
			_both(FxWorldbreakerLight.new(), Callable(FxRecipeSiegeStrike, "sovereign_siege_engine_strike_fx").bind(fields.get("from", Vector2.ZERO), bool(fields.get("arrives", false))), at)
		"SOVEREIGN_SIEGE_ENGINE_CHARGE":
			_fire_gun(index, at, fields)
		"IMPERIAL_EXCHANGE_LEVY":
			_both(FxCastMonumentPulse.new(FxCastMonumentPulse.LEVY_GOLD), Callable(FxRecipeExchangeLevy, "imperial_exchange_levy_fx"), at)
		"AEGIS_LOCK":
			_both(FxCastAegisField.new(), Callable(FxRecipeAegisLock, "aegis_lock_fx"), at)
		"ASTRAL_DOCK_LAUNCH":
			_both(FxCastRevealEmpire.new(), Callable(FxRecipeAstralLaunch, "astral_dock_launch_fx"), at)


func _both(layer: FxEffect, recipe: Callable, at: Vector3) -> void:
	kit.play(layer, at)
	kit.play(FxScriptEffect.new(recipe), at)


func _on_raw(type: String, body: Dictionary) -> void:
	if type == "SURVEY_SWEEP_RESULT" and body.get("pings") is Array:
		_add_pings(body["pings"])
		var found := FxSurveyPings.label(body["pings"])
		var center: Variant = body.get("center")
		if center is Dictionary and center.has("x") and center.has("y"):
			game.orders.battle.mark(_index(center["x"], center["y"]), found)
	elif type == "SOVEREIGN_SIEGE_ENGINE_STRIKE_ANNOUNCEMENT":
		var strike := String(body.get("strikeId", ""))
		if strike == "" or _seen_strikes.has(strike):
			return
		_seen_strikes[strike] = true
		var plays := strike_plays(body)
		var way := _strike_way(plays)
		for play: Array in plays:
			cast(String(play[0]), _index(play[1].x, play[1].y), way)
		kit.play(FxCameraShake.new(game.host.rig.camera), Vector3.ZERO)


## The Worldbreaker on `index` charging and firing at fields.to: the gun itself in motion, and its fire and smoke.
func _fire_gun(index: int, at: Vector3, fields: Dictionary) -> void:
	var shot := {}
	if fields.has("to"):
		shot = {"to": fields["to"], "arrives": fields["arrives"]}
		var placed: Variant = game.sites._placed.get(FxWorldbreakerGun.MODEL, {}).get("econ:%d" % index)
		if placed is Transform3D:
			# Beside another structure the engine stands smaller, off the tile's centre.
			var origin := (placed as Transform3D).origin
			var aside := Vector3(origin.x - at.x, 0.0, origin.z - at.z)
			at += aside
			shot["to"] -= aside
			shot["scale"] = (placed as Transform3D).basis.get_scale().x
			shot["still"] = not FxWorldbreakerGun.stands(game, index)
		kit.play(FxWorldbreakerGun.new(game, index, shot["to"], shot["arrives"]), at)
	kit.play(FxScriptEffect.new(Callable(FxRecipeSiegeCharge, "sovereign_siege_engine_charge_fx").bind(shot)), at)


## Between the gun and its target, the short way round the world: `to` the
## target's ground point from the gun's, `from` the level way back, `arrives`
## when the shell is drawn the whole way. Empty when the gun is not named.
func _strike_way(plays: Array) -> Dictionary:
	if plays.size() < 2:
		return {}
	var gun := _index(plays[0][1].x, plays[0][1].y)
	var target := _index(plays[1][1].x, plays[1][1].y)
	var step := WorldWrap.delta(Vector2(plays[0][1]), Vector2(plays[1][1]), Vector2(game.world.width, game.world.height))
	var to := Vector3(step.x, ground_at(target).y - ground_at(gun).y, step.y)
	return {"to": to, "from": -step, "arrives": bool(WorldbreakerGun.flight(to)["arc"]) and FxWorldbreakerGun.stands(game, gun)}


## What a strike announcement plays where: [cast, tile] pairs, the charge at
## the engine (sourceX/Y) and the shell at the target (targetX/Y), each only
## when the announcement names it.
static func strike_plays(body: Dictionary) -> Array:
	var out: Array = []
	var sx: Variant = body.get("sourceX")
	var sy: Variant = body.get("sourceY")
	if (sx is float or sx is int) and (sy is float or sy is int):
		out.append(["SOVEREIGN_SIEGE_ENGINE_CHARGE", Vector2i(int(sx), int(sy))])
	var tx := int(body.get("targetX", -1))
	var ty := int(body.get("targetY", -1))
	if tx >= 0 and ty >= 0:
		out.append(["SOVEREIGN_SIEGE_ENGINE_STRIKE", Vector2i(tx, ty)])
	return out


func _add_pings(list: Array) -> void:
	var now := FxKit.now_ms()
	if _pings == null or _pings.root == null:
		_pings = FxSurveyPings.new()
		kit.play(_pings, Vector3.ZERO)
	for ping: Variant in list:
		if not (ping is Dictionary) or not (ping.get("x") is float or ping.get("x") is int) or not (ping.get("y") is float or ping.get("y") is int):
			continue
		var kind := String(ping.get("kind", ""))
		if kind != "resource" and kind != "town":
			continue
		var index := _index(ping["x"], ping["y"])
		_pings.add(int(ping["x"]), int(ping["y"]), kind, ground_at(index).y, now)


## detectAfcModuleDeliveries: modules newly docked on our own AFCs, never on first sight.
func _on_tiles_changed(_indices: PackedInt32Array) -> void:
	var seen := {}
	for at: int in game.session.own_afcs:
		var afc: Variant = game.session.tile(at).get("afc")
		if not (afc is Dictionary) or String(afc.get("ownerId", "")) != game.session.self_id:
			continue
		seen[at] = true
		var modules: Array = afc.get("modules", []) if afc.get("modules") is Array else []
		var before: Variant = _modules.get(at)
		if before is Array:
			for k in modules.size():
				if not (modules[k] in before):
					var drop := FxModuleDelivery.new()
					drop.socket = _socket_offset(at, k)
					kit.play(drop, ground_at(at))
		_modules[at] = modules.duplicate()
	for at: int in _modules.keys():
		if not seen.has(at):
			_modules.erase(at)


## Socket k of the AFC on `at`, relative to its centre (x, z), through the pose bld_sites placed it with.
func _socket_offset(at: int, k: int) -> Vector3:
	var placed: Variant = game.sites._placed.get("afc", {}).get("afc:%d" % at) if game.get("sites") != null else null
	if k >= BldAfc.SOCKET_COUNT or not (placed is Transform3D):
		return Vector3.ZERO
	var local := (placed as Transform3D) * BldAfc.socket(k)
	var offset := local.origin - (placed as Transform3D).origin
	return Vector3(offset.x, 0.0, offset.z)
