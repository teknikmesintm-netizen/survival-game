// EMBERWOOD — Survive the Wild
// Keyboard + mouse input. Held keys steer the player every frame;
// newly-pressed keys become one-shot action bits that takeActions()
// hands out exactly once (a held key does not repeat an action).

export const CONFIRM = 1;
export const PAUSE = 2;
export const GATHER = 4;
export const ATTACK = 8;
export const EAT = 16;
export const BUILD_FIRE = 32;
export const BUILD_SHELTER = 64;
export const BUILD_TORCH = 128;
export const RESTART = 256;

// Key (event.code) -> action bit(s). Space both confirms and attacks.
const KEY_ACTIONS = {
  Space: CONFIRM | ATTACK,
  Enter: CONFIRM,
  KeyP: PAUSE,
  Escape: PAUSE,
  KeyE: GATHER,
  KeyQ: EAT,
  Digit1: BUILD_FIRE,
  Digit2: BUILD_SHELTER,
  Digit3: BUILD_TORCH,
  KeyR: RESTART,
};

// Keys whose browser default (scrolling) we suppress.
const PREVENT_DEFAULT = new Set([
  'Space',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);

export function createInput(canvas) {
  const held = new Set();
  const pressed = new Set();

  function onKeyDown(event) {
    if (PREVENT_DEFAULT.has(event.code)) event.preventDefault();
    if (event.repeat) return;
    held.add(event.code);
    const action = KEY_ACTIONS[event.code];
    if (action) pressed.add(action);
  }

  function onKeyUp(event) {
    held.delete(event.code);
  }

  function onPointerDown() {
    pressed.add(CONFIRM | ATTACK);
  }

  function onBlur() {
    held.clear();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('pointerdown', onPointerDown);

  // WASD / arrow keys into a normalised { dx, dy }.
  // Diagonals are scaled by sqrt(1/2) so they are no faster than straight.
  function direction() {
    let dx = 0;
    let dy = 0;
    if (held.has('KeyA') || held.has('ArrowLeft')) dx -= 1;
    if (held.has('KeyD') || held.has('ArrowRight')) dx += 1;
    if (held.has('KeyW') || held.has('ArrowUp')) dy -= 1;
    if (held.has('KeyS') || held.has('ArrowDown')) dy += 1;
    if (dx !== 0 && dy !== 0) {
      const scale = Math.sqrt(1 / 2);
      dx *= scale;
      dy *= scale;
    }
    return { dx, dy };
  }

  // Bitmask of actions pressed since the last call; clears the set.
  function takeActions() {
    let bits = 0;
    for (const action of pressed) bits |= action;
    pressed.clear();
    return bits;
  }

  // True while the gather key (E) is currently held down.
  function gatherHeld() {
    return held.has('KeyE');
  }

  return { direction, takeActions, gatherHeld };
}
