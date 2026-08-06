/**
 * main.js — bootstrap, render loop, and the phase router.
 *
 * The two phases share one scene, one car and one camera rig. Phase 1 is not a
 * separate screen with a separate mental model; it is the same street seen from
 * directly above. That is why the PRNDL can be the hinge between them: the learner
 * shifts to R and the camera comes down to the road, which is exactly what shifting
 * to R feels like.
 */

import * as THREE from '../vendor/three.module.js';
import { CAR, STREET, PHASE1, PHASE2, DEBUG } from './config.js';
import { Vehicle } from './vehicle.js';
import { World, buildCarMesh, setMeshSteer, place, PALETTE } from './world.js';
import { CameraRig } from './cameras.js';
import { Input } from './input.js';
import { Hud, Prndl, SteerIndicator } from './ui.js';
import { Phase1 } from './phase1.js';
import { Phase2, STEP } from './phase2.js';
import { metresToFeetInches } from './geometry.js';
import { Landing, heroPath } from './landing.js';

const canvas = document.getElementById('scene');
const mirrorEl = document.getElementById('mirror');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0f1216);
scene.fog = new THREE.Fog(0x0f1216, 45, 110);

const hemi = new THREE.HemisphereLight(0xcfe0f5, 0x2a2d33, 1.35);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff4e2, 1.5);
sun.position.set(12, 18, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -22;
sun.shadow.camera.right = 22;
sun.shadow.camera.top = 22;
sun.shadow.camera.bottom = -22;
sun.shadow.camera.far = 60;
scene.add(sun);
scene.add(sun.target);

/**
 * The cover wants a bright, open, map-like street; the sim wants a calmer one that
 * lets the coloured guides read. Same geometry, two lighting states.
 */
const LOOK = {
  cover: { bg: 0xdfe6ee, fog: [70, 190], hemi: 2.15, sun: 1.85, ground: 0xe9edf1 },
  sim: { bg: 0x0f1216, fog: [45, 110], hemi: 1.35, sun: 1.5, ground: 0x2a2d33 },
};
function setLook(name) {
  const l = LOOK[name];
  scene.background.setHex(l.bg);
  scene.fog.color.setHex(l.bg);
  scene.fog.near = l.fog[0];
  scene.fog.far = l.fog[1];
  hemi.intensity = l.hemi;
  hemi.groundColor.setHex(l.ground);
  sun.intensity = l.sun;
}

const world = new World(scene);
const vehicle = new Vehicle();
const carMesh = buildCarMesh(PALETTE.learner, { learner: true });
scene.add(carMesh);

const rig = new CameraRig(1);
const mirrorCam = new THREE.PerspectiveCamera(62, 3.4, 0.1, 120);

const input = new Input();
const hud = new Hud(document);
const steer = new SteerIndicator(document.getElementById('steer'));

/** Sim-plane point -> screen pixels, for the Phase 1 diagram labels. */
function project(x, y) {
  const v = new THREE.Vector3(x, 0.5, -y).project(rig.camera);
  const rect = canvas.getBoundingClientRect();
  return {
    x: (v.x * 0.5 + 0.5) * rect.width,
    y: (-v.y * 0.5 + 0.5) * rect.height,
    visible: v.z < 1,
  };
}

const ctx = {
  world,
  vehicle,
  hud,
  rig,
  input,
  steer,
  scene,
  project,
  prndl: null, // wired below
  onFinish: (result) => showDebrief(result),
};

const prndl = new Prndl(document.getElementById('prndl'), (g) => onGear(g));
ctx.prndl = prndl;

const phase1 = new Phase1(ctx);
const phase2 = new Phase2(ctx);

let phase = null; // 'p1' | 'p2'
let running = false;
let scenario = 'standard';

// ---------------------------------------------------------------------------
// Phase routing
// ---------------------------------------------------------------------------

function startRun() {
  world.setSpotLength(
    scenario === 'tight' ? STREET.spotLengthTight : STREET.spotLengthNormal,
  );
  const spot = world.idealParkedPose();
  rig.setAnchor(spot.x, spot.y);
  phase = 'p1';
  phase1.enter();
  hud.hideCard();
  hud.setSimulview(false);
  running = true;
  maybeRotateHint();
}

/**
 * The one transition in the build. It is driven by the learner selecting R — never
 * by proximity, a timer, or a "Continue" button — because consciously choosing
 * reverse is one of the steps people actually forget in a real car.
 */
function toPhase2() {
  const quality = phase1.quality();
  const difficulty = quality === 'good' ? 'normal' : 'tight';
  phase1.exit();
  phase = 'p2';
  phase2.enter(difficulty);
  if (difficulty === 'tight') {
    hud.toast('Started out of line — you have less margin to play with.', 'warn', 3600);
  }
}

function onGear(g) {
  if (!running) return;
  if (phase === 'p1') {
    if (g === 'R') {
      const r = phase1.readiness();
      if (!r.ok) {
        hud.toast(r.why, 'warn');
        if (r.hidden || r.needMirror) phase1.checkMirror();
        return;
      }
      prndl.setGear('R');
      toPhase2();
      return;
    }
    if (g === 'P') prndl.setGear('P');
    return;
  }
  if (phase === 'p2') phase2.setGear(g);
}

input.onTap = (name) => {
  if (!running) return;
  if (name === 'mirror' && phase === 'p1') return phase1.checkMirror();
  if (name === 'gear-R') return onGear('R');
  if (name === 'gear-P') return onGear('P');
  if (name === 'gear-D') return onGear('D');
  if (name === 'confirm' && phase === 'p2') {
    // Enter always means "the obvious next commitment for this step".
    const map = {
      [STEP.TWO]: 'straighten',
      [STEP.THREE]: 'level-out',
    };
    const id = map[phase2.state];
    if (id) phase2.action(id);
  }
};

hud.onAction((id) => {
  if (!running) return;
  if (id === 'mirror') return phase1.checkMirror();
  if (phase === 'p2') phase2.action(id);
});

hud.onHold((id, down) => {
  if (id === 'reverse') input.setVirtual('reverse', down);
  else if (id === 'forward') input.setVirtual('forward', down);
  else if (id === 'p1-back') input.setVirtual('reverse', down);
  else if (id === 'p1-fwd') input.setVirtual('forward', down);
  else if (id === 'p1-out') input.setVirtual('left', down);
  else if (id === 'p1-in') input.setVirtual('right', down);
});

// ---------------------------------------------------------------------------
// Full screen
//
// Worth a button rather than leaving it to the browser: on a phone the URL bar and
// nav bar take roughly a quarter of the screen, and this is a spatial-judgement task
// where the screen IS the instrument. Entering full screen also asks for landscape,
// which suits a street scene far better than portrait does — but only where the
// platform allows it, and never as a requirement.
// ---------------------------------------------------------------------------

const fsBtn = document.getElementById('fs');
const appEl = document.getElementById('app');
const fsSupported = !!(
  document.fullscreenEnabled ||
  document.webkitFullscreenEnabled ||
  appEl.webkitRequestFullscreen
);

function fsElement() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}

