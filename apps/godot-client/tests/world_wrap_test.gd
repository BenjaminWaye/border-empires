class_name WorldWrapTest
extends RefCounted
## The world wraps on both axes, as on the web (wrapX/wrapY): the ground, the
## rivers, the reach border and the world map's view all run on across a seam.


static func run(world: WorldData, check: Callable) -> void:
	var size := Vector2(world.width, world.height)
	# The ground meets itself at each seam (it used to stop at a clamped edge).
	var worst := 0.0
	for z in range(0, world.height, 7):
		worst = maxf(worst, absf(world.height_at(world.width - 0.0001, z + 0.3) - world.height_at(0.0, z + 0.3)))
	for x in range(0, world.width, 11):
		worst = maxf(worst, absf(world.height_at(x + 0.3, world.height - 0.0001) - world.height_at(x + 0.3, 0.0)))
	check.call(worst < 0.01, "the ground is continuous across both seams (worst step %.3f)" % worst)
	check.call(is_equal_approx(world.height_at(-3.25, 17.5), world.height_at(world.width - 3.25, 17.5)), "a point past the west edge is the far east")
	# A river that leaves the map at the bottom and returns at the top is one run.
	var runs := Props.river_runs([{"wx": 5, "wy": world.height - 2}, {"wx": 5, "wy": world.height - 1}, {"wx": 5, "wy": 0}, {"wx": 6, "wy": 1}], size)
	check.call(runs.size() == 1 and runs[0].size() == 4 and float(runs[0][2]["wy"]) == world.height, "a river across the seam stays one run, carried past the edge")
	var folded := WorldWrap.fold_triangle([Vector3(world.width - 1.0, 0, 5), Vector3(world.width + 1.0, 0, 5), Vector3(world.width, 0, 6)], size)
	var inside := folded.size() >= 2
	for triangle: Array in folded:
		for p: Vector3 in triangle:
			inside = inside and p.x >= -0.0001 and p.x <= world.width + 0.0001
	check.call(inside, "a river triangle across the seam is cut and folded back into the world")
	# Reach on both sides of the seam is one region with one border loop.
	var reach := {Vector2i(world.width - 1, 5): true, Vector2i(0, 5): true, Vector2i(world.width - 1, 6): true, Vector2i(0, 6): true}
	var loops := ReachBorderTrace.loops(reach, Vector2i(world.width, world.height))
	check.call(loops.size() == 1 and loops[0].size() == 8, "reach across the seam is traced as one loop")
	var steps_ok := loops.size() == 1
	if steps_ok:
		for i in loops[0].size():
			var d: Vector2i = loops[0][(i + 1) % loops[0].size()] - loops[0][i]
			steps_ok = steps_ok and absi(d.x) + absi(d.y) == 1
	check.call(steps_ok, "the loop runs on past the edge instead of jumping across the map")
	# The world map shows a view across the edge on both sides.
	var pieces := WorldWrap.pieces(Rect2(world.width - 10.0, -5.0, 30.0, 20.0), size)
	check.call(pieces.size() == 4, "a view across a corner of the world shows as four pieces")
	check.call(WorldWrap.tile(Vector2i(-1, world.height), Vector2i(size)) == Vector2i(world.width - 1, 0), "tiles past the edges fold back into the world")
