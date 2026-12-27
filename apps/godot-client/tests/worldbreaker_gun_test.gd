extends RefCounted
## The Worldbreaker's gun firing (WorldbreakerGun, FxWorldbreakerGun): it turns
## to its target, the shell leaves its mouth, the recoil moves the whole gun,
## and it ends exactly as the map draws it.


static func run(check: Callable) -> void:
	var fire := WorldbreakerGun.FIRE_MS
	for yaw: float in [0.0, 1.1, -2.8, PI]:
		for age: float in [0.0, WorldbreakerGun.END_MS]:
			var whole := WorldbreakerGun.body(age, yaw) * WorldbreakerGun.carriage(age, yaw) * WorldbreakerGun.barrel(age)
			check.call(whole.is_equal_approx(Transform3D.IDENTITY), "the gun starts and ends as the map draws it (yaw %.1f, %d ms)" % [yaw, age])
		var mouth: Array = WorldbreakerGun.muzzle(fire, yaw)
		var level := Vector2(mouth[1].x, mouth[1].z).normalized()
		check.call(level.distance_to(Vector2(sin(yaw), cos(yaw))) < 0.05, "the barrel points at the target when it fires (yaw %.1f)" % yaw)
	var ready: Vector3 = WorldbreakerGun.muzzle(fire, 0.0)[0]
	var kicked: Vector3 = WorldbreakerGun.muzzle(fire + 90.0, 0.0)[0]
	check.call(ready.z - kicked.z > 0.15, "the barrel slams back when it fires (%.2f)" % (ready.z - kicked.z))
	check.call(WorldbreakerGun.body(fire + 90.0, 0.0).origin.z < -0.05, "the whole gun is shoved back, not only the barrel")
	check.call(WorldbreakerGun.rock_at(fire + 140.0) > 0.1 and WorldbreakerGun.rock_at(fire + 500.0) < -0.02, "the gun rears up, then rocks forward")
	var lowest := 1.0
	for step in 90:
		var pose := WorldbreakerGun.body(fire + step * 25.0, 0.0)
		for edge: float in [-WorldbreakerGun.HEEL, WorldbreakerGun.HEEL]:
			lowest = minf(lowest, (pose * Vector3(0.0, 0.0, edge)).y)
	check.call(lowest > -0.001, "rocking never sinks the footing into the ground (%.3f)" % lowest)
	for to: Vector3 in [Vector3(3, 0, 1), Vector3(-9, 0.4, 7), Vector3(0, -0.3, -18)]:
		var near := WorldbreakerGun.flight(to)
		var lands := WorldbreakerGun.shell_at(near, float(near["seconds"]))
		check.call(bool(near["arc"]) and lands.distance_to(to) < 0.45, "a near shell flies from the barrel onto its target %s (lands %s)" % [to, lands])
	var far := WorldbreakerGun.flight(Vector3(200, 0, 60))
	check.call(not bool(far["arc"]) and WorldbreakerGun.shell_at(far, 0.9).y > 6.0, "a far shell climbs out of sight")
	check.call((far["from"] as Vector3).is_equal_approx(WorldbreakerGun.muzzle(fire, WorldbreakerGun.yaw_to(Vector2(200, 60)))[0]), "the shell starts at the mouth of the barrel")
	var sent_up := WorldbreakerGun.flight(Vector3(6, 0, 0), 1.0, false)
	check.call(not bool(sent_up["arc"]) and WorldbreakerGun.shell_at(sent_up, 0.9).y > 6.0, "a gun revealed after the shot was announced does not land a second shell")
	FxWorldbreakerGun._firing[5] = true
	check.call(FxWorldbreakerGun.hides(5), "the still model is off its tile while the gun fires")
	FxWorldbreakerGun.reset()
	check.call(not FxWorldbreakerGun.hides(5), "a reload in mid-shot gives the engine back to the map")
	var still := {"to": Vector3(-9, 0, 0), "still": true}
	check.call(FxRecipeSiegeCharge._mouth(still, 1.9).is_equal_approx(WorldbreakerGun.muzzle(0.0, 0.0)[0]), "an unmoving model's fire leaves the barrel it shows")
	_recipes(check)


static func _recipes(check: Callable) -> void:
	var to := Vector3(12, 0, 0)
	var sim := FxParticleSim.new(4000)
	var rand := RandomNumberGenerator.new()
	rand.seed = 7
	FxRecipeSiegeCharge.emit_firing(sim, rand, 1.0, {"to": to})
	var mouth: Vector3 = WorldbreakerGun.muzzle(WorldbreakerGun.FIRE_MS, WorldbreakerGun.yaw_to(Vector2(12, 0)))[0]
	var at_mouth := 0
	for p: FxParticleSim.Particle in sim.live:
		if Vector3(p.x, p.y, p.z).distance_to(mouth) < 0.01:
			at_mouth += 1
	check.call(at_mouth > 60, "the muzzle fire bursts from the barrel's mouth (%d)" % at_mouth)
	var counts: Array = []
	for arrives: bool in [false, true]:
		var strike := FxParticleSim.new(4000)
		rand.seed = 7
		FxRecipeSiegeStrike.sovereign_siege_engine_strike_fx(strike, rand, 1.0, Vector2(-12, 0), arrives)
		counts.append(strike.count())
	check.call(counts[1] < counts[0], "a shell seen the whole way does not also fall from the sky")
