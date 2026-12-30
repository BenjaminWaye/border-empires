class_name ManifestTreeNameTest
extends RefCounted
## Regression (fast playtest run 12, pt-grandparent, pt-techtree): long names in the Manifest tree ran under the
## unlock icons and were cut mid-letter. Up to two lines now, with an ellipsis past that.


static func run(check: Callable) -> void:
	var short := HudScreenManifestTree.name_block("Masonry", 260.0)
	check.call(short.get_line_count() == 1, "manifest tree: a short name stays on one line")
	var long := HudScreenManifestTree.name_block("Agricultural Expansion Survey Consignment", 260.0)
	check.call(long.get_line_count() >= 2 and long.max_lines_visible == 2, "manifest tree: a long name takes two lines")
	check.call(long.get_size().y <= 68.0, "manifest tree: both lines fit the 34 px card (%s)" % long.get_size().y)
