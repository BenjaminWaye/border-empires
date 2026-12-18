extends SceneTree
## Runs only the refinery rules tests: godot --headless --path apps/godot-client -s tests/refinery_rules_run.gd

var _failures := 0
var _checks := 0


func _initialize() -> void:
	RefineryRulesTest.run(_check)
	print("%d checks, %d failures" % [_checks, _failures])
	quit(1 if _failures > 0 else 0)


func _check(condition: bool, message: String) -> void:
	_checks += 1
	if not condition:
		_failures += 1
		printerr("FAIL: %s" % message)
