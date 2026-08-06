/**
 * cameras.js — one perspective camera, three poses, continuous moves between them.
 *
 * Views:
 *   topDown    — the Phase 1 diagram
 *   primary    — the Phase 2 informative view, looking into the spot
 *   simulview  — the automatic rear-quarter cutaway that teaches the direction
 *                relationship (wheels turn this way -> tail swings that way)
 *
 * Simulview is deliberately not a free camera and not opt-in. It is a beat in the
 * instruction: it arrives when the learner reverses inside a step and it leaves once
 * that step's motion has made its point.
 */

import * as THREE from '../vendor/three.module.js';
import { CAMERAS } from './config.js';
import { ease } from './geometry.js';

export class CameraRig {
  constructor(aspect) {
    this.camera = new THREE.PerspectiveCamera(CAMERAS.primary.fov, aspect, 0.1, 400);
    this.view = 'topDown';

    this.cur = {
      pos: new THREE.Vector3(),
      target: new THREE.Vector3(),
      up: new THREE.Vector3(0, 0, -1),
      fov: CAMERAS.topDown.fov,
    };
    this.from = {
      pos: new THREE.Vector3(),
      target: new THREE.Vector3(),
      up: new THREE.Vector3(0, 0, -1),
      fov: CAMERAS.topDown.fov,
    };
    this.t = 1;
    this.duration = 1;
    this._scratch = {
      pos: new THREE.Vector3(),
      target: new THREE.Vector3(),
      up: new THREE.Vector3(),
    };
  }

