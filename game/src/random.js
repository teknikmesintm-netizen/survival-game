// EMBERWOOD — Survive the Wild
// Seeded RNG (mulberry32) so world generation and screenshot stagings
// are reproducible from a single seed. No dependencies.

// Standard mulberry32: state is kept as an unsigned 32-bit integer.
// Each call adds 0x6D2B79F5, mixes with Math.imul and xor-shifts
// (15, 7, 14), and returns a float in [0, 1).
export function createRandom(seed) {
  let state = seed >>> 0;
  return function random() {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Integer in [min, max], inclusive on both ends.
export function randInt(random, min, max) {
  return min + Math.floor(random() * (max - min + 1));
}

// Float in [min, max).
export function randFloat(random, min, max) {
  return min + random() * (max - min);
}

// Pick one element from a non-empty list, uniformly.
export function pick(random, list) {
  return list[Math.floor(random() * list.length)];
}
