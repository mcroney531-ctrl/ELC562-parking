/**
 * phase2.js — Practice. The reverse/turn sequence, in 3D, under the learner's own hand.
 *
 * THE MECHANIC
 *   Steering is never a magnitude. The car has exactly three steering states —
 *   full left, straight, full right — so the only things the learner is ever asked
 *   to judge are WHEN and WHICH WAY. That is deliberate: the technique being taught
 *   is full-lock steering, which means "how much" was never a real decision, and
 *   pretending it is would be teaching a skill nobody uses.
 *
 * THE THREE BEATS
 *   1. Reverse straight. Judge the moment, then commit with TURN LEFT or TURN RIGHT.
 *      Timing and direction land in the same keystroke, which is honest: in a real
 *      car they are one action.
 *   2. Ride the full-lock arc round toward 45 degrees. Judge when to STRAIGHTEN.
 *   3. Reverse straight into the spot. Judge when to LEVEL OUT. The counter-lock
 *      direction is forced (always the opposite of step 2) and it stops itself once
 *      the car is square, so there is still no amount to judge.
 *
 *   Each beat has the same shape: hold reverse -> Simulview arrives -> Simulview
 *   resolves -> make the call. Three cutaways per run, never one long one.
 *
 * NOTE ON THE SOURCE CHECKLIST
 *   The brief's checklist says "reverse slowly, wheel straight, until the car reaches
 *   ~45 degrees". A car with its wheel straight cannot reach 45 degrees — the straight
 *   segment is what sets up the turn, and the full-lock arc is what produces the angle.
 *   The three beats above preserve the brief's structure and its judgement points while
 *   being something a real car can actually do.
 */

import { PHASE2, SPEED, SIMULVIEW } from './config.js';
import { STEER } from './vehicle.js';
import { separation, curbDistance, extremeX, toDeg } from './geometry.js';

export const STEP = {
  ONE: 'step1',
  TWO: 'step2',
  THREE: 'step3',
  LEVEL: 'level',
  SETTLE: 'settle',
  TROUBLE: 'trouble',
  DONE: 'done',
};

/** Everything the troubleshoot layer knows how to say. */
const TROUBLE = {
  'too-far': {
    title: 'Too far from the curb',
    coach:
      'You have ended up sitting out in the road. Pull forward in D, then reverse again and start your turn earlier.',
    resume: STEP.ONE,
  },
  'too-close-behind': {
    title: 'Too close to the car behind',
    coach: 'Small move forward in D, then straighten and settle. Little inputs from here.',
    resume: null,
  },
  'too-close-ahead': {
    title: 'Too close to the car in front',
    coach: 'Ease back in R to buy yourself some room, then square up.',
    resume: null,
  },
  'contact-rear': {
    title: 'You touched the car behind',
    coach: 'Forward in D to break contact, then work it in with small moves.',
    resume: null,
  },
  'contact-front': {
    title: 'You touched the car in front',
    coach:
      'Your nose swung in before it had cleared their bumper. Back off in R, then bring it round again.',
    resume: null,
  },
  'curb-strike': {
    title: 'You hit the curb',
    coach:
      'The tail came round too far. Pull forward in D and reverse again, straightening a little sooner.',
    resume: STEP.ONE,
  },
  'wrong-way': {
    title: 'That is the wrong way',
    coach:
      'Wheels away from the curb swing the tail OUT into the road and the nose IN toward their bumper. Shift to D, lock the wheel away from the car in front, pull forward to straighten up, then resume and turn the other way.',
    resume: STEP.ONE,
  },
  learner: {
    title: 'Adjusting',
    coach: 'Take your time. Pull forward, line the angle up again, and reverse back in.',
    resume: 'previous',
  },
  stopped: {
    title: 'Not there yet',
    coach: 'You stopped short of a finished park. Use D and R to work it in, then shift to P.',
    resume: null,
  },
};

export class Phase2 {
  constructor(ctx) {
    this.ctx = ctx; // { world, vehicle, hud, prndl, steer, rig, input }
    this.state = STEP.ONE;
    this.gear = 'R';
  }

  // ---- lifecycle ----------------------------------------------------------

