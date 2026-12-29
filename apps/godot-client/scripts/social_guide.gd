class_name SocialGuide
extends Node
## The new-House guide and the discovery tips, from the web client's
## client-tutorial-guide/* and client-discovery-tips/*. Steps are ticked from
## what the server reports (never by a "Next" button), tips are queued as
## their tiles come into view, and both are stored on the account with
## SET_HINT_STATE (guideStatus, guideSteps, guideSeasonId, dismissedHints,
## hintsMuted). The pan and zoom steps watch the map camera, as the web
## client's guide input signals do.

const CHAPTERS := {"look": "Explore", "foothold": "A foothold", "reach": "Your reach", "manpower": "Manpower", "charges": "House charges", "manifest": "Manifests", "afc": "AFC upgrade",
	"build": "Build", "diplomacy": "Diplomacy", "turn": "Your turn", "choice": "What next?", "contest": "First battle", "grow": "Grow your town"}
const PATH_TITLES := {"battle": "First battle", "grow": "Grow your town"}
const CHOICE_ID := "turn-path"
const CHARGES_ID := "charges-pick"
## The charges step's title by how far the keep choice has got (ChargeState.guide_stage).
const CHARGES_TITLES := {"undealt": "Your House's sealed charges arrive once your AFC has landed.", "choosing": "Pick 2 cards to keep, or close to keep the ones marked Kept",
	"picking": "Pick 2 cards to keep", "save": "Press Keep these 2", "away": "Go back to your House charges"}
## [id, chapter, title, why, path ("" for the shared run)].
const STEPS := [
	["look-pan", "look", "Drag the map to look around", "Towns, food and rivals are out there in the dark.", ""],
	["look-zoom", "look", "Zoom in and out (scroll or pinch)", "Zoom out to plan, zoom in to act.", ""],
	["look-explore", "look", "Tap unexplored ground, then Explore and Go", "Your drone is free. It shows towns, food and rivals.", ""],
	["foothold-take-town", "foothold", "Tap the marked town, then Expand To", "Expand To takes the land on the way to it.", ""],
	["foothold-take-food", "foothold", "Tap a marked food tile, then Expand To", "Expand To takes the land on the way to it.", ""],
	["reach-beacon", "reach", "Build a Relay Beacon on garrisoned land at your edge", "A beacon widens your reach and shows more of the map.", ""],
	["manpower-open", "manpower", "Tap your manpower gauge", "Manpower pays for taking land, garrisoning, building and attacking. It refills every 4 hours.", ""],
	[CHARGES_ID, "charges", "Open your sealed House charges", "Secret goals only you can see. Hold them when the season ends to earn Domain score.", ""],
	["manifest-open", "manifest", "Open Manifests", "Manifests unlock buildings. Only Relay Beacons work without one.", ""],
	["manifest-commission", "manifest", "Commission the Industrial Tooling Module", "It unlocks the Manufactory, which earns coin from your town.", ""],
	["afc-upgrade", "afc", "Open AFC and install the Founding Concession", "Your first three towns earn +50% coin and need 2 fewer food slots each.", ""],
	["build-food-slot", "build", "Tap a marked food tile, then Garrison", "Food only counts once garrisoned. Fish counts double.", ""],
	["build-first", "build", "Tap your marked town and build a Manufactory", "Build it on your town or right next to it. It earns coin.", ""],
	["diplomacy-truce", "diplomacy", "A rival House is near: open Diplomacy", "A truce stops a neighbour attacking you while you grow.", ""],
	["diplomacy-truce-made", "diplomacy", "Tap a rival House, pick Truce 12h, then send it", "AI Houses take this first truce for free.", ""],
	["diplomacy-alliance", "diplomacy", "Tap a rival House, then Swear fealty", "Swear fealty and they become your liege; demand it and you become theirs. Liege and sworn House can't attack each other.", ""],
	["turn-activity", "turn", "Open the Chronicle", "It reports what happened while you were away.", ""],
	[CHOICE_ID, "choice", "Pick how to finish the guide", "Fight Insurgents, or grow in peace. Try the other later.", ""],
	["camp-scout", "contest", "An Insurgent camp is near: tap the mark, then Go", "This flight is free. Insurgents are your first fight.", "battle"],
	["contest-muster", "contest", "Raise a muster flag on a marked border tile", "A flag gathers manpower so you can attack.", "battle"],
	["camp-odds", "contest", "Tap the marked camp to see your odds", "Win chance shows with the attack. Hills lower it; on defended ground, more manpower raises it.", "battle"],
	["contest-attack", "contest", "Tap a marked enemy tile, then Launch Attack", "Your flag's manpower pays for the attack. Win and the tile is yours.", "battle"],
	["camp-win", "contest", "Attack the marked camp again", "Take the camp tile and the rest of its land goes neutral.", "battle"],
	["turn-finish", "turn", "That's the basics.", "Manpower refills every 4 hours.", "battle"],
	["grow-expand", "grow", "Tap land inside your reach, then Expand To", "Expand To claims every tile on the way. Take 2 tiles or more.", "grow"],
	["grow-garrison", "grow", "Garrison the land around your town", "Garrisoned land around a town feeds it. Fed towns grow.", "grow"],
	["grow-farm", "grow", "Garrison land by your town for a Farm Plot", "A Farm Plot adds food. It costs manpower, no coin.", "grow"],
	["grow-watch", "grow", "Tap your town to see it grow toward City", "Fed towns grow while you're away. Cities earn more.", "grow"],
	["grow-finish", "grow", "That's the basics.", "Manpower refills every 4 hours.", "grow"],
]
const FINISH_IDS := ["turn-finish", "grow-finish"]
const PATH_MARKERS := {"battle": "path-battle", "grow": "path-grow"}

