class_name OrdersLaunch
extends Node
## "Launch Attack" on an enemy tile: the row on the tile panel, the effort
## sheet it opens (T10) with the battle screen over it (S12), and the hand-off
## to the muster attack gate. Ports launchAttacksWithEffort and its sheets in
## client-launch-attack-effort.ts, the odds and cost lines it shows
## (client-attack-preview-logic.ts winChanceAtCommit, client-attack-odds.ts,
## client-attack-cost-lines.ts, client-launch-tile-risk.ts,
## client-muster-fill-eta.ts) and the flag's "Cancel Attack on …" row
## (client-muster-tile-actions.ts).

const CERTAIN_WIN_CHANCE := 0.9995
const PREVIEW_KEEPALIVE_S := 2.5
## NEARBY_WAR_RADIUS / NEARBY_WAR_PAUSE_MS (1 h).
const NEARBY_WAR_RADIUS := 10
const FILL_WHILE_ATTACKABLE := "can be attacked while filling"

var orders: Orders
var session: LiveSession
var world: WorldData
var gate: OrdersAttackGate
## target index -> last ATTACK_PREVIEW_RESULT body (valid ones keep their odds).
var previews := {}
## The targets of the open sheet, kept fresh while it is up.
var _watched: Array = []
## Targets that had a launch tile when the sheet opened (launchLandWatch).
var _reachable: Array = []
## target index -> when its last preview was asked for (ms).
var _asked := {}
var _clock := 0.0


func setup(hub: Orders) -> void:
	orders = hub
	session = hub.session
	world = hub.world
	gate = hub.gate
	hub.add_child(self)
	session.attack_preview.connect(_on_preview)
	hub.effort.closed.connect(func(_confirmed: bool) -> void: _watched.clear())


## The tile panel: "Launch Attack" with the server's odds, and on a flag
## with attacks parked on it, "Cancel Attack on (x, y)".
func amend(index: int, rows: Array) -> Array:
	for row: Dictionary in rows:
		if row["id"] == "attack":
			row["label"] = "Launch Attack"
			if not bool(row["disabled"]):
				_request(index)
				row["detail"] = detail_for(index)
			elif String(row["reason"]) == "":  # a march's own reason (no land route, flags full) stays
				row["reason"] = TileActionAttack.NO_ORIGIN
	var parked := gate.parked_on(index)
	if parked.is_empty():
		return rows
	var spots := ", ".join(parked.map(func(entry: Dictionary) -> String: return orders.state.at(int(entry["target"]))))
	var cancel := {"id": "launch_cancel_parked", "label": "Cancel Attack on %s" % spots if parked.size() == 1 else "Cancel %d Queued Attacks" % parked.size(),
		"detail": "", "disabled": false, "reason": "", "group": "muster"}
	var at := rows.size()
	for i in rows.size():
		if rows[i]["id"] == "muster_clear":
			at = i
			break
	rows.insert(at, cancel)
	return rows


func run(index: int, id: String) -> bool:
	match id:
		"attack":
			start([index], "single", index, true)
		"launch_cancel_parked":
			gate.cancel_parked(index)
		_:
			return false
	return true


## attackPreviewDetailForTarget.
func detail_for(target: int) -> String:
	var body: Dictionary = previews.get(target, {})
	if body.is_empty():
		return "Calculating win chance..."
	if not bool(body.get("valid", false)):
		return "Attack %s" % String(body.get("reason", "")) if String(body.get("reason", "")) != "" else ""
	return "%d%% win chance" % int(round(float(body.get("winChance", 0)) * 100.0))


func origin_for(target: int) -> int:
	return orders.game.actions._own_neighbor(target)


