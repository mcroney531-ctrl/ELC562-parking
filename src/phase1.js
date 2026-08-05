/**
 * phase1.js — Position. Top-down, decision-based, deliberately un-graded.
 *
 * Interaction choice (this was an open item in the brief):
 *   Directional controls, not drag.
 *   Dragging a sprite collapses the two judgements into one gesture and teaches a
 *   mouse skill. Separate fore/aft and lateral controls keep the two real variables
 *   apart — "am I level with their rear bumper?" and "am I the right distance out?" —
 *   which are the two things a driver actually reads out of the side window.
 *   The car stays parallel to the curb throughout: this phase is about placement,
 *   and adding steering here would start teaching the Phase 2 skill in the wrong view.
 *
 * There is no score. There are three states — CLEAR, workable, and out of range —
 * because the consequence of a mediocre position is supposed to land in Phase 2,
 * not in a number here.
 */

import { CAR, PHASE1, SPEED, STREET } from './config.js';
import { clamp } from './geometry.js';
import { buildCarMesh, place } from './world.js';

const TRAFFIC = {
  laneY: STREET.laneY + 3.0,
  speed: 8.5,
  startX: -34,
  endX: 42,
  period: 13.5, // seconds between passes
  // The learner is "blocked" while a car is closing on them from behind and has not
  // yet gone past. The only way to know is to look.
  behindRange: 30,
  aheadClear: 7,
};

export class Phase1 {
  constructor(ctx) {
    this.ctx = ctx; // { world, vehicle, hud, prndl, steer, rig, input, scene }
    this.trafficMesh = buildCarMesh(0xb8443f);
    this.trafficMesh.visible = false;
    ctx.scene.add(this.trafficMesh);
    this.trafficX = TRAFFIC.startX;
    this.trafficTimer = 4.0;
    this.trafficActive = false;
    this.mirrorTimer = 0;
    this.mirrorEverChecked = false;
  }

  enter() {
    const { world, vehicle, rig, hud, prndl, steer } = this.ctx;
    vehicle.setBodyPosition(PHASE1.startX, STREET.laneY, 0);
    vehicle.steerSign = 0;
    steer.set(0);
    world.setZoneVisible(true);
    world.setSpotVisible(true);
    world.setCurbBand(null);
    prndl.setGear('P');
    prndl.setEnabled(['P']);
    prndl.prompt(null);
    rig.setView('topDown', 0);
    rig.snapTo(vehicle);
    hud.setBeat({
      phase: 'PHASE 1',
      step: null,
      title: 'Position alongside',
      coach: 'Pull forward until your rear bumper is level with theirs, about an arm’s length out from their side.',
    });
    hud.setHint(
      '<kbd>↑</kbd><kbd>↓</kbd> forward / back &nbsp; <kbd>←</kbd><kbd>→</kbd> move out / in<br /><kbd>M</kbd> check mirror &nbsp; <kbd>R</kbd> shift to reverse',
    );
  }

  exit() {
    this.ctx.world.setZoneVisible(false);
    this.ctx.hud.clearLabels();
    this.trafficMesh.visible = false;
    this.mirrorTimer = 0;
  }

  // ---- measurement --------------------------------------------------------

  /** Signed metres between the learner's rear bumper and the parked car's rear bumper. */
  alignError() {
    return this.ctx.vehicle.x - this.ctx.world.targetAlignX;
  }

  /** Clear air between the two cars' facing flanks. */
  sideGap() {
    return this.ctx.vehicle.y - CAR.width / 2 - this.ctx.world.parkedFlankY;
  }

  /** 'good' | 'workable' | 'out' — three states, no score. */
  quality() {
    const a = Math.abs(this.alignError());
    const g = this.sideGap();
    if (a <= PHASE1.alignGood && g >= PHASE1.gapGoodMin && g <= PHASE1.gapGoodMax) {
      return 'good';
    }
    if (
      a <= PHASE1.alignWorkable &&
      g >= PHASE1.gapWorkableMin &&
      g <= PHASE1.gapWorkableMax
    ) {
      return 'workable';
    }
    return 'out';
  }

  /** True while a car is closing from behind and has not yet cleared. */
  trafficBlocking() {
    if (!this.trafficActive) return false;
    const dx = this.trafficX - this.ctx.vehicle.x;
    return dx > -TRAFFIC.behindRange && dx < TRAFFIC.aheadClear;
  }

  /** Whether the learner may shift to R, and why not if they may not. */
  readiness() {
    const q = this.quality();
    if (q === 'out') {
      const a = this.alignError();
      const g = this.sideGap();
      let why;
      if (Math.abs(a) > PHASE1.alignWorkable) {
        why =
          a > 0
            ? 'You are too far past the spot — come back until your rear bumper is near theirs.'
            : 'You have not come far enough forward yet.';
      } else if (g < PHASE1.gapWorkableMin) {
        why = 'You are almost touching their door. Give yourself some room.';
      } else {
        why = 'You are too far out from their side to swing in cleanly.';
      }
      return { ok: false, quality: q, why };
    }
    if (this.trafficBlocking() && this.mirrorTimer > 0) {
      return {
        ok: false,
        quality: q,
        why: 'There is a car coming up behind you. Let it pass before you commit.',
      };
    }
    if (this.trafficBlocking()) {
      return {
        ok: false,
        quality: q,
        hidden: true,
        why: 'Check your mirror before you commit — you do not know what is behind you.',
      };
    }
    if (!this.mirrorEverChecked) {
      return {
        ok: false,
        quality: q,
        why: 'Position looks right. Check your mirror before you shift.',
        needMirror: true,
      };
    }
    return { ok: true, quality: q };
  }

