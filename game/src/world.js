// world.js — simulation for EMBERWOOD — Survive the Wild.
// Top-down 2D survival: day/night cycle, hunger, wolves, gathering, building.
// Vanilla JS, no libraries. Pure simulation; rendering lives in render.js.

import {
  WORLD,
  STEP,
  DAY_LENGTH,
  WIN_DAY,
  PLAYER,
  HUNGER_DRAIN,
  BERRY_FOOD,
  MEAT_FOOD,
  STARVE_DPS,
  WOLF,
  COSTS,
  YIELD,
  HITS,
  phaseAt,
} from './config.js';
import { createRandom, randFloat, randInt } from './random.js';

// STEP is the fixed simulation step (1/60 s); stepWorld receives dt per call,
// so STEP is kept as the canonical frame length for callers that need it.
void STEP;
void randInt;

// ---------------------------------------------------------------- events ---
export const EVENT_GATHER = 1;
export const EVENT_HIT = 2;
export const EVENT_OVER = 4;
export const EVENT_WIN = 8;
export const EVENT_BUILD = 16;
export const EVENT_EAT = 32;
export const EVENT_KILL = 64;
export const EVENT_SWING = 128;

// ------------------------------------------------------------ constants ----
const SPAWN_X = WORLD.width / 2;
const SPAWN_Y = WORLD.height / 2;
const POND = { x: 560, y: 430, rx: 200, ry: 125 };

// Collision radii (added to the player radius for solid objects).
const RES_RADIUS = { tree: 22, rock: 24, bush: 20, grass: 8, stump: 18 };
const BUILD_RADIUS = { fire: 22, shelter: 44 };

// Resource kind -> inventory item it yields.
const RES_ITEM = { tree: 'wood', rock: 'stone', bush: 'berry', grass: 'fiber' };
// Particle burst colours per resource kind.
const RES_COLOR = {
  tree: '#58b368',
  rock: '#9aa0a6',
  bush: '#e05252',
  grass: '#a8d88a',
};

// Hunger drain is a per-second rate (100 hunger per 160 s).
const HUNGER_RATE =
  typeof HUNGER_DRAIN === 'number'
    ? HUNGER_DRAIN
    : HUNGER_DRAIN.amount / HUNGER_DRAIN.seconds;

