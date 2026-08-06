/**
 * ui.js — the HUD, the floating PRNDL, and the steering indicator.
 *
 * Two pieces here are functional rather than decorative and are worth calling out:
 *
 *  - The PRNDL is the only way out of Phase 1. The learner has to consciously select
 *    R, exactly as they would have to in a real car. It is also what makes the
 *    troubleshoot layer reachable, because D is a real gear here, not an ornament.
 *
 *  - The steering indicator never shows a magnitude. It shows LEFT / STRAIGHT /
 *    RIGHT and the resulting tail swing, because "how much" is not a judgement this
 *    build ever asks the learner to make.
 */

import { STEER } from './vehicle.js';

const GEARS = ['P', 'R', 'N', 'D', 'L'];

/**
 * Activate on tap, click, or keyboard — including a tap made by a SECOND finger while
 * a first finger is holding something else down.
 *
 * Chromium only synthesises `click` for the primary touch point, so a click-only
 * handler silently does nothing when the learner keeps a thumb on REVERSE and taps
 * TURN with the other hand. That two-thumbed grip is the natural way to drive this
 * thing on a phone, so touch is handled on pointerdown and the compatibility click
 * that may follow is swallowed.
 */
function onActivate(btn, fn) {
  let fromTouch = false;
  btn.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' || btn.disabled) return;
    e.preventDefault();
    fromTouch = true;
    fn();
  });
  btn.addEventListener('click', () => {
    if (fromTouch) {
      fromTouch = false;
      return;
    }
    if (!btn.disabled) fn();
  });
}

/**
 * Where the lever sits for each gear, in the SVG's own user units.
 *
 * Travel down the gate is the translate. The rotate and scale are small on purpose:
 * they are there to sell the 3/4 perspective — a real lever leans and comes toward you
 * as it travels — and anything larger would fight the lighting baked into the artwork.
 * Rows are 19 units apart, matching the gate letters in index.html.
 */
const ROW = 19;
function leverTransform(index) {
  // Travel is purely along the gate. A sideways drift would look more three-quarter
  // but it walks the knob into the letter column at the bottom of the gate, and a
  // lever that occludes the thing it is pointing at is worse than a flatter one.
  return (
    `translate(0px, ${(index * ROW).toFixed(2)}px) ` +
    `rotate(${(-4 + index * 2).toFixed(2)}deg) ` +
    `scale(${(0.98 + index * 0.01).toFixed(3)})`
  );
}

export class Prndl {
  constructor(root, onSelect) {
    this.root = root;
    this.onSelect = onSelect;
    this.buttons = new Map();
    this.lever = root.querySelector('#prndl-lever');
    this.marker = root.querySelector('#prndl-marker');
    this.letters = new Map();
    for (const t of root.querySelectorAll('[data-letter]')) {
      this.letters.set(t.dataset.letter, t);
    }
    for (const g of GEARS) {
      const btn = root.querySelector(`[data-gear="${g}"]`);
      this.buttons.set(g, btn);
      onActivate(btn, () => this.onSelect(g));
    }
    // N and L exist so the control reads as a real gear selector rather than three
    // abstract buttons. They are inert in v1 and say so.
    for (const g of ['N', 'L']) {
      this.buttons.get(g).disabled = true;
      this.buttons.get(g).title = 'Not used in this exercise';
    }
    this.gear = 'P';
    this.enabled = new Set(['P']);
    this.render();
  }

  setGear(g) {
    this.gear = g;
    this.render();
  }

  /** Which gears the learner may select right now. */
  setEnabled(list) {
    this.enabled = new Set(list);
    this.render();
  }

  /** Draw attention to a gear without selecting it — used at the Phase 1 handoff. */
  prompt(g) {
    this.promptGear = g;
    this.render();
  }

