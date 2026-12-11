// Keyboard input for a turn-based roguelike. Movement keys (arrows, WASD, hjkl) are
// read as a direction each turn; one-shot keys (wait, rest, examine, use, the four
// encounter choices, confirm, pause) are queued as bit flags and taken once by the loop,
// so a press between two turns is never lost and never counted twice.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_WAIT = 4;
export const ACTION_REST = 8;
export const ACTION_EXAMINE = 16;
export const ACTION_USE = 32;
export const ACTION_FIGHT = 64;
export const ACTION_SCARE = 128;
export const ACTION_LURE = 256;
export const ACTION_RETREAT = 512;

const UP = new Set(['ArrowUp', 'KeyW', 'KeyK']);
const DOWN = new Set(['ArrowDown', 'KeyS', 'KeyJ']);
const LEFT = new Set(['ArrowLeft', 'KeyA', 'KeyH']);
const RIGHT = new Set(['ArrowRight', 'KeyD', 'KeyL']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const WAIT = new Set(['Period']);
const REST = new Set(['KeyR']);
const EXAMINE = new Set(['KeyX']);
const USE = new Set(['KeyU']);
const FIGHT = new Set(['Digit1']);
const SCARE = new Set(['Digit2']);
const LURE = new Set(['Digit3']);
const RETREAT = new Set(['Digit4']);

export function createInput() {
  let up = false;
  let down = false;
  let left = false;
  let right = false;
  let actions = 0;

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (event.repeat) return;
    else if (CONFIRM.has(event.code)) actions |= ACTION_CONFIRM;
    else if (PAUSE.has(event.code)) actions |= ACTION_PAUSE;
    else if (WAIT.has(event.code)) actions |= ACTION_WAIT;
    else if (REST.has(event.code)) actions |= ACTION_REST;
    else if (EXAMINE.has(event.code)) actions |= ACTION_EXAMINE;
    else if (USE.has(event.code)) actions |= ACTION_USE;
    else if (FIGHT.has(event.code)) actions |= ACTION_FIGHT;
    else if (SCARE.has(event.code)) actions |= ACTION_SCARE;
    else if (LURE.has(event.code)) actions |= ACTION_LURE;
    else if (RETREAT.has(event.code)) actions |= ACTION_RETREAT;
    else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    up = false;
    down = false;
    left = false;
    right = false;
  });

  return {
    /** The held movement direction, or null when none (or opposing keys) is held. */
    direction() {
      const dx = (right ? 1 : 0) - (left ? 1 : 0);
      const dy = (down ? 1 : 0) - (up ? 1 : 0);
      if (dx === 0 && dy === 0) return null;
      if (dx !== 0 && dy !== 0) return null;
      return { dx, dy };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