## launchAttacksWithEffort. `targets` are tile indices; scope is "single",
## "bulk" or "region"; `battle` opens the battle screen over the sheet (the
## tile bar's Launch Attack, battleOnBarAction).
func start(targets: Array, scope: String, focus: int, battle: bool) -> void:
	var enemy: Array = targets.filter(_hostile)
	if enemy.is_empty():
		return
	orders.hud.hide_tile()
	var eligible: Array = enemy.filter(gate.effort_eligible)
	for target: int in enemy:
		_request(target)
	_watched = enemy
	_reachable = enemy.filter(func(target: int) -> bool: return origin_for(target) >= 0)
	var launch := func(effort := 1.0) -> void: _queue_and_report(enemy, effort)
	if eligible.is_empty():
		for target: int in enemy:
			gate.commits.erase(target)
		if not enemy.any(_may_fail):
			launch.call()
			return
		var only: bool = enemy.size() == 1
		_open_sheet(battle, focus, {
			"title": "Attack %s" % orders.state.at(enemy[0]) if only else _launch_title(scope, enemy.size()),
			"floor": 1, "cap": maxi(1, int(session.player.get("manpowerCap", 1))), "mode": "none", "confirm_label": "Attack",
			"describe": func(_c: int, _p: String) -> String: return _weakest_text(enemy, {}) if not only else _single_text(enemy[0]),
			"note": func(_c: int, _p: String) -> String: return _notes(enemy, {}),
			"on_confirm": func(_c: int, _p: String) -> void: launch.call(),
		})
		return
	if enemy.size() == 1:
		_open_sheet(battle, eligible[0], single_options(eligible[0], launch))
		return
	var mults := {"normal": 1.0, "extra": 1.5, "double": 2.0}
	var at_preset := func(preset: String) -> Dictionary:
		var out := {}
		for tile: int in eligible:
			out[tile] = int(ceil(gate.floor_for(tile) * float(mults.get(preset, 1.0))))
		return out
	var lowest: int = eligible.map(gate.floor_for).min()
	_open_sheet(battle, focus, {
		"title": _launch_title(scope, enemy.size()), "floor": lowest,
		"cap": maxi(lowest, int(session.player.get("manpowerCap", 0))), "mode": "presets", "confirm_label": "Attack",
		"describe": func(_c: int, p: String) -> String: return _weakest_text(enemy, at_preset.call(p)),
		"note": func(_c: int, p: String) -> String: return _notes(enemy, at_preset.call(p)),
		"on_confirm": func(_c: int, p: String) -> void:
			var chosen: Dictionary = at_preset.call(p)
			for tile: int in chosen:
				gate.set_commit(tile, int(chosen[tile]))
			launch.call(float(mults.get(p, 1.0))),
	})


## promptAttackEffortForTarget: one target gets the slider the March sheet has.
func single_options(tile: int, launch: Callable) -> Dictionary:
	var floor_mp := gate.floor_for(tile)
	return {
		"title": "Attack %s" % orders.state.at(tile), "floor": floor_mp,
		"cap": maxi(floor_mp, int(session.player.get("manpowerCap", 0))), "mode": "slider", "confirm_label": "Attack",
		"describe": func(c: int, _p: String) -> String: return _win_text(tile, c),
		"note": func(c: int, _p: String) -> String: return _notes([tile], {tile: c}, _integrity_line(tile)),
		"on_confirm": func(c: int, _p: String) -> void:
			gate.set_commit(tile, c)
			launch.call(),
	}


func _open_sheet(battle: bool, focus: int, options: Dictionary) -> void:
	var offer := SocialTruceOffers.attack_ends(session, _watched)
	if offer != "":
		options["subtitle"] = offer
	orders.effort.open(options)
	if battle:
		orders.battle_screen.open_preview(focus)


func _launch_title(scope: String, count: int) -> String:
	return "Attack region · %d tiles" % count if scope == "region" else "Attack %d tiles" % count


## queueAndReport: every target goes through the muster gate.
func _queue_and_report(enemy: Array, effort := 1.0) -> void:
	var sent: Array = []
	for target: int in enemy:
		var from := origin_for(target)
		if from < 0:
			continue
		gate.launch(from, target)
		sent.append(target)
	if not sent.is_empty():
		orders.region.follow(enemy, sent, effort)
		var skipped := enemy.size() - sent.size()
		gate._feed("Queued %d attacks%s." % [sent.size(), " (%d more once you reach them)" % skipped if skipped > 0 else ""], enemy[0])  # info: feed only
	else:
		session._note("Attack failed · No bordering origin tile or linked dock", "combat", enemy[0])


func _hostile(target: int) -> bool:
	var tile := session.tile(target)
	var owner := String(tile.get("ownerId", ""))
	if owner == "" or owner == session.self_id or owner in session.social.get("allies", []):
		return false
	if not world.is_land(target):
		return false
	for id: String in orders.state.captures:
		if int(orders.state.captures[id]["target"]) == target:
			return false
	return true


## attackMayFail: below near-certain odds, or a garrisoned tile with no odds yet.
func _may_fail(target: int) -> bool:
	var chance := base_chance(target)
	if chance < 0.0:
		return String(session.tile(target).get("ownershipState", "")) != "FRONTIER"
	return chance < CERTAIN_WIN_CHANCE


## The server preview's odds at the floor; -1 before it arrives.
func base_chance(target: int) -> float:
	var body: Dictionary = previews.get(target, {})
	if body.is_empty() or not bool(body.get("valid", false)) or not body.has("winChance"):
		return -1.0
	return float(body["winChance"])


## winChanceAtCommit: the effort scales the odds ratio by commit / floor.
func chance_at(target: int, commit: int) -> float:
	var base := base_chance(target)
	if base < 0.0 or not gate.effort_eligible(target):
		return base
	var scale := maxf(0.0, float(commit)) / float(maxi(1, gate.floor_for(target)))
	return apply_odds_scale(base, scale)


