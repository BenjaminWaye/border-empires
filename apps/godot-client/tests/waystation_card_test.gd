class_name WaystationCardTest
extends RefCounted
## The Waystation reward card: pictures first, words once pressed (owner, 2026-12-28).


static func run_live(tree: SceneTree, check: Callable) -> void:
	check.call(WaystationCard.reward({"grantedEffect": "TECH"}).is_empty(), "waystation: a grant that came to nothing has no card")
	var worn := []
	var card := WaystationCard.make({"x": 3, "y": 4, "grantedEffect": "GOLD", "grantedGold": 40})
	tree.root.add_child(card)
	card._shown_at -= FullscreenCard.ARRIVAL_GUARD_MS
	await tree.process_frame
	check.call(card._medals.size() == 1 and card._medals[0]._art.texture != null and not card._about.visible, "waystation: the coin is a picture, with no words")
	card.add_find({"cosmeticId": "flag-aether-circuit", "wear": func() -> void: worn.append(1)})
	check.call(card._medals.size() == 2 and card._medals[1]._art.texture != null, "waystation: a found standard joins as a second picture")
	card._medals[0].button.pressed.emit()
	card._medals[1].button.pressed.emit()
	check.call(card._about.visible and card._medals[1].open and not card._medals[0].open, "waystation: pressing a picture opens its details alone")
	card._medals[1].button.pressed.emit()
	check.call(not card._about.visible, "waystation: pressing it again closes them")
	card._medals[1].button.pressed.emit()
	# Review of #3432: the card stays up after Wear, and the button said nothing had happened.
	var wear: Button = card._about.find_children("*", "Button", true, false).filter(func(node: Button) -> bool: return node.text == "Wear")[0]
	wear.pressed.emit()
	check.call(worn == [1] and wear.text == "Wearing" and wear.disabled, "waystation: Wear puts the look on, and says so")
	_leaving_unread(tree, check)
	for id: String in WaystationCard.finds():
		check.call(WaystationCard.find_texture({"cosmeticId": id, "color": Color("b8322a")}) != null, "waystation: %s has a picture" % id)
	for file: String in WaystationCard.ART.values():
		check.call(HudKit.icon(file, 124).texture != null, "waystation: %s is there" % file)
	card.queue_free()


## Owner, 2026-12-29: Open on one of two finds lost the other for good.
static func _leaving_unread(tree: SceneTree, check: Callable) -> void:
	var left := []
	var opened := []
	var make := func(info: Dictionary) -> WaystationCard:
		var made := WaystationCard.make(info)
		made.left_unread.connect(func(looking: bool) -> void: left.append(looking))
		tree.root.add_child(made)
		made._shown_at -= FullscreenCard.ARRIVAL_GUARD_MS
		return made
	var find := {"cosmeticId": "flag-aether-circuit", "wear": func() -> void: pass}
	var tech := {"x": 3, "y": 4, "grantedEffect": "TECH", "grantedTechId": "custody", "grantedTechName": "Reserve Custody Cadre", "find": find,
		"view_tech": func(id: String) -> void: opened.append(id)}
	var card: WaystationCard = make.call(tech)
	card._medals[0].button.pressed.emit()
	card._press_action(card._medals[0])
	check.call(opened == ["custody"] and card._done and left == [false], "waystation: Open with the other find unread asks for the card back")
	var again: WaystationCard = make.call(tech)
	check.call(again._medals[1].open and again._about.visible, "waystation: it comes back open on the unread find")
	again._press_action(again._medals[0])
	check.call(again._done and left == [false], "waystation: with both read it stays closed")
	var town: WaystationCard = make.call({"x": 3, "y": 4, "grantedEffect": "VISION", "revealedTown": true, "find": find})
	town._medals[0].button.pressed.emit()
	town._press_action(town._medals[0])
	check.call(left == [false, true], "waystation: Go there gives a look at the map first")
	# The watch's own wiring: the card it makes asks the queue for its return.
	var queue := QueueStub.new()
	var watch := WaystationWatch.new(queue)
	var watched := watch._card({"x": 7, "y": 8, "grantedEffect": "TECH", "grantedTechId": "custody", "grantedTechName": "Reserve Custody Cadre", "find": find})
	tree.root.add_child(watched)
	watched._toggle(watched._medals[0])
	watched._press_action(watched._medals[0])
	check.call(queue.asked.size() == 1 and queue.asked[0][0] == "waystation-return:7,8", "waystation: the watch queues the card's return")
	if queue.asked.size() == 1:
		var back: WaystationCard = (queue.asked[0][1] as Callable).call()
		tree.root.add_child(back)
		check.call(back._medals[1].open, "waystation: the queued card opens on the unread find")
		back.queue_free()
	queue.free()


class QueueStub extends FullscreenCards:
	var asked := []

	func popup_blocked() -> bool:
		return false

	func enqueue(key: String, show: Callable) -> void:
		asked.append([key, show])
