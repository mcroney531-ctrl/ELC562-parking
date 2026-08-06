/**
 * landing.js — the cover screen that sits in front of the explainer card.
 *
 * The background is not an image. It is the sim's own street, rendered live from a
 * top-down daylight camera, with the target spot outlined and the manoeuvre drawn as a
 * path. Two reasons that beats a bitmap: the build stays a folder of static files with
 * nothing to fetch, and the street on the cover is literally the street you are about
 * to park on.
 *
 * The path is integrated from the same kinematics the sim runs, so the line on the
 * cover is the manoeuvre. Note the mock drew it as a forward curve into the bay, which
 * is a drive-in rather than a parallel park — the first picture a learner sees should
 * not be the wrong technique, so this one reverses.
 *
 * The left panel is a slot. Everything in it comes from PANELS below, and the tab bar
 * swaps which entry is showing, so restyling or rewriting the cover never touches the
 * sim.
 */

import { CAR, STREET, SPEED, PHASE2 } from './config.js';
import { Vehicle, STEER } from './vehicle.js';
import { TROUBLE } from './phase2.js';
import { toDeg } from './geometry.js';

const ICONS = {
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  path: 'M6 20c0-6 5-6 5-11a3 3 0 1 0-6 0M13 4c4 0 5 3 5 6s-1 6-5 6',
  shield: 'M12 3l7 3v6c0 4-3 7-7 8-4-1-7-4-7-8V6l7-3zM9 12l2 2 4-4',
  wheel: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 3v5M8.5 14.5L5 18M15.5 14.5L19 18',
  warn: 'M12 4l9 16H3l9-16zM12 10v4M12 17h.01',
  check: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12l3 3 5-6',
  map: 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14',
  cap: 'M12 5l9 4-9 4-9-4 9-4zM7 11v4c0 1.5 2.2 3 5 3s5-1.5 5-3v-4',
};

/** Turn the troubleshoot copy into cover content, so there is one source of truth. */
function mistakeRows() {
  return [
    ['wrong-way', 'Turning the wrong way'],
    ['too-far', 'Ending up wide of the curb'],
    ['too-close-behind', 'Running out of room behind'],
    ['curb-strike', 'Clipping the curb'],
  ].map(([key, title]) => ({
    icon: 'warn',
    title,
    // First sentence of what the sim itself says when it happens.
    sub: `${TROUBLE[key].coach.split(/(?<=\.)\s/)[0]}`,
  }));
}

const PANELS = {
  overview: {
    eyebrow: 'DRIVER SKILLS MODULE',
    title: 'Parallel Parking',
    sub: 'Two judgements, practised until they are yours.',
    rows: [
      { icon: 'list', title: 'Clear Instructions', sub: 'One decision per beat' },
      { icon: 'path', title: 'Visual Path', sub: 'See where the car will go' },
      { icon: 'shield', title: 'Real-World Skills', sub: 'Built for real driving' },
    ],
    footer: 'Build skills. Drive with confidence.',
  },
  steps: {
    eyebrow: 'THE MANOEUVRE',
    title: 'Three beats',
    sub: 'Line up, then reverse in three moves.',
    rows: [
      { icon: 'wheel', title: 'Reverse straight', sub: 'Judge the moment, then crank the wheel' },
      { icon: 'path', title: 'Full lock, ride it round', sub: 'Let the tail swing to about forty-five degrees' },
      { icon: 'check', title: 'Straighten and level out', sub: 'The wheel comes back the other way on its own' },
    ],
    footer: 'The wheel only ever goes to full lock. You choose when and which way.',
  },
  mistakes: {
    eyebrow: 'WHAT GOES WRONG',
    title: 'Common mistakes',
    sub: 'Each one is recoverable. The sim will say so when it happens.',
    rows: mistakeRows(),
    footer: 'None of these end the exercise — you correct and carry on.',
  },
  tips: {
    eyebrow: 'WORTH KNOWING',
    title: 'Tips',
    sub: 'The cues that make the difference.',
    rows: [
      { icon: 'check', title: 'Level the rear bumpers', sub: 'That is the trigger point, not the mirror' },
      { icon: 'wheel', title: 'Wheels follow the tail', sub: 'Turn them the way you want the back of the car to go' },
      { icon: 'shield', title: 'Go slowly', sub: 'Every decision gets easier at walking pace' },
    ],
    footer: 'Check your mirror before you commit. Every time.',
  },
};

const TABS = [
  ['overview', 'Overview', 'map'],
  ['steps', 'Steps', 'wheel'],
  ['mistakes', 'Common Mistakes', 'warn'],
  ['tips', 'Tips', 'check'],
];