  enter(difficulty) {
    const { world, hud, prndl, rig } = this.ctx;
    this.difficulty = difficulty; // 'normal' | 'tight'
    this.tol = PHASE2[difficulty];
    this.turnDir = 0;
    this.troubleReason = null;
    this.troubleReturn = null;
    this.enteredTroubleFrom = null;
    this.result = null;
    this.gear = 'R';
    // What went wrong, in order. The debrief reads this back, because "you ended up
    // 14 inches out" is far less useful than "you turned late, twice".
    this.troubleLog = [];

    world.setCurbBand(this.tol.curbGood);
    world.setSpotVisible(true);
    prndl.setGear('R');
    prndl.setEnabled(['P', 'R', 'D']);
    prndl.prompt(null);

    rig.setView('primary', 1.1);
    hud.setHint(
      '<kbd>Space</kbd> or <kbd>↓</kbd> hold to reverse &nbsp; <kbd>↑</kbd> hold to creep forward (in D)<br /><kbd>←</kbd><kbd>→</kbd> full lock left / right &nbsp; <kbd>Enter</kbd> next action',
    );
    this._setStep(STEP.ONE);
  }

  _setStep(step) {
    const { vehicle, world } = this.ctx;
    this.state = step;
    vehicle.resetStepOdometry();
    // One Simulview per step. Re-entering a step (via troubleshoot resume) re-arms it,
    // which is right: you are making the judgement again, so you get the view again.
    this.sv = { phase: 'idle', reverseTime: 0, hold: 0 };
    world.setAngleGuideVisible(step === STEP.TWO);

    if (step === STEP.ONE) vehicle.steerSign = STEER.STRAIGHT;
    if (step === STEP.THREE) vehicle.steerSign = STEER.STRAIGHT;
    if (step === STEP.LEVEL) vehicle.steerSign = -this.turnDir;
  }

  // ---- learner actions ----------------------------------------------------

  action(id) {
    switch (id) {
      case 'turn-left':
        return this._commitTurn(STEER.LEFT);
      case 'turn-right':
        return this._commitTurn(STEER.RIGHT);
      case 'straighten':
        if (this.state !== STEP.TWO) return;
        this.ctx.vehicle.steerSign = STEER.STRAIGHT;
        this._setStep(STEP.THREE);
        return;
      case 'level-out':
        if (this.state !== STEP.THREE) return;
        this._setStep(STEP.LEVEL);
        return;
      case 'steer-left':
        if (this.state === STEP.TROUBLE) this.ctx.vehicle.steerSign = STEER.LEFT;
        return;
      case 'steer-right':
        if (this.state === STEP.TROUBLE) this.ctx.vehicle.steerSign = STEER.RIGHT;
        return;
      case 'steer-straight':
        if (this.state === STEP.TROUBLE) this.ctx.vehicle.steerSign = STEER.STRAIGHT;
        return;
      case 'resume':
        return this._resumeSequence();
      default:
        return;
    }
  }

  _commitTurn(dir) {
    if (this.state !== STEP.ONE) return;
    this.turnDir = dir;
    this.ctx.vehicle.steerSign = dir;
    this._setStep(STEP.TWO);
    if (dir === STEER.LEFT) {
      // Not blocked, and not scolded. The car is about to show them why.
      this.ctx.hud.toast('Wheels turned away from the curb — watch what the tail does.', 'warn');
    }
  }

  setGear(g) {
    const { vehicle, hud } = this.ctx;
    if (g === this.gear) return;

    if (g === 'P') {
      this.gear = 'P';
      this.ctx.prndl.setGear('P');
      this._finishAttempt();
      return;
    }
    if (g === 'D') {
      this.gear = 'D';
      this.ctx.prndl.setGear('D');
      // Learner-initiated troubleshoot: shifting to D mid-sequence IS the correction
      // move, so it drops straight into the adjust state rather than asking first.
      if (this.state !== STEP.TROUBLE) this._enterTrouble('learner', this.state);
      return;
    }
    if (g === 'R') {
      this.gear = 'R';
      this.ctx.prndl.setGear('R');
      return;
    }
  }

  // ---- troubleshoot -------------------------------------------------------