var state: SocialState
## Tip ids waiting to be read, oldest first.
var tips: Array = []
var _drone_out := false
var _panned := false
var _zoomed := false
var _camera_from: Variant = null
var _scanned := {}
var _seen := {}
var _clock := 0.0


func _ready() -> void:
	ChargeState.of(state.session)  # listening before the deal arrives
	state.session.raw.connect(func(type: String, body: Dictionary) -> void:
		if type == "SCOUT_DRONE" and body.get("flight") != null:
			_drone_out = true)
	state.session.tiles_changed.connect(_on_tiles)


func status() -> String:
	if String(state.hints.get("guideSeasonId", "")) != state.season_id():
		return "active"
	var stored := String(state.hints.get("guideStatus", ""))
	return stored if stored != "" else "active"


func done_ids() -> Array:
	if String(state.hints.get("guideSeasonId", "")) != state.season_id():
		return []
	var steps: Variant = state.hints.get("guideSteps")
	return steps if steps is Array else []


## The ending being followed: the one chosen last.
func path() -> String:
	var done := done_ids()
	for index: int in range(done.size() - 1, -1, -1):
		for key: String in PATH_MARKERS:
			if PATH_MARKERS[key] == done[index]:
				return key
	return ""


## The steps of this run: the shared ones, then the chosen ending.
func run() -> Array:
	var chosen := path()
	return STEPS.filter(func(step: Array) -> bool: return String(step[4]) == "" or String(step[4]) == chosen)


func _owns(types: Array) -> bool:
	# own_structures maps a tile index to the type of the working structure on it.
	for index: int in state.session.own_structures:
		if String(state.session.own_structures[index]) in types:
			return true
	return false


func _owns_any_building() -> bool:
	for index: int in state.session.own_structures:
		if String(state.session.own_structures[index]) != "RELAY_BEACON":
			return true
	return false


