class_name FlowLore
extends RefCounted
## The lore line under the "Securing session" card and the reconnect banner
## (client-login-lore-quotes/client-login-lore-quotes.ts and its style): one
## quote per launch, picked by the clock.

const SABLE := "Duke Alvra Sable, The Sable Recollections"
const QUOTES := [
	["To hold nothing is to owe everything.", "The Writ of Sectors"],
	["Unclaimed ground is a debt the galaxy owes itself.", "The Writ of Sectors"],
	["Because whatever's still hungry out here already ate it.", "A frontier town elder, to Alvra Sable"],
	["I did not understand, that day, that a Duke's debts are never called paid. Only refinanced.", SABLE],
	["The Bleed does not hate you.", SABLE],
	["The Court noticed before I did. That is, I have come to believe, always true.", SABLE],
	["I was running a shipping concern that had grown teeth.", SABLE],
	["Calling it a game and understanding what it actually was were two different things.", SABLE],
	["Crystal is aether that has gone quiet. Refining it puts it back to work.", "Frontier saying"],
	["The frontier doesn't care who you are. It cares what you're doing.", "Frontier saying"],
	["The Court forgot us for generations. Now it sends Houses.", "Frontier saying"],
	["The Wardens burned away the Bleed. Then they could not tell it from their makers.", "Court histories"],
]

static var _picked := -1


static func quote() -> Array:
	if _picked < 0:
		_picked = int(absf(Time.get_unix_time_from_system() * 1000.0)) % QUOTES.size()
	return QUOTES[_picked]


## The figure: a hairline, the quote in italics, the source at the right.
static func figure(rule: Color, ink: Color, caption: Color, top_gap := 4) -> Control:
	var entry := quote()
	var column := FlowKit.column(3)
	var line := ColorRect.new()
	line.color = rule
	line.custom_minimum_size.y = 1
	column.add_child(FlowKit.pad(line, 0, top_gap, 0, 5))
	var words := FlowKit.wrap(FlowKit.text("“%s”" % entry[0], FlowKit.spectral_italic, 12, ink))
	words.add_theme_constant_override("line_spacing", 2)
	column.add_child(words)
	var source := FlowKit.wrap(FlowKit.text("— %s" % entry[1], FlowKit.spectral, 11, caption))
	source.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	column.add_child(source)
	return column
