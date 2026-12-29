class_name OrdersSelectConfirm
extends Node
## The confirm card (T6): "Abandon this tile?", "Remove <structure>?",
## "Attack on the way?" and "Ends outside your reach"
## (client-break-pact-sheet.ts, class effort-confirm-card break-pact-card;
## copy from client-abandon-territory-confirm.ts,
## client-remove-structure-confirm.ts, client-waypoint-attack-confirm.ts and
## client-waypoint-reach-confirm.ts). Nothing is sent before Confirm.

const K := preload("res://scripts/orders_select_kit.gd")
const STRUCTURE_REMOVAL_MS := 30000.0

var select: OrdersSelect
var session: LiveSession
var world: WorldData
var _card := K.card()
var _body := HudKit.column(12)
var _go := Callable()
var _back := Callable()


func setup(hub: OrdersSelect) -> void:
	select = hub
	session = hub.session
	world = hub.world
	_card.visible = false
	_card.z_index = 60
	_card.add_child(_body)
	hub.hud.add_child(_card)
	hub.hud.blockers.append(_card)
	_card.get_viewport().size_changed.connect(_place)


func open() -> bool:
	return _card.visible


func close() -> void:
	_card.visible = false
	_go = Callable()
	_back = Callable()


func escape() -> bool:
	if not _card.visible:
		return false
	cancel()
	return true


func cancel() -> void:
	var back := _back
	close()
	if back.is_valid():
		back.call()


## Presses the gold button (also the test step `yes`).
func press() -> void:
	var go := _go
	if not _card.visible or not go.is_valid():
		return
	close()
	go.call()


func show_card(title: String, subtitle: String, consequences: Array, confirm_label: String, on_confirm: Callable, on_cancel := Callable(), danger := false) -> void:
	K.clear(_body)
	# The web closes the tile menu behind the card.
	select.hud.hide_tile()
	_go = on_confirm
	_back = on_cancel
	var head := HudKit.column(4)
	head.add_child(K.title(title))
	head.add_child(K.subtitle(subtitle))
	_body.add_child(head)
	var list := HudKit.column(0)
	list.add_child(K.bullets(consequences))
	list.add_child(K.gap(14))
	_body.add_child(list)
	_body.add_child(K.actions(cancel, confirm_label, press, danger))
	_card.visible = true
	_place.call_deferred()
	# Wrapped lines only know their height once the width is set.
	get_tree().create_timer(0.05).timeout.connect(_place)


## .break-pact-overlay: bottom right, 340 wide; edge to edge under 480px.
func _place() -> void:
	if not _card.visible:
		return
	var view := _card.get_viewport_rect().size
	var narrow := view.x <= 480.0
	var margin := 12.0 if narrow else 16.0
	var width := view.x - margin * 2.0 if narrow else minf(340.0, view.x - 32.0)
	_card.size = Vector2(width, 0)
	_card.reset_size()
	_card.size.x = width
	_card.position = Vector2(view.x - width - margin, view.y - _card.size.y - margin)


## confirmAbandonTerritory
func abandon(index: int) -> void:
	var state := session.tile(index)
	var town: Variant = state.get("town")
	var name := String(state.get("townName", town.get("name", "") if town is Dictionary else ""))
	var has_town := town is Dictionary
	var lines: Array = []
	if has_town:
		lines.append("You lose the town%s: its coin, manpower cap and build plots." % (" " + name if name != "" else ""))
	lines.append_array([
		"The tile goes neutral. Finished buildings go to whoever claims it next; Siege Batteries, Relay Beacons and unfinished builds are lost.",
		"Ground cut off from your empire by this can be lost with it.",
		"This can't be undone.",
	])
	show_card("Abandon %s?" % (name if name != "" else "this town") if has_town else "Abandon this tile?", "Gives up %s." % select.at(index), lines, "Abandon", func() -> void:
		session.tile_command("UNCAPTURE_TILE", index), Callable(), true)