## What the server's state shows as done, by step id.
func _observed(id: String) -> bool:
	var session := state.session
	var player := session.player
	var techs: Array = player.get("techIds", []) if player.get("techIds") is Array else []
	var manifests := techs.size() - (1 if String(player.get("techRootId", "")) in techs else 0)
	var screen := String(state.screens.get("_name")) if state.screens != null else ""
	match id:
		"look-pan":
			return _panned
		"look-zoom":
			return _zoomed
		"look-explore":
			return _drone_out
		"foothold-take-town":
			return not session.own_towns.is_empty()
		"foothold-take-food":
			return _own_tile(func(tile: Dictionary) -> bool: return String(tile.get("resource", "")) in ["FARM", "FISH"])
		"reach-beacon":
			return _owns(["RELAY_BEACON"])
		"manpower-open":
			return HudPanelManpower.ever_opened
		CHARGES_ID:
			return charges_stage() == "settled"
		"manifest-open":
			return screen == "Manifest" or manifests > 0
		"manifest-commission":
			return manifests > 0 or _owns_any_building()
		"afc-upgrade":
			return "afc-exchequer-1" in (player.get("domainIds", []) as Array)
		"build-food-slot", "build-first":
			return _owns_any_building()
		"diplomacy-truce":
			return not state.met.is_empty() and screen in ["Diplomacy", "Deal", "Messages"]
		"diplomacy-truce-made":
			return not (session.social.get("activeTruces", []) as Array).is_empty()
		"diplomacy-alliance":
			return not state.met.is_empty() and (not state.allies().is_empty() or not (session.social.get("outgoingAllianceRequests", []) as Array).is_empty())
		"turn-activity":
			return screen == "Chronicle"
		"contest-muster":
			return _own_tile(func(tile: Dictionary) -> bool: return tile.get("muster") != null)
		"camp-odds", "contest-attack":
			return attack_ordered() != ""
		"grow-farm":
			return _owns(["FARM_PLOT"])
		"grow-expand":
			return path() == "grow" and SocialGuideMarks.reach_claimed(session)
	return false


func charges_stage() -> String:
	return ChargeState.of(state.session).guide_stage(state.screens != null and String(state.screens.get("_name")) == "Charges")


## The first step still to do; the charges step is passed over until the charges are dealt,
## and once they are settled (its tick is saved up to three seconds later).
func next_step() -> Array:
	var done := done_ids()
	var left := run().filter(func(step: Array) -> bool: return not (String(step[0]) in done))
	if left.size() > 1 and String(left[0][0]) == CHARGES_ID and charges_stage() in ["undealt", "settled"]:
		return left[1]
	return [] if left.is_empty() else left[0]


## The attack the player ordered: "fight" under way, "march" on its way there, or "" (guideAttackLaunched and
## camp.marching, client-tutorial-guide).
func attack_ordered() -> String:
	for action: Dictionary in state.session.actions.values():
		if String(action.get("type", "ATTACK")) == "ATTACK":
			return "fight"
	return "march" if _own_tile(func(tile: Dictionary) -> bool: return tile.get("muster") is Dictionary and _marches_on_camp(tile["muster"])) else ""


## A march on Insurgent land: one across neutral land or at a House is not the camp the step asks for.
func _marches_on_camp(muster: Dictionary) -> bool:
	var target := MarchTally.march_target(muster)
	if String(muster.get("mode", "")) != "MARCH" or target == MarchTally.NOWHERE:
		return false
	var world: WorldData = state.session.world
	return world != null and String(state.session.tile(world.index_of(target.x, target.y)).get("ownerId", "")).begins_with("barbarian")


## Whether we hold a tile that `test` accepts (a scan: only for a pending step).
func _own_tile(test: Callable) -> bool:
	for index: int in state.session.tiles:
		var tile: Dictionary = state.session.tiles[index]
		if String(tile.get("ownerId", "")) == state.session.self_id and test.call(tile):
			return true
	return false


