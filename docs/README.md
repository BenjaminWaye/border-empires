# Documentation Map

Status: canonical

This directory holds the repository's maintained operating knowledge. Prefer
the smallest document that answers the task at hand; source code and tests
remain authoritative for runtime behavior.

## Start here

| Need | Read |
|---|---|
| Agent context budget and read-only reviews | [`agents/codex-token-budget.md`](agents/codex-token-budget.md) |
| Conditional source-change requirements | [`agents/implementation-rules.md`](agents/implementation-rules.md) |
| Repository-wide operating rules | [`../AGENTS.md`](../AGENTS.md) |
| Relic mechanics, reserves, discovery and legacy compatibility | [`relics.md`](relics.md) |
| Lore entrypoint and required gameplay-change lore check | [`lore/README.md`](lore/README.md) |
| Canonical setting, Houses, Coin, Manifests and AFC fiction | [`lore/galactic-lore.md`](lore/galactic-lore.md) |
| Local setup, package layout, CI, and release notes | [`../README.md`](../README.md) |
| Deploying or using Hetzner/Vercel | [`agents/deploys.md`](agents/deploys.md) |
| Android/iOS wrappers, signing and store readiness | [`agents/mobile-apps.md`](agents/mobile-apps.md) |
| First-launch title screen (web and native) | [`first-launch-title-screen.md`](first-launch-title-screen.md) |
| Apple/Google rules on web purchases used in the apps | [`app-store-purchase-rules.md`](app-store-purchase-rules.md) |
| Account deletion, data erasure and backup restoration | [`agents/account-deletion.md`](agents/account-deletion.md) |
| Account cosmetics: rules, catalogue, ownership, granting, wire cost | [`cosmetics.md`](cosmetics.md) |
| Fly → Hetzner migration plan (historical) | [`hetzner-migration-plan.md`](hetzner-migration-plan.md) |
| Sync-delay exports, timing interpretation and player-scoped server traces | [`agents/topics/sync-delay-diagnostics.md`](agents/topics/sync-delay-diagnostics.md) |
| Tests, debugging, and regression expectations | [`agents/testing-and-debugging.md`](agents/testing-and-debugging.md) |
| Concurrent worktree and branch safety | [`agents/concurrent-agents.md`](agents/concurrent-agents.md) |
| Landing a PR end to end (review → fix → merge to `develop`) | [`../.claude/skills/review-fix-merge/SKILL.md`](../.claude/skills/review-fix-merge/SKILL.md) |
| Documentation review and upkeep | [`agents/documentation-maintenance.md`](agents/documentation-maintenance.md) |
| AI planning | [`agents/topics/ai-planner.md`](agents/topics/ai-planner.md) |
| AI progression recovery, aether and proactive diplomacy review | [`ai-progression-improvements-plan.md`](ai-progression-improvements-plan.md) |
| AI conquest: boxed-in AIs keep a front open, campaigns, taking towns and docks (proposal) | [`ai-conquest-plan.md`](ai-conquest-plan.md) |
| AI economic synergy: stacking Manufactory/Depot, Clearing House, Trade Nexus, Neural Works, Reserve Lattice (implemented) | [`ai-economic-synergy-plan.md`](ai-economic-synergy-plan.md) |
| Fast persona playtest (local world, a day per round) | [`playtest-fast.md`](playtest-fast.md) |
| Local gameplay verification | [`agents/topics/agent-gameplay-testing.md`](agents/topics/agent-gameplay-testing.md) |
| Game design north star (audience, priorities, scope, business model) | [`gdd.md`](gdd.md) |
| Current gameplay rules | [`game-mechanics.md`](game-mechanics.md) |
| Launch Attack flag placement step (phase 1 implemented; map picking and March Attack planned) | [`launch-attack-flag-placement-plan.md`](launch-attack-flag-placement-plan.md) |
| AFC loss, replacement deliveries and withdrawal | [`afc-recovery-plan.md`](afc-recovery-plan.md) |
| AFC Specializations: campaign rules, thirty rewards and lore | [`afc-specializations-catalog.md`](afc-specializations-catalog.md) |
| AFC Specializations: implementation and verification | [`afc-specializations-execution.md`](afc-specializations-execution.md) |
| AFC Specializations: original design and UI decisions | [`afc-specializations-plan.md`](afc-specializations-plan.md) |
| Historical relic anchor proposal (superseded) | [`relics-design.md`](relics-design.md) |
| Reach-vision implementation record | [`reach-border-vision-plan.md`](reach-border-vision-plan.md) |
| Rivers remake, river heads and river mountains (renderer + worldgen v11/v12) | [`rivers-remake-plan.md`](rivers-remake-plan.md) |
| Tutorial guide (every player, every season): research, chapters, renderer coverage | [`tutorial-guide-plan.md`](tutorial-guide-plan.md) |
| HUD v2 on mobile: 4X UI research, phone layout and phased rollout (built; the default on phones) | [`hud-v2-mobile-plan.md`](hud-v2-mobile-plan.md) |
| Marketing clips: daily TikTok/Reels/Shorts videos recorded from the live game (recording, building and daily posting to Facebook/Instagram/TikTok drafts) | [`marketing-clips.md`](marketing-clips.md) |
| Explore: AFC scout drones replace Expand To on unexplored tiles (implemented) | [`explore-scout-plan.md`](explore-scout-plan.md) |
| Farm Plot: manpower-built food on town support tiles, so tall players can start without exploring (proposal) | [`farm-plot-plan.md`](farm-plot-plan.md) |
| Stacking-building adjacency / industrial districts (proposed) | [`stacking-adjacency-plan.md`](stacking-adjacency-plan.md) |
| Planetary Defense camps: Civ-style camps replace barbarian walk/multiply (proposal) | [`planetary-defense-camps-plan.md`](planetary-defense-camps-plan.md) |
| Push notifications on Android and iOS: a second channel next to email (planned) | [`push-notifications-plan.md`](push-notifications-plan.md) |
| House Charges: secret map objectives held to game end, cards and galaxy rewards (proposed) | [`house-charges-plan.md`](house-charges-plan.md) |
| Hosted sectors with payment: Stripe purchase, automatic Hetzner servers, teardown, owner decisions (proposal, awaiting approval) | [`hosted-sectors-plan.md`](hosted-sectors-plan.md) |
| Choosing and switching Sector Contests from a galaxy map: Sector Map, sector card, landing across servers, owner questions (accepted 2026-11-28, being built) | [`sector-map-plan.md`](sector-map-plan.md) |
| Hosted sectors and cosmetics: tax setup for TIDN AB (proposal; AI-reviewed 2026-11-28 in place of an accountant) | [`hosted-sectors-tax.md`](hosted-sectors-tax.md) |
| Hosted sectors and cosmetics: draft Terms of Sale and privacy policy for TIDN AB, with the AI legal review of 2026-11-28 (drafts, not published) | [`legal-drafts/README.md`](legal-drafts/README.md) |
| Territory development: cut frontier materials, refineries in towns (proposed) | [`territory-development-plan.md`](territory-development-plan.md) |
| Standing regiments: towns and AFCs raise Ancillary regiments that march to muster flags; unit-type triangle in phase 2 (proposal) | [`standing-regiments-plan.md`](standing-regiments-plan.md) |
| Town focus: free per-town shift between growth, manpower and Coin, applied within a minute | [`town-focus-plan.md`](town-focus-plan.md) |
| Connected town support buildings: complete remodel and both renderer implementations (planned) | [`town-support-district-plan.md`](town-support-district-plan.md) |
| Connected town support buildings: renderer, model and anchor contract | [`town-support-districts.md`](town-support-districts.md) |
| Storybook cleanup: what was removed, the new layout and guardrails | [`storybook-cleanup-plan.md`](storybook-cleanup-plan.md) |
| Frontier resource networks: balance, map budget, structures and renderer scope | [`resource-networks-plan.md`](resource-networks-plan.md) |
| Diplomatic resource supply: contracts, settlement and reconnect paths | [`agents/topics/resource-supply-trading.md`](agents/topics/resource-supply-trading.md) |
| Current manpower and resource-slot rules | [`product/resource-and-manpower-economy.md`](product/resource-and-manpower-economy.md) |
| Starter-site contract and new-player guidance | [`product/new-player-opening.md`](product/new-player-opening.md) |
| Completed Great Project models and matching 2D artwork | [`monument-models.md`](monument-models.md) |
| [Frontier infrastructure models](infrastructure-models.md) | Mine, harbor, relay and aether architecture, the Umbrite platform, renderer contracts and 2D regeneration |
| Adding a structure | [`adding-a-structure-playbook.md`](adding-a-structure-playbook.md) |
| Relic redesign: execution stages, finite reserves and depleted map state | [`relics-execution-plan.md`](relics-execution-plan.md) |
| Accepted relic ziggurat: visual references and implementation history | [`relic-overlay-preview.md`](relic-overlay-preview.md) |

