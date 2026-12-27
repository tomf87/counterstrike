# Counterstrike

A browser-based card combat playtest against a local computer opponent. Both players add cards to a single shared attack row.

## Run locally

Serve the docs directory with a static web server:

    python3 -m http.server 8000 --directory docs

Then open http://localhost:8000 in a browser.

## Test

Run node test.mjs to test the rules and simulate games. No dependencies are required.

## Files

- docs/index.html: game screen
- docs/style.css: responsive arcade styling
- docs/assets/: original pixel-art fighters, arena and pixel display typeface
- tools/make-art.py: reproducible source for the original art and typeface (requires Pillow and fontTools)
- docs/app.mjs: interface and game controls
- docs/engine.mjs: game rules and AI entry point
- docs/ai-next.mjs: resource-aware play, opponent-hand inference and information-set tree search
- docs/ai-worker.mjs: runs AI decisions off the interface thread
- docs/ai.mjs: public-information extraction and historical v0.5 AI reference
- docs/rules.mjs: shared rule classifier used by the game and AI
- test.mjs: rules and simulation tests
- bench.mjs: historical v0.2 seeded AI comparison
- benchmarks/compare.mjs: v0.6 paired-deal comparison with the original Expert and alternative strategies

## Rules and optional rules (v0.7)

Every session starts with the configuration screen. Lower cards start a new row by default, discarding the previous cards after any damage is applied. The old keep-row rule is still available. The additional rules can be toggled individually:

- Combo attacks: exactly one rank in the current attack direction than a non-empty row deals 1 damage to the opponent.
- Matching-suit blocks: a wrong-direction card of the same suit reduces damage taken by 2, minimum 0.
- Ace dodges (on by default): an Ace played into a non-empty row automatically avoids damage, discards the previous row, and becomes the first card of a new row at rank 1. No card is recovered; the player draws normally. An opening Ace opens at rank 1. With the toggle off, an Ace follows normal rank-1 rules.

- Reversal counters (off by default): matching the previous card's rank switches the direction of the ongoing chain; the row stays intact and no card is recovered. Match again to restore the original direction. Combos and blocks follow the current direction; Ace dodges still take precedence. Every fresh row starts ascending.
- Chain rewards (off by default): when a wrong-direction play costs its player positive health and ends a chain, the other player may exchange any card in their hand for one of the cards in the completed chain. The failed attack card opens the next row and is not available. Both exchanged cards are public. Claiming or skipping a reward is free and does not consume a turn. A zero-damage block, dodge or knockout offers no reward. With reversal counters off, the original matching-rank counter reward is unchanged. This variant requires the new-row rule and automatically selects it.

Both new switches are independent of each other. The AI's simulations use the same directional classifier and model reward exchanges using the winning player's own cards and the public chain. The actual opponent's hidden hand and stock order are not available to it. The old benchmark AI remains a reference for the pre-v0.7 rules. Fight logs record reversals, chain wins, and accepted or skipped swaps.

Combo attack was named precision attack in v0.3; the saved toggle is migrated automatically. Its game mechanic is unchanged.

v0.5 applies its two new defaults once to existing saved configurations while retaining the other settings. Subsequent selections are remembered.

All variants are applied to both players, including the AI. The full set of toggles is recorded in exported fight logs.

## Benchmarking

For a seeded 100-game comparison of the enhanced Tactical AI against the original AI, run:

    node bench.mjs 100 36 4 legacy tactical

For Expert against the original and enhanced Tactical AI, run:

    node bench.mjs 80 48 6 legacy,tacticalSearch expert

In the v0.2 seeded development benchmark (original rules), the new Tactical AI won 79/100 games against the original Tactical AI. Expert won 63/80 against the original Tactical AI and 45/80 against the enhanced Tactical AI. These are simulated outcomes under the standard 20-health, five-card rules, not guarantees against human players.

## AI difficulty reassessment (v0.6)

- Easy: selects a random non-lethal action on 62% of decisions; otherwise uses a short-term heuristic. It always takes an available immediate knockout.
- Medium: information-set Monte Carlo tree search (1,000 iterations, up to 22 rollout moves per iteration). It estimates the prospects of each action, accounting for current health, pressure, the strength of cards retained, counter rewards and Ace defences.
- Hard: uses the same search with 3,500 iterations, up to 32 rollout moves per iteration, and multiple plausible opponent policies. Hidden-hand samples are softly weighted by public damage/block history. Neither level is restricted to a single fixed future hand.
- Existing saved Expert selections map to Hard, Tactical/Aggressive to Medium, and Casual to Easy. Hard remains the default.

The AI runs in a Web Worker, receives a public-information snapshot, and cancels pending decisions when a fight is paused or restarted. It never reads the actual hidden human cards or real deck order. No rules, health values or card distributions change with difficulty.

Reproduce the paired games using:

    HEALTH=10 node benchmarks/compare.mjs medium old 20 both 947312
    HEALTH=10 node benchmarks/compare.mjs hard old 20 both 947312
    HEALTH=10 node benchmarks/compare.mjs hard medium 20 both 947312
    HEALTH=10 node benchmarks/compare.mjs medium easy 20 both 947312
    HEALTH=10 node benchmarks/compare.mjs hard max 12 both 854231

Each deal is played twice with swapped player roles. The `both` configuration alternates between the defaults and all three optional rules enabled. The baseline `old` is the unmodified v0.5 Expert search. `max` chooses the highest playable card that avoids immediate defeat if possible. The training and candidate-search code is retained under `benchmarks/` for reproducibility; it is not part of the deployed game engine. Short paired-game samples are useful as a first check but cannot establish a precise human difficulty ranking.

Final validation on paired 10-health, five-card deals (half with the default rules, half with all three optional rules):

| Match-up | First policy wins |
| --- | ---: |
| Previous Expert vs Easy | 15/20 (75%) |
| Medium vs Easy | 16/20 (80%) |
| Medium vs previous Expert | 10/20 (50%) |
| Hard vs previous Expert | 11/20 (55%) |
| Hard vs Medium | 11/20 (55%) |
| Previous Expert vs highest-safe-card | 8/12 (67%) |
| Medium vs highest-safe-card | 8/12 (67%) |
| Hard vs highest-safe-card | 9/12 (75%) |

Easy is distinctly less difficult; the new Hard is directionally stronger in this sample, but the measured improvement over previous Expert is modest and Medium tied rather than clearly exceeding it. More player logs and larger validation runs are needed to establish a confident rank order. All results, including these limitations, are retained in `benchmarks/results-v06.json`. The engine also passed 432 rule-integrity simulations spanning all eight combinations of the optional rules, plus deterministic hidden-information and tactical safety tests.

v0.7 passed 624 simulated matches (240 baseline and 384 across all 32 combinations of optional rules), including card-conservation checks before and after rewards and scripted reversal, damage, Ace, exchange and hidden-information checks. This validates rule interactions, not whether the new rules improve competitive balance.

GitHub Pages serves the docs directory from the default branch; the local opponent requires no external service or API key.
