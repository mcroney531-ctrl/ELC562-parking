/**
 * world.js — the street, the two parked cars, the spot, and the Phase 1 alignment zone.
 *
 * Holds both the three.js scene graph and the plain-maths description of the same
 * geometry (the OBBs), because every clearance question in the sim is answered
 * against the maths, never against the meshes.
 */

import * as THREE from '../vendor/three.module.js';
import { CAR, STREET, PHASE1 } from './config.js';
import { obb } from './geometry.js';

const PALETTE = {
  asphalt: 0x3a3f45,
  sidewalk: 0x9aa0a6,
  curb: 0xd8dade,
  laneMark: 0xe8c34a,
  spotPaint: 0xf2f4f7,
  learner: 0x2f7fd6,
  parked: 0x6f7480,
  parkedAlt: 0x8a6f5e,
  glass: 0x1c2a38,
  tyre: 0x15171a,
  zoneIdle: 0xf0a63c,
  zoneClear: 0x35c07a,
  zoneBad: 0xe05a5a,
};

/** A blocky but readable car. Front wheels are exposed so steering can be shown. */
export function buildCarMesh(color, { learner = false } = {}) {
  const g = new THREE.Group();

  const bodyH = 0.62;
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(CAR.length, bodyH, CAR.width),
    new THREE.MeshLambertMaterial({ color }),
  );
  body.position.y = CAR.wheelRadius + bodyH / 2;
  body.castShadow = true;
  g.add(body);

  const cabinL = CAR.length * 0.46;
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(cabinL, 0.52, CAR.width * 0.86),
    new THREE.MeshLambertMaterial({ color: PALETTE.glass }),
  );
  cabin.position.set(-0.15, CAR.wheelRadius + bodyH + 0.24, 0);
  cabin.castShadow = true;
  g.add(cabin);

  // A roof patch in the body colour so the car reads as directional from top-down.
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(cabinL * 0.8, 0.06, CAR.width * 0.7),
    new THREE.MeshLambertMaterial({ color }),
  );
  roof.position.set(-0.15, CAR.wheelRadius + bodyH + 0.51, 0);
  g.add(roof);

  // A nose wedge: from directly overhead you must never be in doubt which way
  // the car is pointing, or Phase 1 teaches nothing.
  const nose = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.2, CAR.width * 0.5),
    new THREE.MeshLambertMaterial({ color: learner ? 0xf7f9fc : 0xc9ccd2 }),
  );
  nose.position.set(CAR.length / 2 - 0.26, CAR.wheelRadius + bodyH - 0.06, 0);
  g.add(nose);

  const wheelGeo = new THREE.CylinderGeometry(
    CAR.wheelRadius,
    CAR.wheelRadius,
    CAR.wheelWidth,
    18,
  );
  const wheelMat = new THREE.MeshLambertMaterial({ color: PALETTE.tyre });
  const halfTrack = CAR.width / 2 - CAR.wheelWidth / 2 - 0.03;
  const frontX = CAR.wheelbase / 2;
  const rearX = -CAR.wheelbase / 2;

  const frontWheels = [];
  for (const [wx, wz, isFront] of [
    [frontX, -halfTrack, true],
    [frontX, halfTrack, true],
    [rearX, -halfTrack, false],
    [rearX, halfTrack, false],
  ]) {
    // A pivot at the wheel centre so the front pair can be steered about Y.
    const pivot = new THREE.Group();
    pivot.position.set(wx, CAR.wheelRadius, wz);
    const wheel = new THREE.Mesh(wheelGeo, wheelMat);
    wheel.rotation.x = Math.PI / 2;
    wheel.castShadow = true;
    pivot.add(wheel);
    g.add(pivot);
    if (isFront) frontWheels.push(pivot);
  }

  g.userData.frontWheels = frontWheels;
  // The body group is positioned at the BODY CENTRE, but the kinematics track the
  // rear axle, so callers place this group using Vehicle's derived body centre.
  return g;
}

/** Turn the visible front wheels. Purely cosmetic — the maths already happened. */
export function setMeshSteer(mesh, steerAngle) {
  for (const w of mesh.userData.frontWheels) w.rotation.y = steerAngle;
}

/**
 * A flat ground ribbon of fixed width that follows an arbitrary polyline.
 * Returns { mesh, setPath(points, height) } where points are sim-plane {x, y}.
 * Used for anything that has to be legible on the road surface from a distance.
 */
