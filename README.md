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
- docs/style.css: responsive styling
- docs/app.mjs: interface and game controls
- docs/engine.mjs: game rules and computer opponent
- docs/ai.mjs: sampled hidden-hand search and multi-turn planning
- test.mjs: rules and simulation tests
- bench.mjs: seeded AI comparison against baseline strategies

## Benchmarking

For a seeded 100-game comparison of the enhanced Tactical AI against the original AI, run:

    node bench.mjs 100 36 4 legacy tactical

For Expert against the original and enhanced Tactical AI, run:

    node bench.mjs 80 48 6 legacy,tacticalSearch expert

In the seeded development benchmark, the new Tactical AI won 79/100 games against the original Tactical AI. Expert won 63/80 against the original Tactical AI and 45/80 against the enhanced Tactical AI. These are simulated outcomes under the standard 20-health, five-card rules, not guarantees against human players.

GitHub Pages can serve the docs directory from the default branch. The AI runs in the browser with no external service or API key. Expert and Tactical sample possible opponent hands from public information and search multiple future moves; the live human hand and draw order are never used.
