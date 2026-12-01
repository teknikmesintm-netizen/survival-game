// main.js — boot and the one game loop for EMBERWOOD.
//
// Reads ?shot=<name> for a staged screenshot scene (?seed=<n> picks the
// world seed, otherwise a random 32-bit seed) or starts the playable game:
// title screen, fixed-step simulation at 1/60 s, and the play / paused /
// over / win screens. The best result lives in localStorage under BEST_KEY.

import { BEST_KEY, STEP, DAY_LENGTH } from './config.js';
import {
  createWorld,
  stepWorld,
  EVENT_GATHER,
  EVENT_HIT,
  EVENT_OVER,
  EVENT_WIN,
  EVENT_BUILD,
  EVENT_EAT,
  EVENT_KILL,
  EVENT_SWING,
} from './world.js';
import {
  CONFIRM,
  PAUSE,
  GATHER,
  ATTACK,
  EAT,
  BUILD_FIRE,
  BUILD_SHELTER,
  BUILD_TORCH,
  RESTART,
  createInput,
} from './input.js';
import {
  createRenderer,
  SCREEN_TITLE,
  SCREEN_PLAY,
  SCREEN_PAUSED,
  SCREEN_OVER,
  SCREEN_WIN,
} from './render.js';
import { sfx, unlockAudio } from './audio.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isSafeInteger(seedParam) ? seedParam >>> 0 : Math.floor(Math.random() * 0x100000000);

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');

const world = createWorld(seed);
const renderer = createRenderer(canvas);

/** The best result so far: { score, days }. */
let best = loadBest();
/** The screen currently shown. */
let screen = SCREEN_TITLE;
/** Fixed-step accumulator, in seconds. */
let acc = 0;
/** Timestamp of the previous frame, in milliseconds. */
let last = performance.now();
/** Keyboard input, created when the playable game starts. */
let input = null;

/** Read the best result from localStorage, safely. */
function loadBest() {
  try {
    const raw = localStorage.getItem(BEST_KEY);
    if (!raw) return { score: 0, days: 0 };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { score: 0, days: 0 };
    return { score: Number(parsed.score) || 0, days: Number(parsed.days) || 0 };
  } catch {
    return { score: 0, days: 0 };
  }
}

/** Write the best result to localStorage, quietly ignoring failures. */
function saveBest(value) {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(value));
  } catch {
    // Storage may be unavailable (private mode, quota); the game plays on.
  }
}

/** Write the status line under the game. */
function announce(text) {
  if (statusEl) statusEl.textContent = text;
}

/** The hint shown on the title screen and after starting. */
const HINT = 'WASD / arrows move · E hold to gather · Space swing axe · Q eat · 1 campfire · 2 shelter · 3 torch · P pause';

/** Record the end of a run: keep the best result, play the sting, announce it. */
function finishRun(won) {
  const result = { score: world.state.score, days: world.state.day - 1 };
  const beaten = result.score > best.score || (result.score === best.score && result.days > best.days);
  if (beaten) {
    best = result;
    saveBest(best);
  }
  screen = won ? SCREEN_WIN : SCREEN_OVER;
  if (won) sfx.win();
  else sfx.lose();
  announce(
    won
      ? `You survived Emberwood! Score ${result.score} over ${result.days} days — best ${best.score}. Press Enter to play again.`
      : `You did not survive. Score ${result.score} over ${result.days} days — best ${best.score}. Press R to try again.`,
  );
}

/** Start a fresh run from the title, over or win screen. */
function startGame() {
  world.reset();
  screen = SCREEN_PLAY;
  acc = 0;
  announce(HINT);
}

/** Play a sound for each event bit; end the run on the over / win bits. */
function handleEvents(events) {
  if (events & EVENT_GATHER) sfx.gather();
  if (events & EVENT_SWING) sfx.swing();
  if (events & EVENT_HIT) sfx.hurt();
  if (events & EVENT_BUILD) sfx.build();
  if (events & EVENT_EAT) sfx.eat();
  if (events & EVENT_KILL) sfx.wolfDie();
  if (events & EVENT_WIN) finishRun(true);
  else if (events & EVENT_OVER) finishRun(false);
}

/** Advance the world one fixed step from this frame's taken actions. */
function step(taken, first) {
  const bits = first ? taken.bits : 0;
  const simInput = {
    dx: taken.dx,
    dy: taken.dy,
    gather: (bits & GATHER) !== 0,
    attack: (bits & ATTACK) !== 0,
    eat: (bits & EAT) !== 0,
    build:
      (bits & BUILD_FIRE) !== 0
        ? 1
        : (bits & BUILD_SHELTER) !== 0
          ? 2
          : (bits & BUILD_TORCH) !== 0
            ? 3
            : 0,
    gatherHeld: taken.gatherHeld,
  };
  handleEvents(stepWorld(world, STEP, simInput));
}

/** React to this frame's pressed keys: start, pause, restart. */
function handleActions(bits) {
  if (bits & RESTART) {
    if (screen === SCREEN_OVER || screen === SCREEN_WIN) startGame();
    return;
  }
  if (bits & CONFIRM) {
    if (screen === SCREEN_TITLE || screen === SCREEN_OVER || screen === SCREEN_WIN) startGame();
  }
  if (bits & PAUSE) {
    if (screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused — press P to resume.');
    } else if (screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce(HINT);
    }
  }
}

/** One animation frame: read input once, step the simulation, draw. */
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(Math.max((now - last) / 1000, 0), 0.25);
  last = now;
  const dir = input.direction();
  const taken = {
    bits: input.takeActions(),
    dx: dir.dx,
    dy: dir.dy,
    gatherHeld: input.gatherHeld(),
  };
  handleActions(taken.bits);
  if (screen === SCREEN_TITLE) {
    world.state.time = (world.state.time + dt) % DAY_LENGTH;
  }
  if (screen === SCREEN_PLAY) {
    acc += dt;
    let first = true;
    while (acc >= STEP && screen === SCREEN_PLAY) {
      step(taken, first);
      first = false;
      acc -= STEP;
    }
  } else {
    acc = 0;
  }
  renderer.draw(world.state, screen, best);
}

/** Stage a screenshot scene, paint it twice, then signal readiness. */
function runShot(name) {
  const staged = stageShot(name, world);
  screen = staged.screen;
  announce(`Shot ${name} — score ${staged.best.score}, ${staged.best.days} days survived.`);
  requestAnimationFrame(() => {
    renderer.draw(world.state, screen, best);
    requestAnimationFrame(() => {
      renderer.draw(world.state, screen, best);
      window.__shotReady = true;
    });
  });
}

/** Start the playable game. */
function runGame() {
  input = createInput(canvas);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused — press P to resume.');
    }
  });
  const unlock = () => unlockAudio();
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });
  last = performance.now();
  requestAnimationFrame(frame);
}

announce(`${HINT} — press Enter to start. Best score ${best.score}.`);
if (shotName) runShot(shotName);
else runGame();
