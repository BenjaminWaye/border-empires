class_name FxRecipeWorldbreakerCrater
extends RefCounted
## The Worldbreaker Shot tearing up the eight tiles round its target, a beat
## after the centre: emitCraterBlasts of
## packages/client/src/client-fx-physics/ability-recipes/fx-sovereign-siege-engine-strike.ts,
## kept apart from FxRecipeSiegeStrike for the file-size limit.

const IMPACT_SEC := WorldbreakerTimeline.IMPACT_SEC
const HOT_WHITE := Color(1.0, 0.97, 0.88)
const FLAME := Color(1.0, 0.62, 0.22)
const EMBER_END := Color(0.4, 0.06, 0.02)
const ROCK := Color(0.5, 0.44, 0.37)
const ROCK_DARK := Color(0.24, 0.21, 0.18)
const SCORCHED := Color(0.16, 0.12, 0.1)
const SMOKE_DARK := Color(0.12, 0.11, 0.1)
const SMOKE_LIGHT := Color(0.4, 0.38, 0.35)
const GRAVITY := 9.0
const BOULDER_DRAG := 0.25


static func emit_crater_blasts(sim, rand, density):
	for dz in range(-1, 2):
		for dx in range(-1, 2):
			if dx == 0 and dz == 0:
				continue
			var at = IMPACT_SEC + FxScript.between(rand, 0.04, 0.16)
			var n_fire: int = int(FxScript.count(5.0, density))
			for i in range(n_fire):
				sim.emit({
					"kind": "fire",
					"x": dx + FxScript.between(rand, -0.2, 0.2),
					"y": 0.1,
					"z": dz + FxScript.between(rand, -0.2, 0.2),
					"vx": dx * FxScript.between(rand, 0.3, 0.9),
					"vy": FxScript.between(rand, 1.0, 2.4),
					"vz": dz * FxScript.between(rand, 0.3, 0.9),
					"delay": at + i * 0.02,
					"life": FxScript.between(rand, 0.6, 1.0),
					"size": FxScript.between(rand, 0.3, 0.45),
					"grow": 2.0,
					"drag": 2.4,
					"gravity": -0.8,
					"color": HOT_WHITE if i == 0 else FLAME,
					"colorEnd": EMBER_END,
					"alpha": 0.65
				})
			var n_debris: int = int(FxScript.count(6.0, density))
			for i in range(n_debris):
				var theta = FxScript.between(rand, 0.0, PI * 2.0)
				sim.emit({
					"kind": "debris",
					"x": float(dx),
					"y": 0.1,
					"z": float(dz),
					"vx": dx * 1.2 + cos(theta) * FxScript.between(rand, 0.4, 1.4),
					"vy": FxScript.between(rand, 3.0, 5.0),
					"vz": dz * 1.2 + sin(theta) * FxScript.between(rand, 0.4, 1.4),
					"delay": at,
					"life": FxScript.between(rand, 2.4, 3.2),
					"size": FxScript.between(rand, 0.04, 0.08),
					"gravity": GRAVITY,
					"drag": BOULDER_DRAG,
					"restitution": FxScript.between(rand, 0.22, 0.4),
					"friction": 0.4,
					"spin": FxScript.between(rand, -10.0, 10.0),
					"color": FxScript.mix(ROCK, (SCORCHED if rand.randf() < 0.5 else ROCK_DARK), rand.randf()),
					"collides": true
				})
			sim.emit({
				"kind": "smoke",
				"x": float(dx),
				"y": 0.15,
				"z": float(dz),
				"vx": dx * 0.6,
				"vy": FxScript.between(rand, 0.5, 1.0),
				"vz": dz * 0.6,
				"delay": at + 0.1,
				"life": FxScript.between(rand, 2.4, 3.2),
				"size": 0.4,
				"grow": 3.0,
				"drag": 1.0,
				"gravity": -0.15,
				"color": SMOKE_DARK,
				"colorEnd": SMOKE_LIGHT,
				"alpha": 0.7,
				"collides": false
			})