static func apply_odds_scale(chance: float, scale: float) -> float:
	if chance <= 0.0 or scale <= 0.0:
		return 0.0
	if chance >= 1.0:
		return 1.0
	var odds := chance / (1.0 - chance) * scale
	return odds / (1.0 + odds)


func _win_text(target: int, commit: int) -> String:
	var chance := chance_at(target, commit)
	return "Win %d%%" % int(round(chance * 100.0)) if chance >= 0.0 else ""


func _single_text(target: int) -> String:
	var chance := base_chance(target)
	return "Win %d%%" % int(round(chance * 100.0)) if chance >= 0.0 else "Calculating win chance..."


## weakestOddsText: "Lowest win 37% at (556, 301)".
func _weakest_text(targets: Array, commits: Dictionary) -> String:
	var weakest := _weakest(targets, commits)
	if weakest.is_empty():
		return "Calculating win chance..." if _pending(targets) > 0 else ""
	var at := "%d%% at %s" % [int(round(float(weakest["chance"]) * 100.0)), orders.state.at(int(weakest["tile"]))]
	var unknown := _pending(targets)
	if unknown > 0:
		return "%d %s not known yet · lowest win so far %s" % [unknown, "tile" if unknown == 1 else "tiles", at]
	return "Lowest win %s" % at


func _weakest(targets: Array, commits: Dictionary) -> Dictionary:
	var best := {}
	for target: int in targets:
		var chance := chance_at(target, int(commits.get(target, gate.floor_for(target))))
		if chance >= 0.0 and (best.is_empty() or chance < float(best["chance"])):
			best = {"tile": target, "chance": chance}
	return best


func _pending(targets: Array) -> int:
	return targets.filter(func(t: int) -> bool: return base_chance(t) < 0.0).size()


## integrityAfterCaptureLine for one target.
func _integrity_line(target: int) -> String:
	return MarchTruth.integrity_line(session.player, HudPanelIntegrityShape.new(session), [Vector2i(target % world.width, target / world.width)])


## attackSheetNotes: the price and whose reach the land is in, then warnings, then flag fill, what it holds and town growth.
func _notes(targets: Array, commits: Dictionary, integrity := "") -> String:
	var weakest := _weakest(targets, commits)
	var risky: int = int(weakest.get("tile", targets[0]))
	var commit := int(commits.get(risky, gate.floor_for(risky)))
	var strikes := targets.map(func(target: int) -> Dictionary: return {"target": target, "from": origin_for(target), "commit": int(commits.get(target, gate.floor_for(target)))})
	var lost := _lost_land_line()
	return AttackSheetNotes.compose(
		[_spend_line(targets, commits), AttackSheetNotes.reach_line(session, targets.map(session.tile))],
		[lost, _shortfall_line(targets, commits) if targets.size() > 1 else "", _risk_line(risky, float(weakest.get("chance", -1.0))) if lost == "" else "", AttackSheetNotes.drain_line(gate, session, world.width, strikes), integrity],
		[_fill_line(risky, commit), _holds_line(risky, commit), AttackSheetNotes.camp_line(session, targets), _growth_line(targets)])


## launchLandWatch: a counter-attack took the last tile this attack could start from.
func _lost_land_line() -> String:
	if _reachable.is_empty() or _reachable.any(func(target: int) -> bool: return origin_for(target) >= 0):
		return ""
	return "Out of reach: no land of yours left to attack from"


## attackShortfallLine: more than the pool and the flags hold together.
func _shortfall_line(targets: Array, commits: Dictionary) -> String:
	var need := 0
	for target: int in targets:
		need += maxi(0, int(commits.get(target, gate.floor_for(target))))
	var held := 0.0
	for flag: int in orders.state.own_flags():
		held += float(session.tile(flag).get("muster", {}).get("amount", 0))
	var on_hand := int(float(session.player.get("manpower", 0))) + int(held)
	if need <= on_hand:
		return ""
	return "%s %d MP · may stop short" % ["Pool and flags hold" if held >= 1.0 else "Pool holds", on_hand]


## attackSpendLine.
func _spend_line(targets: Array, commits: Dictionary) -> String:
	var on_win := 0.0
	var on_loss := 0.0
	var bound := false
	for target: int in targets:
		var commit := int(commits.get(target, gate.floor_for(target)))
		if commits.has(target):
			on_win += commit
			on_loss += commit
			continue
		var body: Dictionary = previews.get(target, {})
		var atk := float(body.get("atkEff", 1.0))
		var def := float(body.get("defEff", 1.0))
		on_win += maxf(10.0, commit * 0.16)
		if base_chance(target) >= CERTAIN_WIN_CHANCE:
			on_loss += maxf(10.0, commit * 0.16)
		elif body.has("atkEff"):
			on_loss += commit * minf(1.25, 0.6 + def / maxf(1.0, atk) * 0.35)
		else:
			on_loss += commit * 1.25
			bound = true
	var win := int(round(on_win))
	var loss := int(round(on_loss))
	if win <= 0 and loss <= 0:
		return ""
	if win == loss:
		return "Spends %d MP win or lose" % win
	return "Spends %d MP if won · %s%d if beaten back" % [win, "up to " if bound else "", loss]