## The structure REMOVE_STRUCTURE acts on, as [kind, label, removal ms]
## (removalTarget): our fort, Aether Tower, Siege Battery, then the
## economic structure.
func removal_target(state: Dictionary) -> Array:
	var me := session.self_id
	var actions: TileActions = select.orders.game.actions
	var cost := func(type: String) -> float:
		return STRUCTURE_REMOVAL_MS if float(actions.catalog.get(type, {}).get("spec", {}).get("cost", {}).get("manpower", 0)) > 0.0 else 0.0
	var fort: Variant = state.get("fort")
	if fort is Dictionary and String(fort.get("ownerId", "")) == me:
		var variant := String(fort.get("variant", "FORT"))
		return ["FORT", actions.structure_name(variant), cost.call(variant)]
	var tower: Variant = state.get("observatory")
	var wonder: Variant = state.get("naturalWonder")
	if tower is Dictionary and String(tower.get("ownerId", "")) == me and not (wonder is Dictionary and String(wonder.get("type", "")) == "WATCHTOWER_ENGINE"):
		return ["OBSERVATORY", "Aether Tower", cost.call("OBSERVATORY")]
	var siege: Variant = state.get("siegeBattery")
	if siege is Dictionary and String(siege.get("ownerId", "")) == me:
		return ["SIEGE_BATTERY", "Siege Battery", cost.call(String(siege.get("variant", "SIEGE_BATTERY")))]
	var works: Variant = state.get("economicStructure")
	if works is Dictionary and String(works.get("ownerId", "")) == me:
		return [String(works.get("type", "")), actions.structure_name(String(works.get("type", ""))), cost.call(String(works.get("type", "")))]
	return []


## The building of ours on the tile, or "": what a lost tile takes with it (MarchStakes).
func building_name(state: Dictionary) -> String:
	var target := removal_target(state)
	return "" if target.is_empty() else String(target[1])


## confirmRemoveStructure. False when nothing of ours stands there.
func remove(index: int) -> bool:
	var state := session.tile(index)
	var target := removal_target(state)
	if target.is_empty():
		return false
	var lines: Array = ["It stops working when removal starts and is gone %s later; with your build slots full, it waits in the queue." % ("instant" if float(target[2]) <= 0.0 else K.short_span(target[2]))]
	var works: Variant = state.get("economicStructure")
	if target[0] == "RECLAMATION_WORKS" and works is Dictionary and int(works.get("salvageLoadsShipped", 0)) > 0:
		lines.append("The salvage field is partly stripped, so removing it ruins the field for good.")
	if target[0] == "RELAY_BEACON":
		lines.append("Its reach goes with it.")
	lines.append("Building it again costs the full price.")
	show_card("Remove %s?" % target[1], "At %s." % select.at(index), lines, "Remove", func() -> void:
		# Only if the same structure still stands (the card can outlive it).
		var still := removal_target(session.tile(index))
		if not still.is_empty() and still[0] == target[0]:
			session.tile_command("REMOVE_STRUCTURE", index))
	return true


## Expand To asks before it fights or ends outside reach
## (client-waypoint-action-handlers.ts: attacks first, then reach).
func expand_to(index: int, proceed: Callable) -> void:
	var plan: Dictionary = select.orders.state.route.plan(index)
	var names: Array = []
	var attacks := int(plan.get("attackCount", 0))
	var manpower := int(plan.get("totalManpower", 0))
	for step: Dictionary in plan.get("steps", []):
		if String(step["action"]) != "ATTACK":
			continue
		var owner := String(session.tile(int(step["target"])).get("ownerId", ""))
		var name := "Insurgents" if owner.begins_with("barbarian-") else session.name_of(owner)
		if name == "":
			name = "another empire"
		if name not in names:
			names.append(name)
	var reach_step := func() -> void:
		if select.rows.in_reach(index) or select.rows.ignores_reach(session.tile(index)):
			proceed.call(plan)
		else:
			show_card("Ends outside your reach", "Can't garrison it.", ["Lost if its supply route is cut.", "Relay Beacons extend your reach."], "Expand anyway", proceed.bind(plan))
	if attacks <= 0:
		reach_step.call()
		return
	var joined := String(names[0]) if names.size() <= 1 else "%s and %s" % [", ".join(PackedStringArray(names.slice(0, -1))), names[-1]]
	show_card("Attack on the way?", "The way there goes through land held by %s." % joined, [
		"%s on the way, up to %d manpower in all." % ["1 attack" if attacks == 1 else "%d attacks" % attacks, manpower],
		"A muster flag is raised to fund them if none is near.",
		"Attacks can fail.",
	], "Expand and attack", reach_step)