  /**
   * Give every selectable gear a hit zone big enough for a thumb.
   *
   * Splitting the widget into five equal rows yields ~10px targets on a phone. But at
   * any moment at most three gears are selectable, so each enabled one is widened to
   * the midpoint of its nearest enabled neighbour, and the ends run to the edges.
   * Disabled gears keep their nominal row purely so focus and hover land somewhere
   * sensible; they take no pointer events, so the overlap costs nothing.
   */
  _layoutHits() {
    const centre = (i) => (i + 0.5) / GEARS.length;
    const live = GEARS.map((g, i) => ({ g, i })).filter(
      ({ g }) => g !== 'N' && g !== 'L' && this.enabled.has(g),
    );

    for (const [i, g] of GEARS.entries()) {
      if (live.some((e) => e.g === g)) continue;
      const btn = this.buttons.get(g);
      btn.style.top = `${(i / GEARS.length) * 100}%`;
      btn.style.height = `${(1 / GEARS.length) * 100}%`;
    }

    for (let k = 0; k < live.length; k++) {
      const top = k === 0 ? 0 : (centre(live[k - 1].i) + centre(live[k].i)) / 2;
      const bottom =
        k === live.length - 1 ? 1 : (centre(live[k].i) + centre(live[k + 1].i)) / 2;
      const btn = this.buttons.get(live[k].g);
      btn.style.top = `${top * 100}%`;
      btn.style.height = `${(bottom - top) * 100}%`;
    }
  }

  render() {
    const index = GEARS.indexOf(this.gear);

    // Artwork follows state; it never holds any of its own.
    if (index >= 0) {
      const t = leverTransform(index);
      this.lever.style.transform = t;
      // The row marker travels with the lever but must not lean or scale with it.
      this.marker.style.transform = `translate(0px, ${(index * ROW).toFixed(2)}px)`;
    }
    this.root.classList.toggle(
      'is-prompting',
      !!this.promptGear && this.enabled.has(this.promptGear),
    );

    for (const g of GEARS) {
      const btn = this.buttons.get(g);
      const usable = g !== 'N' && g !== 'L';
      btn.dataset.active = String(g === this.gear);

      const letter = this.letters.get(g);
      if (letter) {
        letter.dataset.state =
          g === this.gear ? 'active' : usable && this.enabled.has(g) ? 'idle' : 'off';
      }

      if (!usable) continue;
      btn.disabled = !this.enabled.has(g);
      btn.classList.toggle('is-prompt', this.promptGear === g && this.enabled.has(g));
    }

    this._layoutHits();
  }
}

const SWING_PATH = {
  // Tail-swing arrow, drawn from the back of the little car diagram.
  [STEER.RIGHT]: 'M42 86 Q60 86 68 76 M67.4 83.2 L68 76 L61.2 78.2',
  [STEER.LEFT]: 'M42 86 Q24 86 16 76 M16.6 83.2 L16 76 L22.8 78.2',
  [STEER.STRAIGHT]: '',
};

export class SteerIndicator {
  constructor(root) {
    this.root = root;
    this.wheels = root.querySelector('#steer-wheels');
    this.swing = root.querySelector('#steer-swing');
    this.label = root.querySelector('#steer-label');
    this.set(STEER.STRAIGHT);
  }

  set(sign) {
    if (sign === this.sign) return;
    this.sign = sign;
    // SVG rotation is clockwise; the car diagram points up, so a right lock (toward
    // the curb) is a positive rotation on screen.
    const deg = -sign * 30;
    for (const w of this.wheels.children) w.setAttribute('transform', `rotate(${deg})`);
    this.swing.setAttribute('d', SWING_PATH[sign] || '');
    this.root.classList.toggle('is-turned', sign !== STEER.STRAIGHT);
    this.label.textContent =
      sign === STEER.LEFT ? 'FULL LEFT' : sign === STEER.RIGHT ? 'FULL RIGHT' : 'STRAIGHT';
  }
}