  _enterTrouble(reason, from) {
    const { hud, rig, world, vehicle } = this.ctx;
    const spec = TROUBLE[reason] || TROUBLE.stopped;
    // Repeatedly shifting to P on the same unresolved problem is one mistake, not five.
    if (reason !== 'learner' && this.troubleLog[this.troubleLog.length - 1] !== reason) {
      this.troubleLog.push(reason);
    }
    this.troubleReason = reason;
    this.ctx.prndl.prompt(null);
    this.enteredTroubleFrom = from || this.state;
    this.troubleReturn =
      spec.resume === 'previous'
        ? [STEP.ONE, STEP.TWO, STEP.THREE].includes(this.enteredTroubleFrom)
          ? this.enteredTroubleFrom
          : null
        : spec.resume;
    this.state = STEP.TROUBLE;
    world.setAngleGuideVisible(false);
    // Deliberately plain camera treatment for v1 (this was flagged undecided in the
    // brief): stay in the informative view, which is the one that shows the two
    // clearances you are actually working between.
    rig.setView('primary', 0.7);
    this.ctx.hud.setSimulview(false);
    if (reason !== 'learner') {
      hud.toast(spec.title, reason === 'stopped' ? 'warn' : 'bad', 3200);
      vehicle.steerSign = STEER.STRAIGHT;
    }
  }

  _resumeSequence() {
    if (this.state !== STEP.TROUBLE || !this.troubleReturn) return;
    const back = this.troubleReturn;
    this.troubleReason = null;
    this.troubleReturn = null;
    this.gear = 'R';
    this.ctx.prndl.setGear('R');
    if (back === STEP.ONE) this.turnDir = 0;
    this._setStep(back);
    if (back === STEP.TWO) this.ctx.vehicle.steerSign = this.turnDir;
    this.ctx.hud.toast('Back to the sequence.', 'go', 1600);
  }

  // ---- evaluation ---------------------------------------------------------

  metrics() {
    const { vehicle, world } = this.ctx;
    const box = vehicle.box();
    return {
      curbDist: curbDistance(box),
      headingDeg: toDeg(vehicle.heading),
      gapFront: separation(box, world.frontCarBox()),
      gapRear: separation(box, world.rearCarBox()),
      rearBumperX: extremeX(box, -1),
      frontBumperX: extremeX(box, 1),
    };
  }

  /**
   * Contact and hard-threshold checks that run every frame while the car moves.
   *
   * Order matters. Turning away from the curb swings the NOSE toward the car in
   * front, and from a correct starting position that contact happens within about a
   * second — before the tail has visibly gone anywhere. Testing wrong-way first, at a
   * deliberately small angle, means the learner gets told what they did and why,
   * instead of just being told they hit something.
   */
  _checkContinuous() {
    if (
      this.state === STEP.TWO &&
      this.turnDir === STEER.LEFT &&
      Math.abs(this.ctx.vehicle.heading) > PHASE2.wrongWayHeading
    ) {
      return 'wrong-way';
    }
    const m = this.metrics();
    const e = PHASE2.contactEpsilon;
    if (m.curbDist < -e) return 'curb-strike';
    if (m.gapRear < e) return 'contact-rear';
    if (m.gapFront < e) return 'contact-front';
    return null;
  }

  /** Is the car actually parked? Used at the end of the sequence and on shift to P. */
  _judge() {
    const m = this.metrics();
    const t = this.tol;
    if (m.curbDist > t.curbTooFar) return { ok: false, reason: 'too-far', m };
    if (m.gapRear < t.endGapMin) return { ok: false, reason: 'too-close-behind', m };
    if (m.gapFront < t.endGapMin) return { ok: false, reason: 'too-close-ahead', m };
    if (Math.abs(this.ctx.vehicle.heading) > t.headingGood || m.curbDist > t.curbGood) {
      return { ok: false, reason: 'stopped', m };
    }
    return { ok: true, m };
  }

  _finishAttempt() {
    const verdict = this._judge();
    if (verdict.ok) {
      this.state = STEP.DONE;
      this.result = {
        parked: true,
        metrics: verdict.m,
        difficulty: this.difficulty,
        troubleLog: this.troubleLog.slice(),
      };
      this.ctx.world.setAngleGuideVisible(false);
      this.ctx.hud.setSimulview(false);
      this.ctx.onFinish(this.result);
    } else {
      this.gear = 'P';
      this._enterTrouble(verdict.reason, this.state);
    }
  }

  // ---- Simulview ----------------------------------------------------------

  _simulviewResolved() {
    const v = this.ctx.vehicle;
    const r = SIMULVIEW.resolve;
    if (this.state === STEP.ONE) return v.stepDistance >= r.step1DistanceM;
    if (this.state === STEP.TWO) return toDeg(v.stepHeadingDelta) >= r.step2HeadingDeg;
    if (this.state === STEP.THREE) return v.stepDistance >= r.step3DistanceM;
    return true;
  }