async function toggleFullscreen() {
  try {
    if (fsElement()) {
      await (document.exitFullscreen?.() ?? document.webkitExitFullscreen?.());
      // Releasing the orientation lock is the polite counterpart to taking it.
      screen.orientation?.unlock?.();
      return;
    }
    await (appEl.requestFullscreen?.() ?? appEl.webkitRequestFullscreen?.());
    // Best-effort only. Android honours this; iOS has no such API and simply throws,
    // which is fine — the portrait layout is a first-class layout, not a fallback.
    try {
      await screen.orientation?.lock?.('landscape');
    } catch {
      /* orientation lock unavailable or refused — nothing to do */
    }
  } catch {
    /* user gesture rejected or API unavailable */
  }
}

function syncFsButton() {
  const on = !!fsElement();
  fsBtn.setAttribute('aria-pressed', String(on));
  fsBtn.setAttribute('aria-label', on ? 'Exit full screen' : 'Enter full screen');
  fsBtn.title = on ? 'Exit full screen' : 'Full screen';
}

if (fsSupported) {
  fsBtn.hidden = false;
  fsBtn.addEventListener('click', toggleFullscreen);
  document.addEventListener('fullscreenchange', syncFsButton);
  document.addEventListener('webkitfullscreenchange', syncFsButton);
  syncFsButton();
}

/** A nudge, not a gate — portrait is fully playable, landscape is just roomier. */
let rotateHintShown = false;
function maybeRotateHint() {
  if (rotateHintShown) return;
  if (window.innerWidth >= window.innerHeight || window.innerWidth > 820) return;
  rotateHintShown = true;
  hud.toast(
    fsSupported
      ? 'Turn your phone sideways, or tap ⤢ for full screen.'
      : 'Turn your phone sideways for a wider view.',
    '',
    4200,
  );
}

// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------

const hudEl = document.querySelector('.hud');

