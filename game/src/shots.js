// shots.js — staged screenshot scenes for EMBERWOOD.
//
// Each scene plays the real rules forward from a fresh world, steered by a
// simple autopilot, so every frame is what short real play looks like. The
// same seed always gives the same frame: stageShot resets the world from its
// seed before staging. Open game/index.html?shot=<name>&seed=<n> to see one:
//   day   — morning gathering (the default when no name matches)
//   build — campfire + shelter raised in daylight
//   night — wolves circling the campfire light
//   dusk  — camp set at dusk, eating a berry
//
// stageShot returns { screen, best }: screen is the play screen and best is
// { score, days } — the run's score and days survived so far.

import { STEP, DAY_LENGTH, PLAYER } from './config.js';
import { stepWorld } from './world.js';
import { SCREEN_PLAY } from './render.js';

/** An input with every control released. */
function idleInput() {
  return { dx: 0, dy: 0, gather: false, attack: false, eat: false, build: 0, gatherHeld: false };
}

/** Normalised movement from the player toward (x, y), or zero once within `arrive`. */
function toward(state, x, y, arrive) {
  const dx = x - state.player.x;
  const dy = y - state.player.y;
  const d = Math.hypot(dx, dy);
  if (d <= arrive || d === 0) return { dx: 0, dy: 0 };
  return { dx: dx / d, dy: dy / d };
}

/** The nearest resource of `kind` that still has hits left, or null. */
function nearestOfKind(state, kind) {
  let best = null;
  let bestD = Infinity;
  for (const resource of state.resources) {
    if (resource.kind !== kind || !(resource.hits > 0)) continue;
    const d = Math.hypot(resource.x - state.player.x, resource.y - state.player.y);
    if (d < bestD) {
      bestD = d;
      best = resource;
    }
  }
  return best;
}

/** Stuck-escape memory for gatherStep (reset per staged scene). The pilot
 * walks straight at its target, so a resource square in the way can wedge
 * the player: the world's X-then-Y movement cannot slide around a head-on
 * obstacle. When the player is ordered to move but barely moves for ~0.5 s,
 * it sidesteps perpendicular to the blocked direction for a short while to
 * slide around the blocker. */
let stuckEscape = { x: 0, y: 0, still: 0, escape: 0, sx: 0, sy: 0 };

function resetStuckEscape(x, y) {
  stuckEscape = { x, y, still: 0, escape: 0, sx: 0, sy: 0 };
}

/** Walk to within gather range of `target`, then hold gather on it. */
function gatherStep(state, target) {
  if (!target) return idleInput();
  const d = Math.hypot(target.x - state.player.x, target.y - state.player.y);
  if (d <= PLAYER.gatherRange - 6) {
    // `gather` is the press that starts a gather; while one is already in
    // progress only the held key is needed to keep it going.
    const starting = !(state.gatherT > 0);
    stuckEscape.still = 0;
    return { dx: 0, dy: 0, gather: starting, attack: false, eat: false, build: 0, gatherHeld: true };
  }
  const move = toward(state, target.x, target.y, 0);
  if (stuckEscape.escape > 0) {
    stuckEscape.escape -= STEP;
    return { dx: stuckEscape.sx, dy: stuckEscape.sy, gather: false, attack: false, eat: false, build: 0, gatherHeld: false };
  }
  // Ordered to move, but barely moved: wedged against a resource.
  const moved = Math.hypot(state.player.x - stuckEscape.x, state.player.y - stuckEscape.y);
  if (moved < 1) {
    stuckEscape.still += 1;
    if (stuckEscape.still > 30) {
      stuckEscape.sx = move.dy;
      stuckEscape.sy = -move.dx;
      stuckEscape.escape = 0.7;
      stuckEscape.still = 0;
      return { dx: stuckEscape.sx, dy: stuckEscape.sy, gather: false, attack: false, eat: false, build: 0, gatherHeld: false };
    }
  } else {
    stuckEscape.still = 0;
  }
  stuckEscape.x = state.player.x;
  stuckEscape.y = state.player.y;
  return { dx: move.dx, dy: move.dy, gather: false, attack: false, eat: false, build: 0, gatherHeld: false };
}

/** Day autopilot: wood until 6, then berries until 4, then stone until 4, else grass. */
function dayPilot(state) {
  let target = null;
  if (state.inv.wood < 6) target = nearestOfKind(state, 'tree');
  else if (state.inv.berry < 4) target = nearestOfKind(state, 'bush');
  else if (state.inv.stone < 4) target = nearestOfKind(state, 'rock');
  else target = nearestOfKind(state, 'grass');
  if (!target) {
    target = nearestOfKind(state, 'tree') || nearestOfKind(state, 'bush')
      || nearestOfKind(state, 'rock') || nearestOfKind(state, 'grass');
  }
  return gatherStep(state, target);
}

