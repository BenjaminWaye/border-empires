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
	for id: String in WaystationCard.finds():
		check.call(WaystationCard.find_texture({"cosmeticId": id, "color": Color("b8322a")}) != null, "waystation: %s has a picture" % id)
	for file: String in WaystationCard.ART.values():
		check.call(HudKit.icon(file, 124).texture != null, "waystation: %s is there" % file)
	card.queue_free()