function showLanding() {
  running = false;
  phase = null;
  // The cover owns the whole screen; the driving HUD has nothing to say yet.
  hudEl.hidden = true;
  hud.setActions([]);
  hud.setChips([]);
  hud.hideCard();
  hud.clearLabels();
  world.setSpotLength(STREET.spotLengthNormal);
  world.setZoneVisible(false);
  world.setSpotVisible(true);
  world.setHeroPath(heroPath(world));
  world.setHeroPathVisible(true);
  world.setDaylight(true);
  vehicle.setBodyPosition(world.targetAlignX, STREET.laneY, 0);
  place(carMesh, vehicle.x, vehicle.y, vehicle.heading);
  setLook('cover');
  landing.show();
  rig.setView('landing', 0);
  rig.snapTo(vehicle);
}

function leaveLanding() {
  landing.hide();
  hudEl.hidden = false;
  world.setHeroPathVisible(false);
  world.setDaylight(false);
  setLook('sim');
  // Ease into the diagram framing behind the explainer card, so the first thing under
  // it is already the view Phase 1 uses.
  rig.setView('topDown', 0.9);
  showStartCard();
}

function showStartCard() {
  running = false;
  hud.setActions([]);
  hud.setChips([]);
  hud.showCard(
    `
    <div class="card__eyebrow">ELC 562 · PARALLEL PARKING</div>
    <h2>Two judgements, nothing else</h2>
    <p>
      The wheel in this sim only ever goes to full lock, one way or the other. That is
      how the manoeuvre is actually taught, so the only things you will be asked to
      judge are <strong>when</strong> to turn and <strong>which way</strong>.
    </p>
    <ol>
      <li><strong>Position.</strong> Pull alongside, level your rear bumper with theirs, check your mirror.</li>
      <li><strong>Shift to R yourself.</strong> Nothing advances until you do.</li>
      <li><strong>Three beats in reverse.</strong> Straight back, full lock round, then level out.</li>
    </ol>
    <p>
      A camera will cut to an outside view each time you start moving, so you can see
      which way the wheels are pointed and which way the back of the car goes. It cuts
      back before you have to decide anything.
    </p>
    <div class="card__eyebrow">SPOT</div>
    <div class="card__opts">
      <button class="card__opt" data-scenario="standard" aria-pressed="true">
        Standard<small>Room to be a little late on the turn.</small>
      </button>
      <button class="card__opt" data-scenario="tight" aria-pressed="false">
        Tight<small>A car and a half. Timing has to be right.</small>
      </button>
    </div>
    <div class="card__row">
      <button class="btn btn--primary" data-act="start">START</button>
      <button class="btn" data-act="cover">BACK</button>
    </div>
  `,
    (card) => {
      card.querySelectorAll('[data-scenario]').forEach((b) => {
        b.addEventListener('click', () => {
          scenario = b.dataset.scenario;
          card.querySelectorAll('[data-scenario]').forEach((o) => {
            o.setAttribute('aria-pressed', String(o === b));
          });
        });
      });
      card.querySelector('[data-act="start"]').addEventListener('click', startRun);
      card.querySelector('[data-act="cover"]').addEventListener('click', showLanding);
    },
  );
}

function metricRow(label, value, tone) {
  return `<li><span class="metrics__k">${label}</span><span class="metrics__v${
    tone ? ` is-${tone}` : ''
  }">${value}</span></li>`;
}

function showDebrief(result) {
  running = false;
  input.clearVirtual();
  hud.setActions([]);
  hud.setSimulview(false);
  const m = result.metrics;
  const tol = PHASE2[result.difficulty];
  const angle = Math.abs(m.headingDeg);

  const curbTone = m.curbDist <= tol.curbGood ? 'go' : 'warn';
  const angleTone = angle <= tol.headingGood * (180 / Math.PI) ? 'go' : 'warn';

  const log = result.troubleLog || [];
  const notes = [];
  if (log.includes('wrong-way')) {
    notes.push(
      'You turned away from the curb at least once. The rule that fixes it for good: the wheels go the same way you want the <em>back</em> of the car to go.',
    );
  }
  if (log.includes('curb-strike')) {
    notes.push('You caught the curb — that is the tail coming round further than you needed. Straighten a beat sooner.');
  }
  if (log.includes('too-far')) {
    notes.push('Ending up wide of the curb almost always traces back to turning too late, not to turning too little.');
  }
  if (log.includes('contact-front') || log.includes('too-close-ahead')) {
    notes.push('Your nose came in before it had cleared their bumper. That is the moment to be watching the front of your car, not the back.');
  }
  if (log.includes('too-close-behind') || log.includes('contact-rear')) {
    notes.push('You ran out of room behind. Either the turn came late, or you started a little short of their rear bumper.');
  }
  if (!log.length) {
    notes.push('Straight in, no corrections. That is the whole manoeuvre in three moves.');
  }

  hud.showCard(
    `
    <div class="card__eyebrow">${result.difficulty === 'tight' ? 'TIGHT MARGIN' : 'STANDARD MARGIN'}</div>
    <h2 class="is-go">Parked</h2>
    <ul class="metrics">
      ${metricRow('Distance from curb', metresToFeetInches(m.curbDist), curbTone)}
      ${metricRow('Angle to curb', `${angle.toFixed(1)}°`, angleTone)}
      ${metricRow('Room in front', metresToFeetInches(m.gapFront))}
      ${metricRow('Room behind', metresToFeetInches(m.gapRear))}
      ${metricRow('Corrections needed', String(log.length))}
    </ul>
    <p>${notes.join(' ')}</p>
    <div class="card__row">
      <button class="btn btn--primary" data-act="again">TRY AGAIN</button>
      <button class="btn" data-act="menu">CHANGE SPOT</button>
    </div>
  `,
    (card) => {
      card.querySelector('[data-act="again"]').addEventListener('click', startRun);
      card.querySelector('[data-act="menu"]').addEventListener('click', showStartCard);
    },
  );
  if (DEBUG.logDebrief) console.log('[debrief]', result);
}