/** Whether the world holds a building of `kind`. */
function hasBuilding(state, kind) {
  return state.buildings.some((b) => b.kind === kind);
}

/** Build autopilot: raise the fire, then the shelter beside it, gathering in between. */
function buildPilot(state) {
  const fire = state.buildings.find((b) => b.kind === 'fire');
  if (!fire && state.inv.wood >= 4 && state.inv.stone >= 2) {
    return { dx: 0, dy: 0, gather: false, attack: false, eat: false, build: 1, gatherHeld: false };
  }
  if (fire && !hasBuilding(state, 'shelter') && state.inv.wood >= 6 && state.inv.fiber >= 4) {
    const move = toward(state, fire.x, fire.y, 130);
    if (move.dx === 0 && move.dy === 0) {
      return { dx: 0, dy: 0, gather: false, attack: false, eat: false, build: 2, gatherHeld: false };
    }
    return { dx: move.dx, dy: move.dy, gather: false, attack: false, eat: false, build: 0, gatherHeld: false };
  }
  let target = null;
  if (state.inv.wood < 10) target = nearestOfKind(state, 'tree');
  else if (state.inv.fiber < 4) target = nearestOfKind(state, 'grass');
  else target = nearestOfKind(state, 'tree');
  if (!target) {
    target = nearestOfKind(state, 'grass') || nearestOfKind(state, 'tree')
      || nearestOfKind(state, 'rock') || nearestOfKind(state, 'bush');
  }
  return gatherStep(state, target);
}

/** Night autopilot: stand by the campfire while the wolves circle it. This is
 * a staged shot of wolves circling the firelight, so the player does not
 * swing: the wolves close inside axe range at ~3 s and, at 2 HP, two swings
 * would kill two of them before the frame is taken. */
function nightPilot(state) {
  const fire = state.buildings.find((b) => b.kind === 'fire');
  if (!fire) return idleInput();
  const move = toward(state, fire.x, fire.y, 70);
  return { dx: move.dx, dy: move.dy, gather: false, attack: false, eat: false, build: 0, gatherHeld: false };
}

/** Run `pilot` forward for `seconds` at the fixed step, stopping early when `stop` says so. */
function simulate(world, seconds, pilot, stop) {
  const state = world.state;
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i++) {
    stepWorld(world, STEP, pilot(state));
    if (stop && stop(state)) break;
  }
}

/** Reset `world` from its seed and stage the named screenshot scene. */
export function stageShot(name, world) {
  world.reset();
  const state = world.state;
  resetStuckEscape(state.player.x, state.player.y);
  state.phase = 'play';

  if (name === 'build') {
    state.time = 0.05 * DAY_LENGTH;
    Object.assign(state.inv, { wood: 6, stone: 2, berry: 2, fiber: 3, meat: 0 });
    simulate(world, 50, buildPilot, (s) => hasBuilding(s, 'fire') && hasBuilding(s, 'shelter'));
  } else if (name === 'night') {
    state.time = 0.8 * DAY_LENGTH;
    Object.assign(state.inv, { wood: 6, stone: 4, berry: 5, fiber: 3, meat: 1 });
    state.gathered = 12;
    state.built = 2;
    state.player.hunger = 62;
    state.player.hp = 84;
    state.player.torch = true;
    const px = state.player.x;
    const py = state.player.y;
    state.buildings.push({ kind: 'fire', x: px + 90, y: py + 40, seed: 2.5 });
    state.buildings.push({ kind: 'shelter', x: px - 130, y: py + 70, seed: 1.5 });
    const wolves = [
      [260, -180, 1, 3],
      [-300, -120, 3, 5],
      [180, 260, 5, 7],
    ];
    for (const [ox, oy, walkPhase, wolfSeed] of wolves) {
      state.wolves.push({ x: px + ox, y: py + oy, hp: 2, biteCd: 0, walkPhase, seed: wolfSeed });
    }
    state.nightSpawned = true;
    simulate(world, 4, nightPilot);
  } else if (name === 'dusk') {
    state.time = 0.68 * DAY_LENGTH;
    Object.assign(state.inv, { wood: 8, stone: 5, berry: 6, fiber: 4, meat: 2 });
    state.gathered = 14;
    state.built = 2;
    state.player.hunger = 45;
    state.player.hp = 96;
    const px = state.player.x;
    const py = state.player.y;
    state.buildings.push({ kind: 'fire', x: px + 80, y: py + 30, seed: 4.5 });
    state.buildings.push({ kind: 'shelter', x: px - 140, y: py + 60, seed: 0.5 });
    stepWorld(world, STEP, { dx: 0, dy: 0, gather: false, attack: false, eat: true, build: 0, gatherHeld: false });
    simulate(world, 2.5, () => idleInput());
  } else {
    simulate(world, 26, dayPilot);
  }

  return { screen: SCREEN_PLAY, best: { score: state.score, days: state.day - 1 } };
}
