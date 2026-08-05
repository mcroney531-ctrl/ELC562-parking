/**
 * vehicle.js — the kinematic bicycle model, referenced at the rear axle.
 *
 * The rear-axle reference is not an implementation convenience, it is the whole
 * teaching point: when you reverse, the rear axle traces the arc and the nose
 * swings the opposite way. Simulview exists to make that visible, so the maths
 * underneath had better actually do it.
 *
 * Steering is quantised to {-full, 0, +full} by design. See config.CAR.maxSteer.
 */

import { CAR } from './config.js';
import { obb, wrapAngle } from './geometry.js';

export const STEER = {
  LEFT: 1, // wheels turned toward the road, away from the curb
  STRAIGHT: 0,
  RIGHT: -1, // wheels turned toward the curb
};

export class Vehicle {
  constructor() {
    this.reset(0, 0, 0);
  }

  reset(bodyX, bodyY, heading) {
    this.heading = heading;
    // Store the rear axle; derive the body centre on demand.
    this.rx = bodyX - Math.cos(heading) * CAR.rearAxleOffset;
    this.ry = bodyY - Math.sin(heading) * CAR.rearAxleOffset;
    this.steerSign = STEER.STRAIGHT;
    this.speed = 0;
    // Odometry, reset per step, feeding Simulview's resolve conditions.
    this.stepDistance = 0;
    this.stepHeadingDelta = 0;
    this.totalReverseDistance = 0;
  }

  resetStepOdometry() {
    this.stepDistance = 0;
    this.stepHeadingDelta = 0;
  }

  get steerAngle() {
    return this.steerSign * CAR.maxSteer;
  }

  /** Body centre in the sim plane. */
  get x() {
    return this.rx + Math.cos(this.heading) * CAR.rearAxleOffset;
  }

  get y() {
    return this.ry + Math.sin(this.heading) * CAR.rearAxleOffset;
  }

  /** Place the car by its body centre (used by Phase 1's direct positioning). */
  setBodyPosition(bodyX, bodyY, heading = this.heading) {
    this.heading = heading;
    this.rx = bodyX - Math.cos(heading) * CAR.rearAxleOffset;
    this.ry = bodyY - Math.sin(heading) * CAR.rearAxleOffset;
  }

  /** The car's footprint, for every clearance and contact test in the sim. */
  box() {
    return obb(this.x, this.y, CAR.length / 2, CAR.width / 2, this.heading);
  }

  /**
   * Advance one step. `speed` is signed: negative is reverse, which is where all
   * the interesting behaviour lives.
   */
  step(speed, dt) {
    this.speed = speed;
    if (speed === 0) return;
    const d = speed * dt;
    const before = this.heading;

    this.rx += Math.cos(this.heading) * d;
    this.ry += Math.sin(this.heading) * d;
    this.heading = wrapAngle(
      this.heading + (d / CAR.wheelbase) * Math.tan(this.steerAngle),
    );

    this.stepDistance += Math.abs(d);
    this.stepHeadingDelta += Math.abs(wrapAngle(this.heading - before));
    if (speed < 0) this.totalReverseDistance += Math.abs(d);
  }

  /**
   * Snapshot for undo. The troubleshoot layer needs to be able to say "that move
   * made it worse" without the learner losing their place.
   */
  snapshot() {
    return {
      rx: this.rx,
      ry: this.ry,
      heading: this.heading,
      steerSign: this.steerSign,
    };
  }

  restore(s) {
    this.rx = s.rx;
    this.ry = s.ry;
    this.heading = s.heading;
    this.steerSign = s.steerSign;
  }
}