## Document lifecycle

- **Canonical** documents describe current, durable facts or required workflow.
- **Runbooks** provide short, repeatable procedures for a recurring task.
- **Active proposals** describe an owned, not-yet-shipped change. They must say
  what is proposed, who owns the next decision, and what document they replace
  when delivered.
- **Historical records** preserve a decision or completed investigation without
  being instructions for new work. They belong in `docs/archive/`.

New or substantially revised documentation must include a `Status:` line near
the top. Do not create a standalone doc for one-off investigation notes; keep
those in the issue or PR until they prove recurring.

## Maintenance

- Update the canonical document in the same branch as a workflow, entrypoint,
  or player-facing-rule change.
- Every gameplay change includes the [lore check](lore/README.md#every-gameplay-change-includes-a-lore-check).
  Update affected fiction in the world bible in the same branch. Canon,
  proposed fiction and implementation status are separate; planning records
  and supporting stories cannot override established lore.
- Prefer links to a canonical source over copying its rules into a plan.
- When an active proposal ships, update the canonical reference and archive or
  remove the implementation plan in the same follow-up.
- Before retiring a document, check inbound links and update them. Git history
  remains the recovery path for obsolete execution detail.
- Follow [`agents/documentation-maintenance.md`](agents/documentation-maintenance.md)
  quarterly and after material runtime or workflow changes.

## Historical records

[`archive/README.md`](archive/README.md) indexes completed investigations and
superseded plans. Archive documents are context only, never current execution
instructions.

## Current improvement plan

[`agent-work-readiness-plan.md`](agent-work-readiness-plan.md) tracks the
repository's documentation and agent-workflow cleanup in phases.
[`code-cleanup-plan.md`](code-cleanup-plan.md) records the October 2026
dead-code and duplication cleanup and the remaining items in priority order.
[`playtest-improvements-plan.md`](playtest-improvements-plan.md) tracks the
Waypoint playtest follow-up: recovery, bulk garrison, muster controls, selection,
manpower-panel clarity, and area-based Activity summaries.
[`proposals/diplomacy-depth.md`](proposals/diplomacy-depth.md) lists options for
deeper diplomacy from the November 2026 persona playtest (truce pricing, Envoy
Accreditation, re-signing, reparations, AI voices, notes and presence).

The [Garrison Many implementation record](archive/design-history-2026/garrison-many-implementation.md)
preserves the completed bulk-selection work; current behavior lives in the
[gameplay reference](game-mechanics.md).

## Templates

[`templates/README.md`](templates/README.md) provides compliant starting
points for new proposals, decisions, and recurring runbooks.
