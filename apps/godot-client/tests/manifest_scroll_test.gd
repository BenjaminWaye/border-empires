extends RefCounted
## The Manifest tree keeps its place between openings (fast playtest run 10, pt-techtree).


static func run(check: Callable) -> void:
	var page := HudScreenManifest.new()
	var scroll := ScrollContainer.new()
	(Engine.get_main_loop() as SceneTree).root.add_child(scroll)  # a bar outside the tree reports nothing
	page._keep_place(scroll)
	scroll.get_h_scroll_bar().max_value = 900
	scroll.get_h_scroll_bar().value = 340
	check.call(page._scroll_at.x == 340.0, "the tree's place is kept as it scrolls")
	scroll.free()
	check.call(page._scroll_at.x == 340.0, "and outlives the closed screen")
