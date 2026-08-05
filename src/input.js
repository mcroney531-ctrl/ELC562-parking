/**
 * input.js — keyboard state, plus a bridge so on-screen buttons and keys drive the
 * same "virtual button" set. Everything in the sim is reachable by mouse/touch alone;
 * the keyboard is a shortcut, never the only route.
 */

const KEY_MAP = {
  ArrowUp: 'forward',
  KeyW: 'forward',
  ArrowDown: 'reverse',
  KeyS: 'reverse',
  Space: 'reverse',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
};

const TAP_MAP = {
  KeyM: 'mirror',
  KeyR: 'gear-R',
  KeyP: 'gear-P',
  KeyE: 'gear-D', // E for "drive" would collide with D = steer right
  Enter: 'confirm',
  KeyZ: 'undo',
};

export class Input {
  constructor(target = window) {
    this.held = new Set();
    this.virtual = new Set();
    this.onTap = () => {};
    target.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const held = KEY_MAP[e.code];
      if (held) {
        e.preventDefault();
        this.held.add(held);
        return;
      }
      const tap = TAP_MAP[e.code];
      if (tap) {
        e.preventDefault();
        this.onTap(tap);
      }
    });
    target.addEventListener('keyup', (e) => {
      const held = KEY_MAP[e.code];
      if (held) this.held.delete(held);
    });
    // Losing focus mid-reverse should stop the car, not run it into the curb.
    target.addEventListener('blur', () => this.held.clear());
  }

  /** On-screen hold buttons feed the same state as the keys. */
  setVirtual(name, down) {
    if (down) this.virtual.add(name);
    else this.virtual.delete(name);
  }

  clearVirtual() {
    this.virtual.clear();
  }

  is(name) {
    return this.held.has(name) || this.virtual.has(name);
  }

  /** -1 / 0 / +1 from a pair of opposing buttons. */
  axis(neg, pos) {
    return (this.is(pos) ? 1 : 0) - (this.is(neg) ? 1 : 0);
  }
}