function makeRibbon(segments, color, width) {
  const n = segments;
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(n * 2 * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const idx = [];
  for (let i = 0; i < n - 1; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    }),
  );
  mesh.frustumCulled = false;

  return {
    mesh,
    setPath(points, height) {
      const hw = width / 2;
      const last = points.length - 1;
      // Resample the input across the ribbon's fixed vertex count. Indexing straight
      // into `points` silently truncates any path longer than the ribbon, which is
      // exactly how the cover's hero path came out as a stub.
      const at = (i) => Math.round((i / Math.max(n - 1, 1)) * last);
      for (let i = 0; i < n; i++) {
        const k = at(i);
        const p = points[k];
        // Normal from the local tangent, so corners stay a constant width.
        const a = points[Math.max(0, k - 1)];
        const b = points[Math.min(last, k + 1)];
        let tx = b.x - a.x;
        let ty = b.y - a.y;
        const len = Math.hypot(tx, ty) || 1;
        tx /= len;
        ty /= len;
        const nx = -ty * hw;
        const ny = tx * hw;
        positions[i * 6 + 0] = p.x + nx;
        positions[i * 6 + 1] = height;
        positions[i * 6 + 2] = -(p.y + ny);
        positions[i * 6 + 3] = p.x - nx;
        positions[i * 6 + 4] = height;
        positions[i * 6 + 5] = -(p.y - ny);
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}

/** Sim plane (x, y) -> three.js world. See config.js for why this mapping is safe. */
export function place(mesh, x, y, heading, groundY = 0) {
  mesh.position.set(x, groundY, -y);
  mesh.rotation.y = heading;
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.spotLength = STREET.spotLengthNormal;
    this.root = new THREE.Group();
    scene.add(this.root);
    this._buildStatic();
    this._buildCars();
    this._buildSpotMarkings();
    this._buildAlignmentZone();
    this._buildSteerViz();
    this._buildBayOutline();
    this.setSpotLength(this.spotLength);
  }

  // ---- derived geometry -------------------------------------------------

  get spotStartX() {
    return STREET.spotStartX;
  }

  get spotEndX() {
    return STREET.spotStartX + this.spotLength;
  }

  /** Centre of the front parked car — the one the learner pulls alongside. */
  get frontCarX() {
    return this.spotEndX + STREET.frontCarGap + CAR.length / 2;
  }

  get rearCarX() {
    return this.spotStartX - STREET.rearCarGap - CAR.length / 2;
  }

  /** Where the learner's body centre should sit for a textbook Phase 1 position. */
  get targetAlignX() {
    // Rear bumpers even: learnerX - L/2 == frontCarX - L/2, i.e. exactly abreast.
    return this.frontCarX;
  }

  get parkedFlankY() {
    return STREET.parkedCarY + CAR.width / 2;
  }

  frontCarBox() {
    return obb(this.frontCarX, STREET.parkedCarY, CAR.length / 2, CAR.width / 2, 0);
  }

  rearCarBox() {
    return obb(this.rearCarX, STREET.parkedCarY, CAR.length / 2, CAR.width / 2, 0);
  }

  /** Ideal final resting pose in the spot, used for the debrief and the ghost target. */
  idealParkedPose() {
    return {
      x: (this.spotStartX + this.spotEndX) / 2,
      y: STREET.parkedCarY,
      heading: 0,
    };
  }

  // ---- scene construction ------------------------------------------------

  _buildStatic() {
    // Note the sign convention: these are all SIM-plane y values, converted to three
    // z with a negation. The near sidewalk is at NEGATIVE sim y (behind the curb);
    // the road runs off into POSITIVE sim y.
    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(110, STREET.asphaltWidth),
      new THREE.MeshLambertMaterial({ color: PALETTE.asphalt }),
    );
    road.rotation.x = -Math.PI / 2;
    road.position.set(6, 0, -(STREET.asphaltWidth / 2));
    road.receiveShadow = true;
    this.root.add(road);
    this.roadMesh = road;
    this.walkMeshes = [];
    this.buildingMeshes = [];

    const mkWalk = (centreSimY, depth) => {
      const walk = new THREE.Mesh(
        new THREE.BoxGeometry(110, STREET.curbHeight, depth),
        new THREE.MeshLambertMaterial({ color: PALETTE.sidewalk }),
      );
      walk.position.set(6, STREET.curbHeight / 2, -centreSimY);
      walk.receiveShadow = true;
      this.root.add(walk);
      this.walkMeshes.push(walk);
    };
    mkWalk(-STREET.sidewalkDepth / 2, STREET.sidewalkDepth);
    mkWalk(STREET.asphaltWidth + STREET.sidewalkDepth / 2, STREET.sidewalkDepth);

    // Buildings along both sides. Purely so the exterior cameras have a horizon
    // instead of a void — depth cues are what make a moving shot read as "the car is
    // moving" rather than "the car is spinning".
    const rows = [
      -(STREET.sidewalkDepth + 3), // behind the near sidewalk
      STREET.asphaltWidth + STREET.sidewalkDepth + 3, // across the street
    ];
    for (let r = 0; r < rows.length; r++) {
      for (let i = -40; i < 70; i += 7) {
        const h = 7 + ((i * 37 * (r + 1)) % 11);
        const b = new THREE.Mesh(
          new THREE.BoxGeometry(6.2, h, 6),
          new THREE.MeshLambertMaterial({ color: i % 14 === 0 ? 0x33383f : 0x2b3037 }),
        );
        b.position.set(i, h / 2, -rows[r]);
        this.root.add(b);
        this.buildingMeshes.push(b);
      }
    }

    // The curb face itself — the thing the learner is judging distance to.
    const curb = new THREE.Mesh(
      new THREE.BoxGeometry(70, STREET.curbHeight + 0.01, 0.08),
      new THREE.MeshLambertMaterial({ color: PALETTE.curb }),
    );
    curb.position.set(6, (STREET.curbHeight + 0.01) / 2, -0.04);
    this.root.add(curb);

    // Centre line, so "how square am I to the street" has a reference.
    for (let i = -20; i < 50; i += 4) {
      const dash = new THREE.Mesh(
        new THREE.PlaneGeometry(2.2, 0.14),
        new THREE.MeshBasicMaterial({ color: PALETTE.laneMark }),
      );
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(i, 0.012, -STREET.centreLineY);
      this.root.add(dash);
    }
  }

  /**
   * Ground-projected steering readout: where the front wheels are pointed, and the
   * arc the rear axle is about to trace if nothing changes.
   *
   * This is the actual payload of Simulview. A camera angle alone shows you that the
   * car is swinging; these two marks show you WHY, and they stay legible at any
   * distance, which a 33-degree tyre angle on a 0.33 m wheel does not.
   */
  /**
   * Repaint the street for the cover. Lighting alone will not do it — asphalt at
   * 0x3a3f45 stays dark however hard you light it, and the cover wants the bright
   * map look of the mock. Geometry is untouched; only the materials change.
   */
  setDaylight(on) {
    this.roadMesh.material.color.setHex(on ? 0x7f868d : PALETTE.asphalt);
    for (const w of this.walkMeshes) w.material.color.setHex(on ? 0xd7dce1 : PALETTE.sidewalk);
    for (const [i, b] of this.buildingMeshes.entries()) {
      b.material.color.setHex(on ? (i % 2 ? 0xb9c0c7 : 0xa9b1b9) : i % 2 ? 0x2b3037 : 0x33383f);
    }
    this.spotPaint.material.opacity = on ? 0.3 : 0.16;
  }

  /**
   * The manoeuvre drawn on the road, for the cover screen. Points come from the real
   * kinematics (see landing.js), so the hero line is the actual path, not an artistic
   * swoosh that happens to look parked-ish.
   */
  setHeroPath(points) {
    if (!this.heroPath) {
      this.heroPath = makeRibbon(64, 0x2b7fe0, 0.6);
      this.heroPath.mesh.visible = false;
      this.root.add(this.heroPath.mesh);
    }
    if (points) this.heroPath.setPath(points, 0.06);
  }

  /** Blue outline around the target bay, matching the cover mock's marked space. */
  _buildBayOutline() {
    this.bayOutline = makeRibbon(52, 0x2b7fe0, 0.22);
    this.bayOutline.mesh.visible = false;
    this.root.add(this.bayOutline.mesh);
  }

  _layoutBayOutline() {
    if (!this.bayOutline) return;
    const x0 = this.spotStartX + 0.15;
    const x1 = this.spotEndX - 0.15;
    const y0 = 0.18;
    const y1 = STREET.parkedCarY + CAR.width / 2 + 0.25;
    this.bayOutline.setPath(
      [
        { x: x0, y: y0 },
        { x: x1, y: y0 },
        { x: x1, y: y1 },
        { x: x0, y: y1 },
        { x: x0, y: y0 },
      ],
      0.045,
    );
  }

  setHeroPathVisible(v) {
    if (this.heroPath) this.heroPath.mesh.visible = v;
    if (this.bayOutline) this.bayOutline.mesh.visible = v;
  }

  _buildSteerViz() {
    this.steerViz = new THREE.Group();
    this.steerViz.visible = false;
    this.root.add(this.steerViz);

    // WebGL ignores LineBasicMaterial.linewidth — every Line is one device pixel,
    // which is invisible from ten metres up. Ground marks that have to be read at a
    // glance are built as flat ribbons instead.
    this.wheelRays = [makeRibbon(2, 0xffd166, 0.15), makeRibbon(2, 0xffd166, 0.15)];
    for (const r of this.wheelRays) this.steerViz.add(r.mesh);
    this.swingArc = makeRibbon(30, PALETTE.zoneClear, 0.17);
    this.steerViz.add(this.swingArc.mesh);
  }

  /**
   * @param {object} v   the Vehicle
   * @param {number} L   wheelbase
   * @param {boolean} on
   */
  updateSteerViz(v, L, on) {
    if (!this.steerViz) return;
    this.steerViz.visible = on;
    if (!on) return;

    const h = 0.05;
    const c = Math.cos(v.heading);
    const s = Math.sin(v.heading);
    // Front axle centre, then out to each wheel along the car's lateral axis.
    const fx = v.rx + c * L;
    const fy = v.ry + s * L;
    const half = 0.72;
    const wa = v.heading + v.steerAngle; // direction the tyres are actually pointing
    // Centred on the wheel rather than projected forward from it: during the turn the
    // wheels point straight at the car in front, and a long forward ray would spend
    // most of the step hidden underneath it.
    const back = -0.85;
    const fwd = 1.8;
    for (let i = 0; i < 2; i++) {
      const sgn = i === 0 ? 1 : -1;
      const px = fx + -s * half * sgn;
      const py = fy + c * half * sgn;
      this.wheelRays[i].setPath([
        { x: px + Math.cos(wa) * back, y: py + Math.sin(wa) * back },
        { x: px + Math.cos(wa) * fwd, y: py + Math.sin(wa) * fwd },
      ], h);
    }

    // Integrate the bicycle model forward in reverse to draw where the rear axle is
    // headed. Same equations the sim actually runs, so the line cannot lie.
    const pts = [];
    let x = v.rx;
    let y = v.ry;
    let th = v.heading;
    const stepLen = -0.19; // reversing
    for (let i = 0; i < 30; i++) {
      pts.push({ x, y });
      x += Math.cos(th) * stepLen;
      y += Math.sin(th) * stepLen;
      th += (stepLen / L) * Math.tan(v.steerAngle);
    }
    this.swingArc.setPath(pts, h);
  }

  _buildCars() {
    this.frontCarMesh = buildCarMesh(PALETTE.parked);
    this.rearCarMesh = buildCarMesh(PALETTE.parkedAlt);
    this.root.add(this.frontCarMesh, this.rearCarMesh);
  }

  _buildSpotMarkings() {
    this.spotGroup = new THREE.Group();
    this.root.add(this.spotGroup);

    this.spotPaint = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        color: PALETTE.spotPaint,
        transparent: true,
        opacity: 0.16,
      }),
    );
    this.spotPaint.rotation.x = -Math.PI / 2;
    this.spotGroup.add(this.spotPaint);

    // The curb-distance tolerance band. This is the visible face of the Phase 1 ->
    // Phase 2 difficulty link: on a poor entry it visibly narrows.
    this.curbBand = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        color: PALETTE.zoneClear,
        transparent: true,
        opacity: 0.22,
      }),
    );
    this.curbBand.rotation.x = -Math.PI / 2;
    this.spotGroup.add(this.curbBand);

    // A painted 45-degree reference, the digital equivalent of the cone a driving
    // instructor drops on the tarmac. Only shown during step 2, where the learner
    // has to judge "am I round far enough yet?" — it gives the eye something to
    // compare the car's axis against without ever putting a number on screen.
    this.angleGuide = makeRibbon(2, PALETTE.zoneIdle, 0.16);
    this.angleGuide.mesh.visible = false;
    this.root.add(this.angleGuide.mesh);
  }

  /** Lay the 45-degree guide through the spot. */
  _layoutAngleGuide() {
    const ax = this.spotStartX + 1.0;
    const ay = 0.7;
    const len = 7.0;
    const d = Math.SQRT1_2 * len;
    this.angleGuide.setPath([{ x: ax, y: ay }, { x: ax + d, y: ay + d }], 0.035);
  }

  setAngleGuideVisible(v) {
    this.angleGuide.mesh.visible = v;
  }

  _buildAlignmentZone() {
    // A dashed outline the learner parks their car inside during Phase 1.
    this.zoneGroup = new THREE.Group();
    this.root.add(this.zoneGroup);

    this.zoneFill = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        color: PALETTE.zoneIdle,
        transparent: true,
        opacity: 0.14,
      }),
    );
    this.zoneFill.rotation.x = -Math.PI / 2;
    this.zoneGroup.add(this.zoneFill);

    this.zoneEdges = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineDashedMaterial({
        color: PALETTE.zoneIdle,
        dashSize: 0.45,
        gapSize: 0.3,
        linewidth: 1,
      }),
    );
    this.zoneGroup.add(this.zoneEdges);

    // The single most under-taught cue in the whole manoeuvre: the two rear
    // bumpers coming level. Draw it as an explicit line across the road.
    this.bumperLine = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineDashedMaterial({
        color: PALETTE.zoneIdle,
        dashSize: 0.3,
        gapSize: 0.22,
      }),
    );
    this.zoneGroup.add(this.bumperLine);
  }

  // ---- layout ------------------------------------------------------------

  /** Re-lay the street for a given spot length. Called once, before Phase 1 starts. */
  setSpotLength(len) {
    this.spotLength = len;
    place(this.frontCarMesh, this.frontCarX, STREET.parkedCarY, 0);
    place(this.rearCarMesh, this.rearCarX, STREET.parkedCarY, 0);

    const spotMidX = (this.spotStartX + this.spotEndX) / 2;
    this.spotPaint.scale.set(this.spotLength, CAR.width + 0.9, 1);
    this.spotPaint.position.set(spotMidX, 0.014, -(STREET.parkedCarY + 0.1));

    this._layoutZone();
    this._layoutAngleGuide();
    this._layoutBayOutline();
    this.setCurbBand(null);
  }

  /**
   * Draw the acceptable curb-distance band inside the spot.
   * `curbGood` is the tolerance in metres; null hides the band (Phase 1).
   */
  setCurbBand(curbGood) {
    if (curbGood == null) {
      this.curbBand.visible = false;
      return;
    }
    this.curbBand.visible = true;
    const depth = Math.max(curbGood, 0.05);
    this.curbBand.scale.set(this.spotLength, depth, 1);
    this.curbBand.position.set(
      (this.spotStartX + this.spotEndX) / 2,
      0.02,
      -(depth / 2),
    );
  }

  _layoutZone() {
    const gapMid = (PHASE1.gapGoodMin + PHASE1.gapGoodMax) / 2;
    const centreY = this.parkedFlankY + gapMid + CAR.width / 2;
    const halfW = (PHASE1.gapGoodMax - PHASE1.gapGoodMin) / 2 + CAR.width / 2;
    const halfL = PHASE1.alignGood + CAR.length / 2;

    this.zoneCentre = { x: this.targetAlignX, y: centreY };
    this.zoneHalf = { l: halfL, w: halfW };

    this.zoneFill.scale.set(halfL * 2, halfW * 2, 1);
    this.zoneFill.position.set(this.targetAlignX, 0.016, -centreY);

    const x0 = this.targetAlignX - halfL;
    const x1 = this.targetAlignX + halfL;
    const y0 = centreY - halfW;
    const y1 = centreY + halfW;
    const h = 0.03;
    const pts = [
      x0, h, -y0, x1, h, -y0,
      x1, h, -y0, x1, h, -y1,
      x1, h, -y1, x0, h, -y1,
      x0, h, -y1, x0, h, -y0,
    ];
    this.zoneEdges.geometry.dispose();
    this.zoneEdges.geometry = new THREE.BufferGeometry();
    this.zoneEdges.geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(pts, 3),
    );
    this.zoneEdges.computeLineDistances();

    const bx = this.spotEndX; // both rear bumpers live on this x when aligned
    this.bumperLine.geometry.dispose();
    this.bumperLine.geometry = new THREE.BufferGeometry();
    this.bumperLine.geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [bx, h, -(STREET.parkedCarY - CAR.width / 2), bx, h, -(centreY + halfW + 0.8)],
        3,
      ),
    );
    this.bumperLine.computeLineDistances();
  }

  /** Recolour the alignment zone. state: 'idle' | 'clear' | 'workable' | 'blocked'. */
  setZoneState(state) {
    const color =
      state === 'clear'
        ? PALETTE.zoneClear
        : state === 'blocked'
          ? PALETTE.zoneBad
          : PALETTE.zoneIdle;
    this.zoneFill.material.color.setHex(color);
    this.zoneEdges.material.color.setHex(color);
    this.bumperLine.material.color.setHex(color);
    this.zoneFill.material.opacity = state === 'clear' ? 0.24 : 0.14;
  }

  setZoneVisible(v) {
    this.zoneGroup.visible = v;
  }

  setSpotVisible(v) {
    this.spotGroup.visible = v;
  }
}

export { PALETTE };