  _simulviewNote() {
    if (this.state === STEP.ONE) return 'Straight back — watch the gap alongside close.';
    if (this.state === STEP.TWO)
      return this.turnDir === STEER.RIGHT
        ? 'Wheels toward the curb — the tail swings into the spot.'
        : 'Wheels away from the curb — the tail swings out into the road.';
    if (this.state === STEP.THREE) return 'Wheels centred — the car tracks straight back.';
    return '';
  }

  _updateSimulview(dt, moving) {
    const { rig, hud } = this.ctx;
    const inStep = [STEP.ONE, STEP.TWO, STEP.THREE].includes(this.state);
    if (!inStep) {
      if (this.sv.phase === 'active') {
        this.sv.phase = 'spent';
        rig.setView('primary', SIMULVIEW.transitionOut);
        hud.setSimulview(false);
      }
      return;
    }

    if (this.sv.phase === 'idle') {
      // Triggered by the act of reversing, not by entering the step. Sitting still
      // gets you nothing; the camera is a reward for actually moving the car.
      if (moving) {
        this.sv.reverseTime += dt;
        if (this.sv.reverseTime >= SIMULVIEW.enterAfterReverseTime) {
          this.sv.phase = 'active';
          this.sv.hold = 0;
          rig.setView('simulview', SIMULVIEW.transitionIn);
          hud.setSimulview(true, this._simulviewNote());
        }
      }
      return;
    }

    if (this.sv.phase === 'active') {
      this.sv.hold += dt;
      hud.setSimulview(true, this._simulviewNote());
      if (this.sv.hold >= SIMULVIEW.minHold && this._simulviewResolved()) {
        this.sv.phase = 'spent';
        rig.setView('primary', SIMULVIEW.transitionOut);
        hud.setSimulview(false);
      }
    }
  }

  // ---- loop ---------------------------------------------------------------

  update(dt) {
    if (this.state === STEP.DONE) return;
    const { vehicle, input, steer } = this.ctx;

    // --- motion ---
    let speed = 0;
    const inTrouble = this.state === STEP.TROUBLE;
    if (this.gear === 'R' && input.is('reverse')) {
      speed = -(inTrouble ? SPEED.troubleshootRev : SPEED.reverse);
    } else if (this.gear === 'D' && input.is('forward')) {
      speed = SPEED.troubleshootFwd;
    }

    if (speed !== 0) {
      const before = vehicle.snapshot();
      vehicle.step(speed, dt);
      const hit = this._checkContinuous();
      if (hit) {
        if (hit !== 'wrong-way') vehicle.restore(before);
        this._enterTrouble(hit, this.state);
        speed = 0;
      }
    } else {
      vehicle.speed = 0;
    }

    // Steering buttons in troubleshoot are direct; elsewhere the step owns the wheel.
    if (inTrouble) {
      const lat = input.axis('right', 'left');
      if (lat > 0) vehicle.steerSign = STEER.LEFT;
      else if (lat < 0) vehicle.steerSign = STEER.RIGHT;
    }
    steer.set(vehicle.steerSign);

    this._updateSimulview(dt, speed !== 0);

    // --- the level-out finishes itself once the car is square ---
    if (this.state === STEP.LEVEL && Math.abs(vehicle.heading) <= PHASE2.levelOutDoneHeading) {
      vehicle.steerSign = STEER.STRAIGHT;
      this.state = STEP.SETTLE;
      const verdict = this._judge();
      if (verdict.ok) {
        this.ctx.prndl.prompt('P');
      } else {
        // Anything short of parked drops into adjust, including a merely-wide finish.
        // Settle has no steering controls of its own, so leaving the learner sitting
        // there wide of the curb with only a reverse button would be a dead end.
        this._enterTrouble(verdict.reason, STEP.SETTLE);
      }
    }

    this._renderHud();
  }

  // ---- HUD ----------------------------------------------------------------

