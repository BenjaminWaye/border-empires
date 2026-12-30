class_name SurveySweepTest
extends RefCounted
## What a Survey Sweep found stays readable (client-survey-sweep-pings.test.ts).


static func run(check: Callable) -> void:
	check.call(FxSurveyPings.label([{"kind": "town"}, {"kind": "resource"}, {"kind": "resource"}]) == "1 town · 2 resources", "a sweep says what it found")
	check.call(FxSurveyPings.label([{"kind": "resource"}, {"kind": "resource", "unidentified": true}]) == "2 resources (1 unidentified)", "a sweep says which finds no Manifest identifies yet")
	check.call(FxSurveyPings.label([]) == "Nothing new found", "a sweep that found nothing says so")
	check.call(FxSurveyPings.strength(50000.0, 0.0, FxSurveyPings.LIFE_MS) == 1.0 and FxSurveyPings.strength(60000.0, 0.0, FxSurveyPings.LIFE_MS) == 0.0, "findings stay at full strength for most of a minute")
