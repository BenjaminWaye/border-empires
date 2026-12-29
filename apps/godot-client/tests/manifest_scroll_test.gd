extends RefCounted
## The Manifest tree opens at the item its card shows, and keeps its place between redraws (fast playtest run 10,
## pt-techtree).


static func run(check: Callable) -> void:
	var techs: Array = range(1, 6).map(func(tier: int) -> Dictionary: return {"id": "t%d" % tier, "name": "T%d" % tier, "tier": tier, "branch": "economy", "prereqIds": []})
	var page := HudScreenManifest.new()
	page._wired = true  # no session to listen to
	page.opened()
	var scroll := ScrollContainer.new()
	(Engine.get_main_loop() as SceneTree).root.add_child(scroll)  # a bar outside the tree reports nothing
	scroll.size = Vector2(300, 200)
	var tree := HudScreenManifestTree.new()
	tree.show_tree(techs, [], [], [], "t5")
	scroll.add_child(tree)
	scroll.get_h_scroll_bar().max_value = 2000
	page._keep_place(scroll)
	page._place(scroll, tree, "t5")
	var x: float = tree.plan["nodes"]["t5"].x
	check.call(page._scroll_at.x > 0.0 and x >= page._scroll_at.x and x < page._scroll_at.x + 300.0, "opening brings the card's item into view (%s, item at %s)" % [page._scroll_at.x, x])
	scroll.get_h_scroll_bar().value = 40
	check.call(page._scroll_at.x == 40.0, "the tree's place is kept as it scrolls")
	page._place(scroll, tree, "t5")
	check.call(page._scroll_at.x == 40.0, "and a redraw leaves it there")
	page.opened()
	page._place(scroll, tree, "t5")
	check.call(page._scroll_at.x > 40.0, "opened again, it is back at the item")
	scroll.free()