  _renderHud() {
    const { hud } = this.ctx;
    const m = this.metrics();
    const t = this.tol;

    hud.setChips([
      {
        text: this.difficulty === 'tight' ? 'MARGIN · TIGHT' : 'MARGIN · STANDARD',
        tone: this.difficulty === 'tight' ? 'warn' : 'go',
      },
      { text: `GEAR · ${this.gear}` },
    ]);

    switch (this.state) {
      case STEP.ONE:
        hud.setBeat({
          phase: 'PHASE 2',
          step: 'STEP 1 OF 3',
          title: 'Reverse straight',
          coach:
            'Hold reverse and watch the car alongside. When you judge the moment, crank the wheel — pick the direction that swings your tail into the spot.',
        });
        hud.setActions([
          { id: 'reverse', label: 'HOLD TO REVERSE', sub: 'SPACE', kind: 'hold', hold: true },
          { id: 'turn-left', label: 'TURN LEFT', sub: 'away from curb' },
          { id: 'turn-right', label: 'TURN RIGHT', sub: 'toward curb' },
        ]);
        break;

      case STEP.TWO:
        hud.setBeat({
          phase: 'PHASE 2',
          step: 'STEP 2 OF 3',
          title: 'Full lock, ride it round',
          coach:
            'Keep reversing. Let the car swing to roughly forty-five degrees against the dashed guide, then straighten the wheel.',
        });
        hud.setActions([
          { id: 'reverse', label: 'HOLD TO REVERSE', sub: 'SPACE', kind: 'hold', hold: true },
          { id: 'straighten', label: 'STRAIGHTEN', sub: 'wheel to centre', kind: 'primary' },
        ]);
        break;

      case STEP.THREE:
        hud.setBeat({
          phase: 'PHASE 2',
          step: 'STEP 3 OF 3',
          title: 'Straight back into the spot',
          coach:
            'Wheel is centred and you are tracking into the spot. When you are deep enough, level out — the wheel goes the other way and stops itself once you are square.',
        });
        hud.setActions([
          { id: 'reverse', label: 'HOLD TO REVERSE', sub: 'SPACE', kind: 'hold', hold: true },
          { id: 'level-out', label: 'LEVEL OUT', sub: 'bring the nose in', kind: 'primary' },
        ]);
        break;

      case STEP.LEVEL:
        hud.setBeat({
          phase: 'PHASE 2',
          step: 'STEP 3 OF 3',
          title: 'Squaring up',
          coach: 'Counter-lock is in. Keep reversing gently — watch your nose clear their bumper.',
          tone: 'warn',
        });
        hud.setActions([
          { id: 'reverse', label: 'HOLD TO REVERSE', sub: 'SPACE', kind: 'hold', hold: true },
        ]);
        break;

      case STEP.SETTLE: {
        const good = m.curbDist <= t.curbGood;
        hud.setBeat({
          phase: 'PHASE 2',
          step: null,
          title: good ? 'That is a park' : 'Almost',
          coach: good
            ? 'Straight, and inside the curb line. Shift to P to finish.'
            : 'You are square but still sitting wide of the curb. Nudge it in, or shift to P and see the numbers.',
          tone: good ? 'go' : 'warn',
        });
        hud.setActions([
          { id: 'reverse', label: 'HOLD TO REVERSE', sub: 'SPACE', kind: 'hold', hold: true },
        ]);
        break;
      }

      case STEP.TROUBLE: {
        const spec = TROUBLE[this.troubleReason] || TROUBLE.stopped;
        hud.setBeat({
          phase: 'ADJUST',
          step: null,
          title: spec.title,
          coach: spec.coach,
          tone: this.troubleReason === 'learner' ? 'warn' : 'bad',
        });
        const acts = [];
        if (this.gear === 'D') {
          acts.push({ id: 'forward', label: 'HOLD FORWARD', sub: '↑', kind: 'hold', hold: true });
        } else if (this.gear === 'R') {
          acts.push({ id: 'reverse', label: 'HOLD TO REVERSE', sub: 'SPACE', kind: 'hold', hold: true });
        } else {
          acts.push({ id: 'noop', label: 'SELECT D OR R', disabled: true });
        }
        acts.push(
          { id: 'steer-left', label: '◀ LOCK LEFT' },
          { id: 'steer-straight', label: 'CENTRE' },
          { id: 'steer-right', label: 'LOCK RIGHT ▶' },
        );
        if (this.troubleReturn) {
          acts.push({ id: 'resume', label: 'RESUME STEPS', kind: 'primary' });
        }
        hud.setActions(acts);
        break;
      }

      default:
        break;
    }
  }
}

export { TROUBLE };