## The map camera, to see the player drag and zoom (the web client's guide input signals).
func _watch_camera() -> void:
	var game: Variant = state.screens.get("game") if state.screens != null else null
	if game == null or game.host == null or game.host.rig == null:
		return
	var rig: StrategyCamera = game.host.rig
	if _camera_from == null:
		_camera_from = [rig.focus, rig.distance]
		return
	if not _panned and rig._moved > 8.0 and rig.focus.distance_to(_camera_from[0]) > 1.0:
		_panned = true
	if not _zoomed and absf(rig.distance - float(_camera_from[1])) > float(_camera_from[1]) * 0.08:
		_zoomed = true


func _process(delta: float) -> void:
	if not (_panned and _zoomed):
		_watch_camera()
	_clock += delta
	if _clock < 3.0 or state.session.init.is_empty() or status() != "active":
		return
	_clock = 0.0
	var done := done_ids().duplicate()
	var steps := run()
	var added := false
	for index: int in steps.size():
		var id := String(steps[index][0])
		if not (id in done) and _observed(id):
			done.append(id)
			added = true
	if added:
		_store("active", done)


func _store(next_status: String, steps: Array) -> void:
	state.hints["guideStatus"] = next_status
	state.hints["guideSteps"] = steps
	state.hints["guideSeasonId"] = state.season_id()
	state.set_hint_state({"guideStatus": next_status, "guideSteps": steps.slice(0, 64), "guideSeasonId": state.season_id()})
	state.touched()


## {kind: "step", step, chapter, title, why, done, total} / "complete" / "off".
func view() -> Dictionary:
	var current := status()
	var steps := run()
	var done := done_ids()
	if current == "dismissed":
		return {"kind": "off"}
	var count := 0
	for step: Array in steps:
		if String(step[0]) in done:
			count += 1
	var next := next_step()
	if current == "done" or next.is_empty():
		return {"kind": "complete", "total": steps.size()}
	var title := String(next[2])
	var why := String(next[3])
	if String(next[0]) == "diplomacy-truce-made":
		if not (state.session.social.get("truceRequests", []) as Array).is_empty():
			title = "A rival offers a truce: tap Accept"
		elif not (state.session.social.get("outgoingTruceRequests", []) as Array).is_empty():
			title = "Truce offered: waiting for their answer"
			why = "They answer in a moment."
	if String(next[0]) == CHARGES_ID:
		title = String(CHARGES_TITLES.get(charges_stage(), title))
	if String(next[0]) == "grow-farm":
		why = farm_plot_why(BuildCatalogState.new(state.session).manpower_cost("FARM_PLOT"), float(state.session.player.get("manpower", 0.0)), why)
	var scan := _scan(String(next[0]))
	if String(next[0]) == "camp-win" and String(scan["attack"]) != "":
		title = "Your troops are fighting for the camp" if String(scan["attack"]) == "fight" else "Your troops are marching to the camp"
	if String(next[0]) == "grow-expand" and not (scan["marks"] as Array).is_empty():
		title = "Tap the marked tile, then Expand To"
	title += String(scan["food"])
	var waiting := String(next[1]) == "diplomacy" and state.met.is_empty()
	return {"kind": "step", "id": String(next[0]), "chapter": String(CHAPTERS[next[1]]), "title": "Explore to find a rival House: this starts when you meet one." if waiting else title,
		"why": "" if waiting else why, "done": count, "total": steps.size(), "choice": String(next[0]) == CHOICE_ID, "finish": String(next[0]) in FINISH_IDS,
		"marks": [] if waiting else scan["marks"], "look_for": String(next[0]) in SocialGuideMarks.FOOD_STEPS}


## farmPlotWhy (tutorial-guide-farm-plot.ts): the price while the player can't pay it yet.
static func farm_plot_why(cost: int, have: float, affordable: String) -> String:
	return affordable if have >= cost else "Needs %d manpower. You have %d." % [cost, int(have)]


## The step's marked tiles and food count, rescanned at most every three seconds.
func _scan(id: String) -> Dictionary:
	var now := Time.get_ticks_msec()
	if String(_scanned.get("id", "")) != id or now - int(_scanned.get("at", 0)) > 3000:
		_scanned = {"id": id, "at": now, "marks": SocialGuideMarks.tiles(state.session, id), "food": SocialGuideMarks.food_progress(state.session, id),
			"attack": attack_ordered() if id == "camp-win" else ""}
	return _scanned


