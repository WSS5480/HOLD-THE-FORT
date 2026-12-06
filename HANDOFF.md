# HANDOFF — Hold the Fort (working title)

Started Dec 5 2026. Steve asked for "a game off of Rampart games": the classic loop of building walls from puzzle pieces, placing cannons inside them, fighting, then rebuilding against a clock. This is an original game with that loop; do not use the Rampart name, art or sounds.

## How Steve works
Same rules as Rio Showdown's HANDOFF.md (repo WSS5480/RIO-SHOWDOWN): phone-length replies, numbered to-dos, nothing goes live without "ship it", keep this file updated in the same commit as every change, summary numbers drill down, no sideways tables.

## The game (Build 1)
- One player against riverboats on the Rio Grande. Board is 14 wide by 20 tall; the top 4 rows are river.
- Pick one of three forts; a wall ring goes up around it.
- Each round: place cannons inside your walls (12 s), battle (18 s; tap a boat to fire the nearest loaded cannon; boats shoot wall blocks), rebuild (24 s; place puzzle pieces to close the gaps).
- Ground counts as yours only if walls close it in with no gaps, diagonal gaps included. If no fort is closed in when rebuild ends, the game is over.
- Score: 100 per boat sunk, plus 5 per enclosed square and 50 per fort held each round. More and tougher boats every round.

## Files
- `fort.js` — rules engine, pure (no DOM or clock). `fort.test.js` — `node fort.test.js`, 24 checks.
- `app.html` — screens and drawing. `build.js` — `node build.js` writes one self-contained `dist/index.html`.
- `art/` — painted art from Steve's Canva (boat, wall tile, land, plus the cannon and tower from Rio Showdown). `snd/` + `voice.py` — Bella's lines (Kokoro `af_bella`).
- `shot.js` — Playwright run at phone size; look at the screenshots before showing Steve.

## Hosting
Live at https://rio-showdown.onrender.com/fort — served from the Rio Showdown site because Render is at its 25-service limit. To update: `node build.js` here, copy `dist/*` into `fort_site/` in the RIO-SHOWDOWN repo, push that repo. When a slot is free, create the static site below and remove `fort_site/` from Rio Showdown.
Repo WSS5480/HOLD-THE-FORT, Render static site in MY APPS (build `node build.js`, publish `dist`). `pwa/` holds the home-screen icon, manifest and offline cache; bump `V` in `pwa/sw.js` every build.

## Not built yet
Two-player (fort against fort), landing parties from the boats, more maps, accounts, a leaderboard.

## Change log
- Dec 5 2026 — Build 1: engine, tests, phone screens, art, voice.