  checkMirror() {
    this.mirrorTimer = 3.5;
    this.mirrorEverChecked = true;
    if (this.trafficBlocking()) {
      this.ctx.hud.toast('Car coming up behind — wait for it to pass.', 'warn');
    } else {
      this.ctx.hud.toast('Mirror clear.', 'go', 1600);
    }
  }

  get mirrorOpen() {
    return this.mirrorTimer > 0;
  }

  // ---- loop ---------------------------------------------------------------

  update(dt) {
    const { vehicle, input, world, hud, prndl } = this.ctx;

    // Movement. Parallel to the curb by construction — see the note at the top.
    const fwd = input.axis('reverse', 'forward');
    const lat = input.axis('right', 'left'); // 'left' arrow moves out into the road
    if (fwd) {
      vehicle.setBodyPosition(
        clamp(vehicle.x + fwd * SPEED.phase1Drive * dt, PHASE1.driveMinX, PHASE1.driveMaxX),
        vehicle.y,
        0,
      );
    }
    if (lat) {
      const minY = world.parkedFlankY + PHASE1.gapMin + CAR.width / 2;
      const maxY = world.parkedFlankY + PHASE1.gapMax + CAR.width / 2;
      vehicle.setBodyPosition(
        vehicle.x,
        clamp(vehicle.y + lat * SPEED.phase1Lateral * dt, minY, maxY),
        0,
      );
    }

    this._updateTraffic(dt);
    if (this.mirrorTimer > 0) this.mirrorTimer -= dt;

    // Zone + coaching. The zone reports position only; it never leaks what is
    // behind you, because that is the mirror's job.
    const r = this.readiness();
    const q = r.quality;
    world.setZoneState(q === 'good' ? 'clear' : q === 'workable' ? 'idle' : 'blocked');

    if (r.ok) {
      hud.setBeat({
        title: 'Clear to reverse',
        coach: 'Zone reads clear. Shift into R yourself — nothing happens until you do.',
        tone: 'go',
      });
      prndl.setEnabled(['P', 'R']);
      prndl.prompt('R');
    } else {
      const tone = q === 'out' ? 'bad' : r.needMirror || r.hidden ? 'warn' : 'warn';
      hud.setBeat({
        title: q === 'good' ? 'Position looks right' : 'Position alongside',
        coach: r.why,
        tone,
      });
      // A merely workable position still lets you go. That is the point: the cost
      // shows up as a tighter Phase 2, not as a locked door here.
      prndl.setEnabled(q === 'out' ? ['P'] : ['P', 'R']);
      prndl.prompt(q === 'out' ? null : 'R');
    }

    hud.setChips([
      {
        text:
          q === 'good' ? 'ZONE · CLEAR' : q === 'workable' ? 'ZONE · WORKABLE' : 'ZONE · OUT OF RANGE',
        tone: q === 'good' ? 'go' : q === 'workable' ? 'warn' : 'bad',
      },
      {
        text: this.mirrorEverChecked ? 'MIRROR · CHECKED' : 'MIRROR · NOT CHECKED',
        tone: this.mirrorEverChecked ? 'go' : 'warn',
      },
    ]);

    hud.setActions([
      { id: 'p1-back', label: '↓ BACK', hold: true },
      { id: 'p1-fwd', label: '↑ FORWARD', hold: true },
      { id: 'p1-out', label: '← OUT', hold: true },
      { id: 'p1-in', label: 'IN →', hold: true },
      { id: 'mirror', label: 'CHECK MIRROR', sub: 'M', kind: 'primary' },
    ]);

    this._updateLabels();
  }

  _updateTraffic(dt) {
    if (this.trafficActive) {
      this.trafficX += TRAFFIC.speed * dt;
      place(this.trafficMesh, this.trafficX, TRAFFIC.laneY, 0);
      if (this.trafficX > TRAFFIC.endX) {
        this.trafficActive = false;
        this.trafficMesh.visible = false;
        this.trafficTimer = TRAFFIC.period;
      }
      return;
    }
    this.trafficTimer -= dt;
    if (this.trafficTimer <= 0) {
      this.trafficActive = true;
      this.trafficX = TRAFFIC.startX;
      this.trafficMesh.visible = true;
      place(this.trafficMesh, this.trafficX, TRAFFIC.laneY, 0);
    }
  }

  _updateLabels() {
    const { world, vehicle, hud, project } = this.ctx;
    const spotMid = (world.spotStartX + world.spotEndX) / 2;
    hud.setLabels(
      [
        { id: 'mine', kind: 'mine', text: 'MY CAR', x: vehicle.x, y: vehicle.y + 1.6 },
        {
          id: 'front',
          kind: 'parked',
          text: 'PARKED CAR',
          x: world.frontCarX,
          y: STREET.parkedCarY - 1.5,
        },
        {
          id: 'rear',
          kind: 'parked',
          text: 'CAR BEHIND',
          x: world.rearCarX,
          y: STREET.parkedCarY - 1.5,
        },
        { id: 'spot', kind: 'parked', text: 'TARGET SPOT', x: spotMid, y: STREET.parkedCarY },
        {
          id: 'cue',
          kind: 'cue',
          text: 'LINE UP REAR BUMPERS',
          x: world.spotEndX,
          y: STREET.parkedCarY - 2.6,
        },
      ],
      project,
    );
  }
}

export { TRAFFIC };
