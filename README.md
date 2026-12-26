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
- docs/engine.mjs: game rules and computer opponent
- docs/ai.mjs: sampled hidden-hand search and multi-turn planning
- docs/rules.mjs: shared rule classifier used by the game and AI
- test.mjs: rules and simulation tests
- bench.mjs: seeded AI comparison against baseline strategies

## Optional rules (v0.4)

Every session starts with the configuration screen. Toggle individual rules, or leave all off for the original game:

- Combo attacks: exactly one rank higher than a non-empty row deals 1 damage to the opponent.
- Matching-suit blocks: lower card of the same suit reduces damage taken by 2, minimum 0.
- Ace dodges: optionally clear the row with an Ace, taking no damage and recovering no card. Aces may still be played as rank 1.

Combo attack was named precision attack in v0.3; the saved toggle is migrated automatically. Its game mechanic is unchanged.

All variants are applied to both players, including the AI. The full set of toggles is recorded in exported fight logs.

## Benchmarking

For a seeded 100-game comparison of the enhanced Tactical AI against the original AI, run:

    node bench.mjs 100 36 4 legacy tactical

For Expert against the original and enhanced Tactical AI, run:

    node bench.mjs 80 48 6 legacy,tacticalSearch expert

In the v0.2 seeded development benchmark (original rules), the new Tactical AI won 79/100 games against the original Tactical AI. Expert won 63/80 against the original Tactical AI and 45/80 against the enhanced Tactical AI. These are simulated outcomes under the standard 20-health, five-card rules, not guarantees against human players.

GitHub Pages can serve the docs directory from the default branch. The AI runs in the browser with no external service or API key. Expert and Tactical sample possible opponent hands from public information and search multiple future moves; the live human hand and draw order are never used.