const svgIcon = (name, cls) =>
  `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;

/**
 * The manoeuvre, sampled from the real model rather than drawn by hand.
 * Returns body-centre points in the sim plane, from the aligned start pose into the bay.
 */
export function heroPath(world) {
  const car = new Vehicle();
  car.reset(world.targetAlignX, STREET.laneY, 0);
  const pts = [{ x: car.x, y: car.y }];
  const dt = 1 / 60;
  const v = SPEED.reverse;
  // A textbook run: a short straight beat, full lock to ~40 degrees, straight, level out.
  let travelled = 0;
  let sinceStraight = 0;
  let stage = 1;
  for (let i = 0; i < 6000; i++) {
    if (stage === 1) {
      car.steerSign = STEER.STRAIGHT;
      if (travelled >= 0.4) {
        stage = 2;
        car.steerSign = STEER.RIGHT;
      }
    } else if (stage === 2) {
      if (toDeg(Math.abs(car.heading)) >= 40) {
        stage = 3;
        car.steerSign = STEER.STRAIGHT;
        sinceStraight = 0;
      }
    } else if (stage === 3) {
      if (sinceStraight >= 0.9) {
        stage = 4;
        car.steerSign = STEER.LEFT;
      }
    } else if (Math.abs(car.heading) <= PHASE2.levelOutDoneHeading) {
      break;
    }
    car.step(-v, dt);
    travelled += v * dt;
    if (stage === 3) sinceStraight += v * dt;
    if (i % 6 === 0) pts.push({ x: car.x, y: car.y });
  }
  pts.push({ x: car.x, y: car.y });
  return pts;
}

export class Landing {
  /** @param {{root: HTMLElement, onStart: () => void, project: (x:number,y:number)=>any}} opts */
  constructor({ root, onStart, project }) {
    this.root = root;
    this.onStart = onStart;
    this.project = project;
    this.tab = 'overview';
    this.pin = root.querySelector('#landing-pin');
    this.panel = root.querySelector('#landing-panel');
    this.tabsEl = root.querySelector('#landing-tabs');
    this._buildTabs();
    this.renderPanel();

    // Publish the tab bar's real height. It is not a constant: the bar carries
    // env(safe-area-inset-bottom), so a phone with a gesture bar makes it taller than
    // any number hardcoded here, and the panel ends up sitting on top of it.
    const publish = () => {
      document.documentElement.style.setProperty(
        '--ltabs-h',
        `${Math.round(this.tabsEl.getBoundingClientRect().height)}px`,
      );
    };
    this._publishTabsHeight = publish;
    publish();
    // border-box, not the default content-box: the safe-area inset arrives as padding,
    // and a content-box observer never sees it change.
    if (window.ResizeObserver) {
      new ResizeObserver(publish).observe(this.tabsEl, { box: 'border-box' });
    }
    window.addEventListener('resize', publish);
  }

  get visible() {
    return !this.root.hidden;
  }

  show() {
    this.root.hidden = false;
    // Measured only once visible — a hidden element has no height to report.
    this._publishTabsHeight();
  }

  hide() {
    this.root.hidden = true;
  }

  _buildTabs() {
    this.tabsEl.innerHTML = TABS.map(
      ([id, label, icon]) => `
        <button class="ltab" type="button" data-tab="${id}"
                aria-pressed="${id === this.tab}">
          ${svgIcon(icon, 'ltab__icon')}
          <span class="ltab__label">${label}</span>
        </button>`,
    ).join('');
    this.tabsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tab]');
      if (!btn) return;
      this.tab = btn.dataset.tab;
      for (const b of this.tabsEl.children) {
        b.setAttribute('aria-pressed', String(b.dataset.tab === this.tab));
      }
      this.renderPanel();
    });
  }

  renderPanel() {
    const p = PANELS[this.tab];
    this.panel.innerHTML = `
      <div class="lpanel__head">
        ${svgIcon('cap', 'lpanel__badge')}
        <span class="lpanel__eyebrow">${p.eyebrow}</span>
      </div>
      <h1 class="lpanel__title">${p.title}</h1>
      <p class="lpanel__sub">${p.sub}</p>
      <ul class="lpanel__rows">
        ${p.rows
          .map(
            (r) => `
          <li class="lrow">
            <span class="lrow__icon">${svgIcon(r.icon, '')}</span>
            <span class="lrow__text">
              <span class="lrow__title">${r.title}</span>
              <span class="lrow__sub">${r.sub}</span>
            </span>
          </li>`,
          )
          .join('')}
      </ul>
      <div class="lpanel__foot">
        <button class="lcta" type="button" data-act="begin">
          Let’s Get Started
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
        </button>
        <p class="lpanel__footer">${p.footer}</p>
      </div>
    `;
    this.panel.querySelector('[data-act="begin"]').addEventListener('click', () => this.onStart());
    this.panel.scrollTop = 0;
  }

  /** Keep the map pin sitting over the target bay as the viewport changes. */
  update(world) {
    if (!this.visible) return;
    const mid = (world.spotStartX + world.spotEndX) / 2;
    const p = this.project(mid, STREET.parkedCarY + CAR.width / 2 + 0.4);
    this.pin.style.opacity = p.visible ? '1' : '0';
    this.pin.style.left = `${p.x}px`;
    this.pin.style.top = `${p.y}px`;
  }
}
