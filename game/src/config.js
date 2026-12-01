// EMBERWOOD — Survive the Wild
// Shared tuning constants: view, world, timing, player, wolves, costs,
// yields, palette and time-of-day phases. No dependencies.

export const VIEW = { width: 1280, height: 720 };
export const WORLD = { width: 2560, height: 1600 };
export const STEP = 1 / 60;
export const DAY_LENGTH = 90;
export const WIN_DAY = 4;

export const PLAYER = {
  radius: 20,
  speed: 230,
  maxHp: 100,
  maxHunger: 100,
  attackRange: 92,
  attackCd: 0.45,
  invuln: 1.0,
  gatherRange: 84,
  gatherTime: 0.55,
};

export const HUNGER_DRAIN = 100 / 160;
export const BERRY_FOOD = 28;
export const MEAT_FOOD = 45;
export const STARVE_DPS = 2;

export const WOLF = {
  radius: 18,
  speed: 155,
  hp: 2,
  bite: 12,
  biteCd: 1.2,
  circleRadius: 178,
  fireRepel: 152,
};

export const COSTS = {
  fire: { wood: 4, stone: 2 },
  shelter: { wood: 6, fiber: 4 },
  torch: { wood: 2, fiber: 1 },
};

export const YIELD = {
  tree: 2,
  rock: 2,
  bush: 2,
  grass: 2,
};

export const HITS = {
  tree: 3,
  rock: 3,
  bush: 2,
  grass: 1,
};

export const BEST_KEY = 'emberwood.best';

export const PALETTE = {
  grass: '#5d8a46',
  grassDark: '#4c7439',
  grassLight: '#6f9a55',
  dirt: '#8a6b48',
  dirtDark: '#75593c',
  water: '#3d7ea6',
  waterLight: '#5aa3c4',
  treeTrunk: '#6b4a2f',
  treeLeaf: '#2f6b2a',
  treeLeafLight: '#3f8a35',
  rock: '#8d8d94',
  rockDark: '#6f6f77',
  berry: '#c0392b',
  bush: '#2e5d2a',
  fibre: '#a8c66c',
  player: '#e8b64c',
  playerCloak: '#3e6b8e',
  playerHood: '#2c4f6b',
  wolf: '#6e6e78',
  wolfDark: '#54545e',
  wolfEye: '#ff5a4e',
  fire: '#ff9d2e',
  fireCore: '#ffd23e',
  shelter: '#a9713f',
  shelterRoof: '#7d5230',
  panel: 'rgba(12, 18, 26, 0.78)',
  panelBorder: 'rgba(255, 255, 255, 0.28)',
  text: '#f2f5f0',
  muted: '#c8cfc2',
  hp: '#e5484d',
  hpBack: 'rgba(0, 0, 0, 0.55)',
  hunger: '#f5a623',
  day: '#ffd23e',
  night: '#7d9bd6',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

// Time-of-day phase for a fraction t in [0, 1) of the day.
// Returns { name, darkness } where darkness is 0 in full daylight.
export function phaseAt(t) {
  if (t < 0.08) {
    return { name: 'Dawn', darkness: 0.55 * (1 - t / 0.08) };
  }
  if (t < 0.62) {
    return { name: 'Day', darkness: 0 };
  }
  if (t < 0.72) {
    return { name: 'Dusk', darkness: 0.45 * ((t - 0.62) / 0.1) };
  }
  return { name: 'Night', darkness: 0.55 };
}