  setAspect(aspect) {
    this.aspect = aspect;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /** Begin a move to a named view. duration <= 0 snaps. */
  setView(name, duration = 0.8) {
    if (this.view === name && this.t >= 1) return;
    this.from.pos.copy(this.cur.pos);
    this.from.target.copy(this.cur.target);
    this.from.up.copy(this.cur.up);
    this.from.fov = this.cur.fov;
    this.view = name;
    this.duration = Math.max(duration, 0.0001);
    this.t = duration <= 0 ? 1 : 0;
  }

  get isMoving() {
    return this.t < 1;
  }

  /**
   * Where the spot is, in sim-plane coords. The primary view hangs off this rather
   * than off the car — set it whenever the street is re-laid.
   */
  setAnchor(x, y) {
    this.anchor = { x, y };
  }

  /**
   * Vertical fov that preserves the HORIZONTAL extent a view was composed for.
   *
   * three.js fov is vertical, so a narrow viewport silently crops the sides — which
   * on a portrait phone turns a street scene into a useless vertical slice. Widening
   * fov fixes it up to the point where the perspective starts to look like a fisheye;
   * past that cap the remainder is taken by pushing the camera back instead.
   */
  _fit(baseFov, maxFov) {
    const aspect = this.aspect || 1.6;
    const ref = CAMERAS.refAspect;
    if (aspect >= ref) return { fov: baseFov, dist: 1 };
    const wantTan = Math.tan((baseFov * Math.PI) / 360) * ref; // half-width per unit depth
    const needTan = wantTan / aspect;
    const maxTan = Math.tan((maxFov * Math.PI) / 360);
    if (needTan <= maxTan) return { fov: (2 * Math.atan(needTan) * 180) / Math.PI, dist: 1 };
    return { fov: maxFov, dist: Math.min(needTan / maxTan, CAMERAS.maxDist) };
  }

  /** Move the camera away from its target along the same axis, keeping the framing. */
  static _pushBack(out, scale) {
    if (scale === 1) return;
    out.pos.sub(out.target).multiplyScalar(scale).add(out.target);
  }

  /** The pose this view wants right now, given where the car is. */
  _desired(car, out) {
    const aspect = this.aspect || 1.6;

    if (this.view === 'topDown' || this.view === 'landing') {
      const landing = this.view === 'landing';
      const base = landing ? CAMERAS.landing : CAMERAS.topDown;
      const cfg = landing ? { ...base, ...(aspect >= 1 ? base.wide : base.narrow) } : base;
      const c = cfg.center;
      // Portrait turns the plan through 90 degrees so the street runs DOWN the screen
      // instead of across it. The scene is long and thin; the viewport should be
      // pointed the same way rather than cropping most of the street away.
      // up = +x  ->  travel direction is up-screen and the curb sits on the right,
      // which is the same relationship the driver has, and it is a pure rotation of
      // the landscape layout (no mirroring).
      // The cover is always rotated; the Phase 1 diagram only rotates when the
      // viewport is portrait.
      const portrait = landing || aspect < 1;
      out.up.set(portrait ? 1 : 0, 0, portrait ? 0 : -1);
      // Screen-vertical / screen-horizontal spans swap with the rotation.
      const spanV = portrait ? cfg.spanAlong : cfg.spanAcross;
      const spanH = portrait ? cfg.spanAcross : cfg.spanAlong;
      const tan = Math.max(spanV, spanH / aspect) / (2 * cfg.height);
      out.pos.set(c.x, cfg.height, -c.y);
      out.target.set(c.x, 0, -c.y);
      out.fov = (2 * Math.atan(tan) * 180) / Math.PI;
      return out;
    }

    if (this.view === 'simulview') {
      const cfg = CAMERAS.simulview;
      const o = cfg.offset;
      out.pos.set(car.x + o.alongX, o.up, -(car.y - o.towardCurb));
      out.target.set(car.x, 0.7, -car.y);
      out.up.set(0, 1, 0);
      const f = this._fit(cfg.fov, CAMERAS.maxFov);
      out.fov = f.fov;
      CameraRig._pushBack(out, f.dist);
      return out;
    }

    const cfg = CAMERAS.primary;
    const a = this.anchor || { x: 0, y: 0 };
    out.pos.set(a.x + cfg.fromSpot.x, cfg.fromSpot.up, -(a.y + cfg.fromSpot.y));
    const w = cfg.lookCarWeight;
    out.target.set(
      a.x + (car.x - a.x) * w,
      0.75,
      -(a.y + (car.y - a.y) * w + cfg.lookOffsetY),
    );
    out.up.set(0, 1, 0);
    const f = this._fit(cfg.fov, CAMERAS.maxFov);
    out.fov = f.fov;
    CameraRig._pushBack(out, f.dist);
    return out;
  }

  update(dt, car) {
    const want = this._desired(car, this._scratch);

    if (this.t < 1) {
      this.t = Math.min(1, this.t + dt / this.duration);
      const k = ease(this.t);
      this.cur.pos.lerpVectors(this.from.pos, want.pos, k);
      this.cur.target.lerpVectors(this.from.target, want.target, k);
      this.cur.up.lerpVectors(this.from.up, want.up, k).normalize();
      this.cur.fov = this.from.fov + (want.fov - this.from.fov) * k;
    } else {
      // Gentle smoothing once settled, so the 3D views don't jitter with the car.
      const k = 1 - Math.exp(-dt * 9);
      this.cur.pos.lerp(want.pos, k);
      this.cur.target.lerp(want.target, k);
      this.cur.up.copy(want.up);
      this.cur.fov = want.fov;
    }

    this.camera.position.copy(this.cur.pos);
    this.camera.up.copy(this.cur.up);
    this.camera.lookAt(this.cur.target);
    if (Math.abs(this.camera.fov - this.cur.fov) > 1e-4) {
      this.camera.fov = this.cur.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  /** Put the camera exactly where the current view wants it, with no move. */
  snapTo(car) {
    const want = this._desired(car, this._scratch);
    this.cur.pos.copy(want.pos);
    this.cur.target.copy(want.target);
    this.cur.up.copy(want.up);
    this.cur.fov = want.fov;
    this.t = 1;
    this.camera.position.copy(this.cur.pos);
    this.camera.up.copy(this.cur.up);
    this.camera.lookAt(this.cur.target);
    this.camera.fov = this.cur.fov;
    this.camera.updateProjectionMatrix();
  }
}