func skip(id: String) -> void:
	var done := done_ids().duplicate()
	if not (id in done):
		done.append(id)
	_store("done" if id in FINISH_IDS else "active", done)


func choose(next_path: String) -> void:
	var done := done_ids().duplicate()
	for id: String in [CHOICE_ID, PATH_MARKERS[next_path]]:
		if not (id in done):
			done.append(id)
	_store("active", done)


## "Close" on the Guide complete card.
func close_complete() -> void:
	_store("dismissed", done_ids())


func hide_guide() -> void:
	_store("dismissed", done_ids())


## After one ending is finished, the ending not yet tried (otherGuidePathOffer).
func other_path() -> String:
	var done := done_ids()
	if not FINISH_IDS.any(func(id: String) -> bool: return id in done):
		return ""
	for key: String in ["battle", "grow"]:
		if not (PATH_MARKERS[key] in done):
			return key
	return ""


func start_path(next_path: String) -> void:
	var done := done_ids().duplicate()
	done.erase(PATH_MARKERS[next_path])
	done.append(PATH_MARKERS[next_path])
	if not (CHOICE_ID in done):
		done.append(CHOICE_ID)
	_store("active", done)


func restart() -> void:
	_store("active", [])


# ---- discovery tips --------------------------------------------------------

func muted() -> bool:
	return bool(state.hints.get("hintsMuted", false))


func _dismissed() -> Array:
	var list: Variant = state.hints.get("dismissedHints")
	return list if list is Array else []


func tip(id: String) -> Dictionary:
	var entry: Variant = SocialState.data().get("tips", {}).get(id)
	return entry if entry is Dictionary else {}


## The tip a tile raises the first time it is seen (discoveryTipForTile).
func _tip_for(tile: Dictionary) -> String:
	var owner := String(tile.get("ownerId", ""))
	if tile.get("naturalWonder") is Dictionary:
		return String(tile["naturalWonder"].get("type", ""))
	if tile.get("town") != null:
		return "TOWN"
	if tile.get("dockId") != null:
		return "DOCK"
	if owner.begins_with("barbarian"):
		return "BARBARIAN"
	if tile.get("waystation") is Dictionary and not bool(tile["waystation"].get("activated", false)):
		return "WAYSTATION"
	match String(tile.get("resource", "")):
		"FARM", "FISH":
			return "FOOD"
		"TITANIUM":
			return "TITANIUM"
		"GEMS":
			return "CRYSTAL"
		"UMBRITE":
			return "UMBRITE"
	return ""


func _on_tiles(indices: PackedInt32Array) -> void:
	if muted():
		return
	var dismissed := _dismissed()
	for index: int in indices:
		var tile: Dictionary = state.session.tiles.get(index, {})
		var id := _tip_for(tile)
		if id == "" and tile.get("muster") != null and String(tile.get("ownerId", "")) == state.session.self_id:
			id = "FIRST_MUSTER"
		if id == "" or _seen.has(id) or id in dismissed or tip(id).is_empty():
			continue
		_seen[id] = index
		tips.append(id)
		state.touched()


func tip_tile(id: String) -> int:
	return int(_seen.get(id, -1))


func dismiss_tip(id: String, mute: bool) -> void:
	tips.erase(id)
	var dismissed := _dismissed().duplicate()
	if not (id in dismissed):
		dismissed.append(id)
	state.hints["dismissedHints"] = dismissed
	var fields := {"dismissedHints": dismissed}
	if mute:
		tips.clear()
		state.hints["hintsMuted"] = true
		fields["hintsMuted"] = true
	state.set_hint_state(fields)
	state.touched()


func set_muted(on: bool) -> void:
	state.hints["hintsMuted"] = on
	if on:
		tips.clear()
	state.set_hint_state({"hintsMuted": on})
	state.touched()