## nearbyWarGrowthLine: own garrisoned towns within 10 of a fight.
func _growth_line(targets: Array) -> String:
	var found := {}
	for town: int in session.own_towns:
		for target: int in targets:
			var from := origin_for(target)
			for point: int in [target, from]:
				if point >= 0 and orders.state.march_distance(town, point) <= NEARBY_WAR_RADIUS and String(session.tile(town).get("ownershipState", "")) == "SETTLED":
					found[town] = true
	if found.is_empty():
		return ""
	return "May pause growth 1h in %s" % ("1 of your towns" if found.size() == 1 else "%d of your towns" % found.size())


## launchTileRiskNote.
func _risk_line(target: int, chance: float) -> String:
	if chance < 0.0 and String(session.tile(target).get("ownershipState", "")) == "FRONTIER":
		return ""
	if chance >= CERTAIN_WIN_CHANCE:
		return ""
	var from := origin_for(target)
	if from >= 0:
		return MarchStakes.attack_line(session.self_id, session.tile(from), orders.state.at(from), orders.select.confirm.building_name, session.now_ms())
	return "If beaten back, you lose the launch tile · a fort there prevents it"


## attackFlagFillNote.
func _fill_line(target: int, commit: int) -> String:
	var from := origin_for(target)
	if from < 0 or not gate.funded_near(from, commit).is_empty():
		return ""
	var flags := orders.state.own_flags().size()
	var reused := gate.owned_near(from, target)
	var shortfall := commit
	var base := MarchNotes.base_rate(float(session.player.get("manpowerCap", 0)), float(session.player.get("manpower", 0)))
	var rate := base / float(flags + 1)
	if not reused.is_empty():
		var muster: Dictionary = session.tile(int(reused["flag"])).get("muster", {})
		rate = MusterFill.attack_rate(muster, flags, base)
		shortfall = commit - gate.available_at(int(reused["flag"]))
	if shortfall <= 0:
		return ""
	var pool := float(session.player.get("manpower", 0))
	if rate <= 0.0 or pool < shortfall:
		return "Flag waits for manpower · %s" % FILL_WHILE_ATTACKABLE
	var minutes := int(ceil(shortfall / rate))
	var span := "<1m" if minutes < 1 else ("%dm" % minutes if minutes < 60 else ("%dh %dm" % [minutes / 60, minutes % 60] if minutes % 60 > 0 else "%dh" % (minutes / 60)))
	return "Flag fills in ~%s · %s" % [span, FILL_WHILE_ATTACKABLE]


## attackFlagHoldsNote: the flag the attack uses is a ready one near the launch tile, else the nearest that could fund it, else a new one.
func _holds_line(target: int, commit: int) -> String:
	var from := origin_for(target)
	if from < 0:
		return ""
	var used := gate.funded_near(from, commit)
	if used.is_empty():
		used = gate.owned_near(from, target)
	var muster: Dictionary = session.tile(int(used["flag"])).get("muster", {}) if not used.is_empty() else {}
	return MusterFill.holds_line(float(session.player.get("manpowerCap", 0)), muster, commit)


func _request(target: int) -> void:
	var from := origin_for(target)
	if from < 0 or session.now_ms() - float(_asked.get(target, -1.0e12)) < PREVIEW_KEEPALIVE_S * 1000.0 - 300.0:
		return
	_asked[target] = session.now_ms()
	session.send("ATTACK_PREVIEW", {"fromX": from % world.width, "fromY": from / world.width, "toX": target % world.width, "toY": target / world.width, "requestId": "launch:%d" % target})


func _on_preview(body: Dictionary) -> void:
	var id := String(body.get("requestId", ""))
	if not id.begins_with("launch:"):
		return
	var target := int(id.trim_prefix("launch:"))
	# Keep the last good odds while a refresh says otherwise only briefly.
	previews[target] = body
	if orders.effort.is_open():
		orders.effort.refresh()


## The attack preview keepalive while the sheet is open.
func _process(delta: float) -> void:
	if _watched.is_empty():
		return
	_clock += delta
	if _clock < PREVIEW_KEEPALIVE_S:
		return
	_clock = 0.0
	for target: int in _watched:
		_request(target)