// ---------------------------------------------------------------------------
// Render loop
// ---------------------------------------------------------------------------

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  rig.setAspect(w / h);
  hud.measureActions();
  // Rotating the device changes the framing rules outright (the plan view turns 90
  // degrees), so re-derive the pose now instead of easing into it from the old one.
  if (!rig.isMoving) rig.snapTo(vehicle);
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 120));
resize();

function renderMirror() {
  // Only Phase 1 has a mirror check, and only while the learner is actually looking.
  const show = phase === 'p1' && running && phase1.mirrorOpen;
  mirrorEl.hidden = !show;
  if (!show) return;

  // Driver's eye, looking back down the street.
  const eyeX = vehicle.x + 0.35;
  const eyeY = vehicle.y + 0.35;
  mirrorCam.position.set(eyeX, 1.2, -eyeY);
  mirrorCam.up.set(0, 1, 0);
  mirrorCam.lookAt(eyeX - 30, 0.9, -eyeY);

  const rect = mirrorEl.getBoundingClientRect();
  const cw = renderer.domElement.clientWidth;
  const ch = renderer.domElement.clientHeight;
  const x = rect.left;
  const y = ch - rect.bottom;
  mirrorCam.aspect = rect.width / rect.height;
  mirrorCam.updateProjectionMatrix();

  renderer.setScissorTest(true);
  renderer.setScissor(x, y, rect.width, rect.height);
  renderer.setViewport(x, y, rect.width, rect.height);
  renderer.clearDepth();
  renderer.render(scene, mirrorCam);
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, cw, ch);
}

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  // Clamp dt: a backgrounded tab must never teleport the car through a parked one.
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;

  if (running) {
    if (phase === 'p1') phase1.update(dt);
    else if (phase === 'p2') phase2.update(dt);
  }

  place(carMesh, vehicle.x, vehicle.y, vehicle.heading);
  setMeshSteer(carMesh, vehicle.steerAngle);
  // The steering marks belong to Simulview and only to Simulview — leaving them on
  // in the informative view would hand the learner the answer they are meant to read
  // off the geometry themselves.
  world.updateSteerViz(vehicle, CAR.wheelbase, running && phase === 'p2' && rig.view === 'simulview');
  sun.position.set(vehicle.x + 12, 18, -vehicle.y + 10);
  sun.target.position.set(vehicle.x, 0, -vehicle.y);
  sun.target.updateMatrixWorld();

  rig.update(dt, vehicle);

  renderer.render(scene, rig.camera);
  landing.update(world);
  renderMirror();
}

// A read-only window onto the sim. Used by the automated checks in tools/, and handy
// when tuning thresholds with the console open. Nothing in the build reads from it.
window.__sim = {
  get phase() {
    return phase;
  },
  get state() {
    return phase === 'p2' ? phase2.state : 'p1';
  },
  get pose() {
    return { x: vehicle.x, y: vehicle.y, heading: vehicle.heading, steer: vehicle.steerSign };
  },
  get align() {
    return phase1.alignError();
  },
  get gap() {
    return phase1.sideGap();
  },
  get quality() {
    return phase1.quality();
  },
  get view() {
    return rig.view;
  },
  get cameraMoving() {
    return rig.isMoving;
  },
  get cameraFov() {
    return rig.camera.fov;
  },
  get cameraUp() {
    return rig.camera.up.toArray().map((n) => Math.round(n));
  },
  metrics: () => phase2.metrics(),
};

const landing = new Landing({
  root: document.getElementById('landing'),
  onStart: () => leaveLanding(),
  project,
});

showLanding();
requestAnimationFrame(frame);
