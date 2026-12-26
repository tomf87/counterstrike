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
- test.mjs: rules and simulation tests

GitHub Pages can serve the docs directory from the default branch. The AI runs in the browser with no external service or API key.