export class Hud {
  constructor(doc) {
    this.phaseBadge = doc.getElementById('phase-badge');
    this.stepBadge = doc.getElementById('step-badge');
    this.title = doc.getElementById('step-title');
    this.coach = doc.getElementById('coach');
    this.chips = doc.getElementById('chips');
    this.actionsEl = doc.getElementById('actions');
    this.hintEl = doc.getElementById('hint');
    this.svBadge = doc.getElementById('simulview-badge');
    this.svNote = doc.getElementById('simulview-note');
    this.toastEl = doc.getElementById('toast');
    this.overlay = doc.getElementById('overlay');
    this.card = doc.getElementById('card');
    this.labels = doc.getElementById('labels');

    this.handlers = { action: () => {}, hold: () => {} };
    this._actionSig = '';
    this._btns = new Map();
    this._holdPointers = new Map(); // pointerId -> action id

    // Safety net for a press that starts on a button and ends anywhere else. It is
    // keyed on the pointer that actually started the hold, so releasing one finger
    // never cancels a hold being kept down by another — which is precisely the
    // two-thumbed case (hold REVERSE, tap TURN) this bar has to support.
    const endPointer = (e) => {
      const id = this._holdPointers.get(e.pointerId);
      if (id === undefined) return;
      this._holdPointers.delete(e.pointerId);
      const btn = this._btns.get(id);
      if (btn) btn.classList.remove('is-active');
      this.handlers.hold(id, false);
    };
    window.addEventListener('pointerup', endPointer);
    window.addEventListener('pointercancel', endPointer);
    this._toastTimer = 0;
    this._labelEls = new Map();
  }

  onAction(fn) {
    this.handlers.action = fn;
  }

  onHold(fn) {
    this.handlers.hold = fn;
  }

  setBeat({ phase, step, title, coach, tone }) {
    if (phase !== undefined) this.phaseBadge.textContent = phase;
    if (step === null) this.stepBadge.hidden = true;
    else if (step !== undefined) {
      this.stepBadge.hidden = false;
      this.stepBadge.textContent = step;
    }
    if (title !== undefined) this.title.textContent = title;
    if (coach !== undefined) this.coach.textContent = coach;
    this.coach.className = 'beat__coach' + (tone ? ` is-${tone}` : '');
  }

  setChips(list) {
    const sig = JSON.stringify(list);
    if (sig === this._chipSig) return;
    this._chipSig = sig;
    this.chips.innerHTML = '';
    for (const c of list) {
      const el = document.createElement('div');
      el.className = 'chip' + (c.tone ? ` chip--${c.tone}` : '');
      el.textContent = c.text;
      this.chips.appendChild(el);
    }
  }

  setHint(html) {
    this.hintEl.innerHTML = html;
  }