// ------------------------------------------------------------- helpers -----
function dist(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// Yield entry for a resource kind: { item, n }. YIELD maps a kind to a plain
// number (with RES_ITEM giving the item) or to a single-key { item: n } map.
function yieldEntry(kind) {
  const y = YIELD[kind];
  if (typeof y === 'number') return { item: RES_ITEM[kind], n: y };
  const keys = Object.keys(y);
  return { item: keys[0], n: y[keys[0]] };
}

function canAfford(state, cost) {
  for (const k of Object.keys(cost)) {
    if ((state.inv[k] || 0) < cost[k]) return false;
  }
  return true;
}

function payCost(state, cost) {
  for (const k of Object.keys(cost)) state.inv[k] -= cost[k];
}

// ------------------------------------------------------- world generation --
function generate(rng) {
  const resources = [];

  function place(kind, count, minSpawnDist) {
    for (let i = 0; i < count; i++) {
      let spot = null;
      for (let t = 0; t < count * 30; t++) {
        const x = randFloat(rng, 70, WORLD.width - 70);
        const y = randFloat(rng, 70, WORLD.height - 70);
        if (dist(x, y, SPAWN_X, SPAWN_Y) < minSpawnDist) continue;
        const pdx = x - POND.x;
        const pdy = y - POND.y;
        const inPond =
          (pdx / (POND.rx + 30)) * (pdx / (POND.rx + 30)) +
            (pdy / (POND.ry + 30)) * (pdy / (POND.ry + 30)) <=
          1;
        if (inPond) continue;
        let tooClose = false;
        for (const r of resources) {
          if (dist(x, y, r.x, r.y) < 64) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;
        spot = { x, y };
        break;
      }
      if (spot) {
        resources.push({
          kind,
          x: spot.x,
          y: spot.y,
          hits: HITS[kind],
          sway: randFloat(rng, 0, Math.PI * 2),
          tint: randFloat(rng, 0.85, 1.15),
        });
      }
    }
  }

  place('tree', 46, 240);
  place('rock', 26, 220);
  place('bush', 20, 200);
  place('grass', 60, 180);

  const patches = [];
  for (let i = 0; i < 90; i++) {
    patches.push({
      x: randFloat(rng, 40, WORLD.width - 40),
      y: randFloat(rng, 40, WORLD.height - 40),
      r: randFloat(rng, 18, 60),
      dark: randFloat(rng, 0, 1) < 0.5,
    });
  }

  const flowers = [];
  for (let i = 0; i < 42; i++) {
    flowers.push({
      x: randFloat(rng, 40, WORLD.width - 40),
      y: randFloat(rng, 40, WORLD.height - 40),
      color: randFloat(rng, 0, 1) < 0.5 ? 'yellow' : 'pink',
    });
  }

  return { resources, patches, flowers };
}

// ------------------------------------------------------------ createWorld --
export function createWorld(seed) {
  const world = {
    seed,
    state: null,
    reset() {
      const rng = createRandom(seed);
      const gen = generate(rng);
      world.state = {
        rng,
        time: 0,
        day: 1,
        phase: 'title',
        cause: '',
        player: {
          x: SPAWN_X,
          y: SPAWN_Y,
          faceX: 0,
          faceY: 1,
          hp: PLAYER.maxHp,
          hunger: PLAYER.maxHunger,
          attackCd: 0,
          swingT: 0,
          invuln: 0,
          torch: false,
          walkPhase: 0,
          moving: false,
        },
        inv: { wood: 0, stone: 0, berry: 0, fiber: 0, meat: 0 },
        pond: { x: POND.x, y: POND.y, rx: POND.rx, ry: POND.ry },
        resources: gen.resources,
        patches: gen.patches,
        flowers: gen.flowers,
        buildings: [],
        wolves: [],
        particles: [],
        floats: [],
        gatherT: 0,
        gatherTarget: null,
        nightSpawned: false,
        emberT: 0,
        score: 0,
        gathered: 0,
        kills: 0,
        built: 0,
        shake: 0,
      };
    },
  };
  world.reset();
  return world;
}

// ---------------------------------------------------------- queries --------
export function nearestResource(state) {
  const p = state.player;
  let best = null;
  let bestD = PLAYER.gatherRange;
  for (const r of state.resources) {
    if (r.hits <= 0) continue;
    const d = dist(p.x, p.y, r.x, r.y);
    if (d <= bestD) {
      best = r;
      bestD = d;
    }
  }
  return best;
}

export function inFirelight(state) {
  const p = state.player;
  for (const b of state.buildings) {
    if (b.kind !== 'fire') continue;
    if (dist(p.x, p.y, b.x, b.y) < WOLF.fireRepel) return true;
  }
  return false;
}

// ------------------------------------------------- floats and particles ----
function addFloat(state, x, y, text, color = '#ffffff') {
  state.floats.push({ x, y, text, color, life: 1.4 });
}

function burst(state, x, y, color, n) {
  const rng = state.rng;
  for (let i = 0; i < n; i++) {
    const a = randFloat(rng, 0, Math.PI * 2);
    const sp = randFloat(rng, 0.4, 1.0) * 140;
    state.particles.push({
      x,
      y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 60,
      life: randFloat(rng, 0.5, 0.9),
      maxLife: 0.9,
      size: randFloat(rng, 2, 5),
      color,
      gravity: 160,
    });
  }
}

// -------------------------------------------------------------- gather -----
function tryGather(state, res) {
  const { item, n } = yieldEntry(res.kind);
  state.inv[item] = (state.inv[item] || 0) + n;
  res.hits -= 1;
  state.gathered += 1;
  addFloat(state, res.x, res.y - 30, `+${n} ${item}`);
  burst(state, res.x, res.y, RES_COLOR[res.kind] || '#ffffff', 10);
  if (res.hits <= 0) {
    if (res.kind === 'tree') {
      res.kind = 'stump';
      res.hits = 0;
    } else {
      const i = state.resources.indexOf(res);
      if (i >= 0) state.resources.splice(i, 1);
    }
  }
  return EVENT_GATHER;
}

// --------------------------------------------------------------- build -----
function tryBuild(state, which) {
  const p = state.player;

  // 3 = torch: lights the player's torch, no placement needed.
  if (which === 3) {
    if (p.torch) return 0;
    const cost = COSTS.torch;
    if (!canAfford(state, cost)) return 0;
    payCost(state, cost);
    p.torch = true;
    state.built += 1;
    addFloat(state, p.x, p.y - 34, 'Torch lit!');
    burst(state, p.x, p.y, '#ff9a3c', 12);
    return EVENT_BUILD;
  }

  const kind = which === 1 ? 'fire' : 'shelter';
  const cost = COSTS[kind];
  if (!canAfford(state, cost)) return 0;

  // Try 8 directions around the player (facing direction first, 45-degree
  // steps) so a shelter is never refused forever just because the spot ahead
  // of the player sits too close to the campfire.
  const baseAngle = Math.atan2(p.faceY, p.faceX);
  let spot = null;
  for (let k = 0; k < 8; k++) {
    const a = baseAngle + (k * Math.PI) / 4;
    const sx = clamp(p.x + Math.cos(a) * 84, 60, WORLD.width - 60);
    const sy = clamp(p.y + Math.sin(a) * 84, 60, WORLD.height - 60);
    let clear = true;
    for (const b of state.buildings) {
      if (dist(sx, sy, b.x, b.y) < 90) {
        clear = false;
        break;
      }
    }
    if (clear) {
      for (const r of state.resources) {
        if (dist(sx, sy, r.x, r.y) < 56) {
          clear = false;
          break;
        }
      }
    }
    if (clear) {
      spot = { x: sx, y: sy };
      break;
    }
  }
  if (!spot) return 0;

  payCost(state, cost);
  state.buildings.push({
    kind,
    x: spot.x,
    y: spot.y,
    seed: randFloat(state.rng, 0, Math.PI * 2),
    lit: kind === 'fire',
  });
  state.built += 1;
  addFloat(
    state,
    spot.x,
    spot.y - 34,
    kind === 'fire' ? 'Campfire built!' : 'Shelter built!',
  );
  burst(state, spot.x, spot.y, '#ff9a3c', 14);
  return EVENT_BUILD;
}

// ----------------------------------------------------------------- eat -----
function tryEat(state) {
  const p = state.player;
  if (state.inv.berry > 0) {
    state.inv.berry -= 1;
    p.hunger = Math.min(PLAYER.maxHunger, p.hunger + BERRY_FOOD);
    addFloat(state, p.x, p.y - 34, `+${BERRY_FOOD} hunger`, '#9be29b');
    return EVENT_EAT;
  }
  if (state.inv.meat > 0) {
    state.inv.meat -= 1;
    p.hunger = Math.min(PLAYER.maxHunger, p.hunger + MEAT_FOOD);
    addFloat(state, p.x, p.y - 34, `+${MEAT_FOOD} hunger`, '#9be29b');
    return EVENT_EAT;
  }
  return 0;
}

// --------------------------------------------------------------- wolves ----
function spawnWolves(state) {
  const p = state.player;
  const n = 1 + state.day;
  for (let i = 0; i < n; i++) {
    const a = randFloat(state.rng, 0, Math.PI * 2);
    const d = randFloat(state.rng, 520, 740);
    state.wolves.push({
      x: clamp(p.x + Math.cos(a) * d, 50, WORLD.width - 50),
      y: clamp(p.y + Math.sin(a) * d, 50, WORLD.height - 50),
      hp: WOLF.hp,
      biteCd: 0,
      walkPhase: randFloat(state.rng, 0, Math.PI * 2),
      seed: randFloat(state.rng, 0, Math.PI * 2),
    });
  }
  addFloat(state, p.x, p.y - 40, 'Wolves are near…');
  state.nightSpawned = true;
}

// Returns true when a wolf bit the player this step.
function updateWolves(state, dt) {
  const p = state.player;
  let hit = false;
  const inLight = inFirelight(state);

  for (const w of state.wolves) {
    w.biteCd = Math.max(0, w.biteCd - dt);
    w.walkPhase += dt * 8;
    const dx = p.x - w.x;
    const dy = p.y - w.y;
    const d = Math.hypot(dx, dy) || 1;
    const ux = dx / d;
    const uy = dy / d;
    let mx;
    let my;
    if (inLight) {
      // Circle the player at the circle radius instead of closing in,
      // at 65% speed, with a slow sideways drift.
      const tx = p.x + ux * WOLF.circleRadius;
      const ty = p.y + uy * WOLF.circleRadius;
      const tdx = tx - w.x;
      const tdy = ty - w.y;
      const td = Math.hypot(tdx, tdy) || 1;
      mx = (tdx / td) * WOLF.speed * 0.65 + -uy * 40;
      my = (tdy / td) * WOLF.speed * 0.65 + ux * 40;
    } else {
      // Chase the player with a sideways wobble.
      const wob = Math.sin(state.time * 2 + w.seed) * 0.35;
      mx = (ux + -uy * wob) * WOLF.speed;
      my = (uy + ux * wob) * WOLF.speed;
    }
    w.x += mx * dt;
    w.y += my * dt;

    // Campfires repel wolves within the repel distance.
    for (const b of state.buildings) {
      if (b.kind !== 'fire') continue;
      const fdx = w.x - b.x;
      const fdy = w.y - b.y;
      const fd = Math.hypot(fdx, fdy);
      if (fd > 0 && fd < WOLF.fireRepel) {
        const push = 220 * (1 - fd / WOLF.fireRepel) * dt;
        w.x += (fdx / fd) * push;
        w.y += (fdy / fd) * push;
      }
    }
    w.x = clamp(w.x, 30, WORLD.width - 30);
    w.y = clamp(w.y, 30, WORLD.height - 30);

    // Bite when close, ready, and the player is not invulnerable.
    const bdx = p.x - w.x;
    const bdy = p.y - w.y;
    const bd = Math.hypot(bdx, bdy);
    if (bd < 34 && w.biteCd <= 0 && p.invuln <= 0) {
      w.biteCd = WOLF.biteCd;
      p.hp -= WOLF.bite;
      p.invuln = PLAYER.invuln;
      state.shake = 7;
      const kx = bd > 0 ? bdx / bd : 0;
      const ky = bd > 0 ? bdy / bd : 1;
      p.x = clamp(p.x + kx * 42, 30, WORLD.width - 30);
      p.y = clamp(p.y + ky * 42, 30, WORLD.height - 30);
      addFloat(state, p.x, p.y - 34, `-${WOLF.bite}`, '#ff6b6b');
      burst(state, p.x, p.y, '#e05252', 10);
      hit = true;
    }
  }

  // Push wolves apart when they get closer than 36 px.
  for (let i = 0; i < state.wolves.length; i++) {
    for (let j = i + 1; j < state.wolves.length; j++) {
      const a = state.wolves[i];
      const b = state.wolves[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d > 0 && d < 36) {
        const push = (36 - d) / 2;
        const ux = dx / d;
        const uy = dy / d;
        a.x -= ux * push;
        a.y -= uy * push;
        b.x += ux * push;
        b.y += uy * push;
      }
    }
  }
  return hit;
}

// ----------------------------------------------------------- collision -----
// True when point (x, y) would overlap a solid resource (grass is not solid)
// or a building, treating the player as a circle of PLAYER.radius.
function collides(state, x, y) {
  for (const r of state.resources) {
    if (r.kind === 'grass') continue;
    const rr = RES_RADIUS[r.kind] + PLAYER.radius;
    if (dist(x, y, r.x, r.y) < rr) return true;
  }
  for (const b of state.buildings) {
    const rr = BUILD_RADIUS[b.kind] + PLAYER.radius;
    if (dist(x, y, b.x, b.y) < rr) return true;
  }
  return false;
}

// ------------------------------------------------------------ stepWorld ----
export function stepWorld(world, dt, input) {
  const state = world.state;
  let events = 0;

  // Always animate: particles move under gravity and fade, floating texts
  // rise and fade, screen shake decays — even outside 'play'.
  for (const pt of state.particles) {
    pt.vy += pt.gravity * dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.life -= dt;
  }
  state.particles = state.particles.filter((pt) => pt.life > 0);
  for (const f of state.floats) {
    f.y -= 26 * dt;
    f.life -= dt;
  }
  state.floats = state.floats.filter((f) => f.life > 0);
  if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 20);

  if (state.phase !== 'play') return 0;

  const p = state.player;

  // Decay action timers.
  p.attackCd = Math.max(0, p.attackCd - dt);
  p.invuln = Math.max(0, p.invuln - dt);
  p.swingT = Math.max(0, p.swingT - dt);

  // Advance the clock; night spawns wolves, the day wrap starts a new day.
  const prevTod = (state.time % DAY_LENGTH) / DAY_LENGTH;
  state.time += dt;
  const tod = (state.time % DAY_LENGTH) / DAY_LENGTH;
  if (!state.nightSpawned && prevTod < 0.72 && tod >= 0.72) {
    spawnWolves(state);
  }
  if (state.time >= state.day * DAY_LENGTH) {
    state.day += 1;
    state.nightSpawned = false;
    state.wolves = [];
    addFloat(state, p.x, p.y - 40, `Day ${state.day} — dawn breaks`);
    if (state.day >= WIN_DAY) {
      state.phase = 'win';
      return events | EVENT_WIN;
    }
  }

  // Hunger drains; at 0 hunger the player starves, otherwise standing near
  // a campfire or shelter regenerates HP (shelter is the better rate).
  p.hunger = Math.max(0, p.hunger - HUNGER_RATE * dt);
  if (p.hunger <= 0) {
    p.hp -= STARVE_DPS * dt;
  } else {
    let regen = 0;
    for (const b of state.buildings) {
      const d = dist(p.x, p.y, b.x, b.y);
      if (b.kind === 'fire' && d < 170) regen = Math.max(regen, 1.2);
      if (b.kind === 'shelter' && d < 130) regen = Math.max(regen, 2.5);
    }
    if (regen > 0) p.hp = Math.min(PLAYER.maxHp, p.hp + regen * dt);
  }
  if (p.hp <= 0) {
    p.hp = 0;
    state.phase = 'over';
    state.cause = p.hunger <= 0 ? 'starved' : 'wolves';
    return events | EVENT_OVER;
  }

  // Movement: facing follows the input direction; X then Y so the player
  // slides along solid objects instead of sticking.
  const ix = input.dx || 0;
  const iy = input.dy || 0;
  const len = Math.hypot(ix, iy);
  p.moving = len > 0;
  if (len > 0) {
    const nx = ix / len;
    const ny = iy / len;
    p.faceX = nx;
    p.faceY = ny;
    p.walkPhase += dt * 10;
    const tx = clamp(p.x + nx * PLAYER.speed * dt, 30, WORLD.width - 30);
    if (!collides(state, tx, p.y)) p.x = tx;
    const ty = clamp(p.y + ny * PLAYER.speed * dt, 30, WORLD.height - 30);
    if (!collides(state, p.x, ty)) p.y = ty;
  }

  // Gathering: hold E near a resource; the target must stay the nearest one.
  const near = nearestResource(state);
  if (state.gatherTarget) {
    if (!near || near !== state.gatherTarget || !input.gatherHeld) {
      state.gatherTarget = null;
      state.gatherT = 0;
    } else {
      state.gatherT -= dt;
      if (state.gatherT <= 0) {
        events |= tryGather(state, state.gatherTarget);
        state.gatherTarget = null;
        state.gatherT = 0;
        if (input.gatherHeld) {
          const again = nearestResource(state);
          if (again) {
            state.gatherTarget = again;
            state.gatherT = PLAYER.gatherTime;
          }
        }
      }
    }
  } else if ((input.gather || input.gatherHeld) && near) {
    state.gatherTarget = near;
    state.gatherT = PLAYER.gatherTime;
  }

  // Attack: one swing hits every wolf in range; a kill drops 1 meat.
  if (input.attack && p.attackCd <= 0) {
    p.attackCd = PLAYER.attackCd;
    p.swingT = 0.25;
    events |= EVENT_SWING;
    for (let i = state.wolves.length - 1; i >= 0; i--) {
      const w = state.wolves[i];
      const d = dist(p.x, p.y, w.x, w.y);
      if (d <= PLAYER.attackRange) {
        w.hp -= 1;
        const ux = d > 0 ? (w.x - p.x) / d : 0;
        const uy = d > 0 ? (w.y - p.y) / d : 1;
        w.x = clamp(w.x + ux * 60, 30, WORLD.width - 30);
        w.y = clamp(w.y + uy * 60, 30, WORLD.height - 30);
        burst(state, w.x, w.y, '#ffd166', 8);
        if (w.hp <= 0) {
          state.wolves.splice(i, 1);
          state.kills += 1;
          state.inv.meat = (state.inv.meat || 0) + 1;
          addFloat(state, w.x, w.y - 24, '+1 meat');
          events |= EVENT_KILL;
        }
      }
    }
  }

  // Eat and build through the helpers.
  if (input.eat) events |= tryEat(state);
  if (input.build) events |= tryBuild(state, input.build);

  // Campfire embers: every 0.12 s each lit fire spawns a rising ember.
  state.emberT -= dt;
  if (state.emberT <= 0) {
    state.emberT = 0.12;
    for (const b of state.buildings) {
      if (b.kind !== 'fire') continue;
      state.particles.push({
        x: b.x + randFloat(state.rng, -14, 14),
        y: b.y - 8,
        vx: randFloat(state.rng, -8, 8),
        vy: randFloat(state.rng, -70, -40),
        life: 0.9,
        maxLife: 0.9,
        size: randFloat(state.rng, 2, 4),
        color: '#ff9a3c',
        gravity: -30,
      });
    }
  }

  // Wolves hunt at night; a bite can end the game.
  if (state.wolves.length > 0) {
    const hit = updateWolves(state, dt);
    if (hit) events |= EVENT_HIT;
    if (p.hp <= 0) {
      p.hp = 0;
      state.phase = 'over';
      state.cause = 'wolves';
      return events | EVENT_OVER;
    }
  }

  state.score =
    (state.day - 1) * 100 + state.kills * 25 + state.gathered * 2 + state.built * 30;
  return events;
}

// ------------------------------------------------------------- clockOf -----
export function clockOf(state) {
  const tod = (state.time % DAY_LENGTH) / DAY_LENGTH;
  const pa = phaseAt(tod);
  return { tod, phase: pa.phase ?? pa.name, darkness: pa.darkness };
}
