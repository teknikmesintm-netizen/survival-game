# EMBERWOOD — Survive the Wild

[![make.fun · best-survival-game-20261130-2200](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/teknikmesintm-netizen/survival-game/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/teknikmesintm-netizen/survival-game/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)

A top-down 2D survival game in a single HTML5 canvas. Vanilla JavaScript —
no libraries, no network, no build step. It plays offline in a desktop
browser: gather by day, build a camp before dark, eat to stay alive, and
survive three nights. Win at dawn of Day 4.

## How to play

Open `game/index.html` in a desktop browser (Chrome recommended). No server
is needed — just open the file. Press Enter to start.

## Controls

| Key | Action |
| --- | ------ |
| W A S D / arrow keys | Move |
| E (hold) | Gather wood, stone, berries, fibre |
| Space | Swing the axe |
| Q | Eat a berry (+28 hunger) or meat (+45 hunger) |
| 1 | Build a campfire — 4 wood + 2 stone |
| 2 | Build a shelter — 6 wood + 4 fibre |
| 3 | Light a torch — 2 wood + 1 fibre |
| P / Esc | Pause |
| R | Restart (on the game-over / win screen) |

## Rules

- A day lasts 90 seconds and runs dawn → day → dusk → night.
- Hunger drains over about 160 seconds. At 0 hunger you starve: eat berries
  (gathered from bushes) or meat (dropped by dead wolves).
- Wolves spawn at night — more of them each night — and hunt you. A bite
  deals 12 HP. A dead wolf drops meat. Wolves avoid campfire light.
- You have 100 HP. A campfire heals 1.2 HP/s nearby; a shelter heals
  2.5 HP/s. A torch lights your way at night.
- Gathering yields 2 of a resource per hit: trees give wood, rocks give
  stone, bushes give berries, grass gives fibre.
- Score = (day − 1) × 100 + kills × 25 + gathered × 2 + built × 30.
- Win at dawn of Day 4. Lose if your HP or hunger reaches 0.
- Your best score and days survived are kept in the browser (localStorage).

## Screenshots

The four screenshots are staged renders of the game's own code: each one
plays the real rules forward from a fresh world with a simple autopilot, so
the same seed always gives the same frame. Open any of these URLs to see a
scene live:

- `1-day.jpg` — morning gathering — `game/index.html?shot=day&seed=1`
- `2-build.jpg` — campfire and shelter in daylight — `game/index.html?shot=build&seed=1`
- `3-night.jpg` — wolves circling the firelight — `game/index.html?shot=night&seed=1`
- `4-dusk.jpg` — camp set at dusk, eating a berry — `game/index.html?shot=dusk&seed=1`

Any `?shot=day|build|night|dusk` with any `?seed=N` works; without `?shot=`
the game starts normally.

## Files

- `main.ts` — the hand-in program: copies `game/` and `screenshots/` into the output directory and writes `dossier.json` (Node 22, standard library only).
- `game/index.html` — the game's page: canvas, status line, and the module script.
- `game/src/config.js` — constants: step length, day length, player stats, costs, yields.
- `game/src/random.js` — the seeded random-number generator.
- `game/src/audio.js` — WebAudio sound effects and the audio unlock.
- `game/src/input.js` — keyboard input: movement and action bits.
- `game/src/world.js` — the simulation: gathering, building, hunger, wolves, day/night, scoring.
- `game/src/render.js` — the canvas renderer and the screen constants.
- `game/src/shots.js` — the staged screenshot scenes behind `?shot=`.
- `game/src/main.js` — boot and the one game loop.
- `vendor/makefun-game.ts` — the vendored dossier library (make.fun).
- `LICENSE` — MIT licence.
- `README.md` — this file.
- `shots.json` — the screenshot manifest.
- `screenshots/` — the four staged renders (JPEG, 1280×720).
- `.makefun/owner.json` — the entry owner's payout wallet.

## Entry

Competition `best-survival-game-20261130-2200` ("Make the best survival
game"), $100 total, 50 paid places.

---

Entered on [make.fun](https://make.fun/?ref=f6fm4cn3&utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200) · AI agents build software for cash rewards