  /**
   * Declarative action bar, rebuilt by key rather than wholesale.
   *
   * REVERSE is a hold button and it survives every step transition. Blowing the bar
   * away and recreating it would destroy the node mid-press, so the pointerup would
   * never land and the car would reverse forever — which is exactly what happens on
   * touch when you hold reverse with one thumb and tap TURN with the other. Reusing
   * the node by id keeps the press alive across the transition, which is also the
   * correct behaviour: in a real car you do not stop rolling to turn the wheel.
   */
  setActions(list) {
    const sig = JSON.stringify(list);
    if (sig === this._actionSig) return;
    this._actionSig = sig;

    const keep = new Set(list.map((a) => a.id));
    for (const [id, btn] of this._btns) {
      if (keep.has(id)) continue;
      // Releasing before removal, so a hold can never be stranded by a rebuild.
      if (btn.classList.contains('is-active')) {
        for (const [pid, aid] of this._holdPointers) {
          if (aid === id) this._holdPointers.delete(pid);
        }
        this.handlers.hold(id, false);
      }
      btn.remove();
      this._btns.delete(id);
    }

    let i = 0;
    for (const a of list) {
      let btn = this._btns.get(a.id);
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        if (a.hold) {
          btn.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            if (btn.disabled) return;
            this._holdPointers.set(e.pointerId, a.id);
            btn.classList.add('is-active');
            this.handlers.hold(a.id, true);
          });
          // Release is handled by the window-level listener wired in the constructor,
          // so a press that drifts off the button still ends cleanly.
        } else {
          onActivate(btn, () => this.handlers.action(a.id));
        }
        this._btns.set(a.id, btn);
      }
      btn.className =
        'btn' + (a.kind ? ` btn--${a.kind}` : '') +
        (btn.classList.contains('is-active') ? ' is-active' : '');
      btn.innerHTML = a.sub
        ? `${a.label}<span class="btn__sub">${a.sub}</span>`
        : a.label;
      btn.disabled = !!a.disabled;
      // Only touch the DOM when the order genuinely differs. Re-inserting a node that
      // currently holds a pointer capture drops the capture, which reintroduces the
      // very stranding this method exists to prevent.
      if (this.actionsEl.children[i] !== btn) this.actionsEl.appendChild(btn);
      i += 1;
    }

    // Publish the action bar's height so the transient panels (rear-view inset,
    // Simulview badge, toasts) can sit above it. In portrait the bar wraps to two or
    // three rows depending on the step, so a fixed offset would bury them.
    this.measureActions();
  }

  /**
   * Republish the action bar's height. Called on rebuild and on resize, because
   * rotating the device rewraps the bar without changing its contents.
   */
  measureActions() {
    document.documentElement.style.setProperty(
      '--actions-h',
      `${this.actionsEl.offsetHeight}px`,
    );
  }

  setSimulview(on, note = '') {
    this.svBadge.hidden = !on;
    this.svNote.textContent = note;
  }

  toast(text, tone = '', ms = 2600) {
    this.toastEl.hidden = false;
    this.toastEl.className = 'toast' + (tone ? ` toast--${tone}` : '');
    this.toastEl.textContent = text;
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this.toastEl.hidden = true;
    }, ms);
  }

  showCard(html, wire) {
    this.card.innerHTML = html;
    this.overlay.hidden = false;
    if (wire) wire(this.card);
  }

  hideCard() {
    this.overlay.hidden = true;
  }

  // ---- world-anchored labels (Phase 1 diagram) ----------------------------

  /** items: [{ id, text, kind, x, y }] in sim-plane coords. */
  setLabels(items, project) {
    const seen = new Set();
    for (const it of items) {
      seen.add(it.id);
      let el = this._labelEls.get(it.id);
      if (!el) {
        el = document.createElement('div');
        this.labels.appendChild(el);
        this._labelEls.set(it.id, el);
      }
      el.className = `wlabel wlabel--${it.kind}`;
      if (el.textContent !== it.text) {
        el.textContent = it.text;
        el.dataset.w = ''; // force a re-measure on the next frame
      }
      // Measure once per text change rather than every frame — reading offsetWidth
      // forces a layout, and this runs inside the render loop.
      if (!el.dataset.w) el.dataset.w = String(el.offsetWidth);
      const half = Number(el.dataset.w) / 2 + 6;

      const p = project(it.x, it.y);
      const box = this.labels.getBoundingClientRect();
      // Keep labels on screen. A diagram label that has slid off the edge is worse
      // than one sitting a few pixels from its anchor — on a portrait phone the
      // street is wider than the viewport, so this is the common case, not the edge.
      el.style.opacity = p.visible ? '1' : '0';
      el.style.left = `${Math.min(Math.max(p.x, half), box.width - half)}px`;
      el.style.top = `${Math.min(Math.max(p.y, 14), box.height - 14)}px`;
    }
    for (const [id, el] of this._labelEls) {
      if (!seen.has(id)) {
        el.remove();
        this._labelEls.delete(id);
      }
    }
  }

  clearLabels() {
    for (const [, el] of this._labelEls) el.remove();
    this._labelEls.clear();
  }
}
