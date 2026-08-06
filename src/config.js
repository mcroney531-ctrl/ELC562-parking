/**
 * config.js — every tunable number in the sim lives here.
 *
 * COORDINATE SYSTEM (the "sim plane", all units in metres)
 *   +x  = the direction of travel down the street (the learner drives toward +x)
 *   +y  = away from the curb, out into the road
 *    y=0 is the curb face. The curb is therefore on the DRIVER'S RIGHT,
 *    which is what makes "toward the curb" == "turn right" throughout.
 *   heading (theta) is measured CCW from +x. theta = 0 means parallel to the curb,
 *   nose pointing in the direction of travel.
 *
 * Rendering maps this plane to three.js as: three(x, 0, -y), mesh.rotation.y = theta.
 * That mapping is orientation-preserving for a top-down camera whose up vector is -Z,
 * so nothing is mirrored: on screen, "down toward the curb" really is the car's right.
 *
 * Every threshold marked TUNABLE is a pedagogical judgement call, not a physical
 * constant. They are the first things to adjust after play-testing.
 */

// ---------------------------------------------------------------------------
// Vehicle
// ---------------------------------------------------------------------------
export const CAR = {
  length: 4.6,
  width: 1.8,
  wheelbase: 2.7,
  // Distance from the body centre back to the rear axle (the kinematic reference
  // point). Overhangs are (length - wheelbase) / 2 at each end.
  rearAxleOffset: 1.35,
  wheelRadius: 0.33,
  wheelWidth: 0.22,
  // Full lock. The whole build rests on steering being binary, so this is the ONLY
  // steering angle the learner can ever produce — they choose its sign, never its size.
  maxSteer: (33 * Math.PI) / 180, // -> turning radius ~4.16 m at the rear axle
};

// ---------------------------------------------------------------------------
// Speeds (m/s). Deliberately slow — parallel parking is a walking-pace manoeuvre
// and the learner needs time to read the geometry.
// ---------------------------------------------------------------------------
export const SPEED = {
  phase1Drive: 3.2, // pulling up alongside, top-down phase
  phase1Lateral: 1.1, // adjusting the side gap
  // TUNABLE, and the single most important number in the build. The width of every
  // timing window in Phase 2 is a fixed distance divided by this speed, so halving it
  // doubles the learner's reaction time. 0.6 m/s is about 1.3 mph — which is also how
  // slowly you are supposed to be reversing into a parallel park.
  reverse: 0.6,
  troubleshootFwd: 0.9, // small correction moves
  troubleshootRev: 0.9,
};

// ---------------------------------------------------------------------------
// The street. Parked cars sit with their kerb-side flank 0.2 m off the curb.
// ---------------------------------------------------------------------------
export const STREET = {
  curbY: 0, // y of the curb face
  curbHeight: 0.14,
  // Deep enough that the curb-side camera still has open ground behind it after the
  // narrow-viewport correction pushes it back. Mostly out of frame; it exists so the
  // camera never ends up standing inside a building.
  sidewalkDepth: 16.0,
  roadWidth: 15.0, // the drivable width the sim reasons about
  asphaltWidth: 26.0, // how far the asphalt is actually PAINTED, so the wide
  //                     informative camera never overhangs the edge of the world
  centreLineY: 7.5,
  parkedCarY: CAR.width / 2 + 0.2, // centre-line y of the two parked cars
  laneY: 3.7, // a comfortable "alongside" centre-line for the learner
  // Length of the target spot, measured along x. Normal vs. tight is the entire
  // Phase 1 -> Phase 2 difficulty link.
  // Spot length is the master difficulty dial, because it sets how many seconds of
  // slack the learner's turn-timing decision has. Working the arc geometry through:
  // with a 4.6 m car at full lock (R ~= 4.16 m at the rear axle), the whole manoeuvre
  // consumes ~6.0 m of kerb length, so the surplus over that is the timing budget.
  spotLengthNormal: 8.2, // TUNABLE — ~1.78x car length. Long enough that a merely
  //                        workable Phase 1 entry is still recoverable in one pass.
  spotLengthTight: 7.2, // TUNABLE — ~1.57x car length. Same task, no slack for a late turn.
  spotStartX: 0, // the spot runs from spotStartX to spotStartX + spotLength
  frontCarGap: 0.0, // the front parked car begins exactly at the end of the spot
  rearCarGap: 0.2, // small buffer behind the spot before the rear parked car
};

// ---------------------------------------------------------------------------
// Phase 1 — positioning tolerances.
//
// "align" = signed distance between the learner's rear bumper and the front parked
// car's rear bumper. 0 means the two rear bumpers are exactly even, which is the
// real-world trigger point most drivers were never taught.
//
// "gap" = clear air between the two cars' facing flanks (the 2-3 ft rule).
//
// Deliberately NOT a graded score. Two bands only:
//   good     -> the alignment zone reads CLEAR, Phase 2 runs at normal margins
//   workable -> you may still shift to R, but Phase 2 runs tight
//   outside  -> the PRNDL refuses R and says why
// ---------------------------------------------------------------------------
export const PHASE1 = {
  alignGood: 0.6, // TUNABLE — +/- m of bumper-to-bumper alignment
  // The workable band is bounded by playability, not by taste: every corner of it was
  // swept against the real kinematics and still has a single-pass solution. Widen it
  // and you start handing learners entries that CANNOT be parked without a correction,
  // which is a different (and worse) promise than "harder".
  alignWorkable: 1.35, // TUNABLE
  gapGoodMin: 0.6, // TUNABLE — ~2 ft
  gapGoodMax: 1.15, // TUNABLE — ~3.8 ft
  gapWorkableMin: 0.35,
  gapWorkableMax: 1.45,
  // How far the learner may roam before the sim gently walls them in.
  driveMinX: -6,
  driveMaxX: 20,
  gapMin: 0.15,
  gapMax: 3.2,
  startX: 1.5, // the learner starts beside the spot and must pull forward
};

// ---------------------------------------------------------------------------
// Phase 2 — clearances, failure thresholds, success criteria.
// The `tight` variant is what a sloppy Phase 1 buys you.
// ---------------------------------------------------------------------------
export const PHASE2 = {
  normal: {
    spotLength: STREET.spotLengthNormal,
    curbGood: 0.45, // TUNABLE — <= this from the curb counts as parked (~18 in)
    curbTooFar: 0.62, // TUNABLE — beyond this auto-trips troubleshoot
    endGapMin: 0.28, // TUNABLE — min clear air to the car ahead/behind
    headingGood: (9 * Math.PI) / 180, // how parallel is parallel enough
  },
  tight: {
    spotLength: STREET.spotLengthTight,
    curbGood: 0.36,
    curbTooFar: 0.5,
    endGapMin: 0.2,
    headingGood: (7 * Math.PI) / 180,
  },
  // Contact tolerances — below this the sim calls it a touch, not a near miss.
  contactEpsilon: 0.02,
  // Step 3's level-out is learner-triggered, but its DIRECTION is not a choice —
  // it is always the opposite of the step 2 lock — and it stops on its own once the
  // car is square. Amount is never judged; only the moment to start it.
  levelOutDoneHeading: (2.5 * Math.PI) / 180,
  // Turning the wrong way is supposed to be visible and recoverable, not fatal.
  // Past this much heading in the wrong direction the sim steps in and says so.
  // Small on purpose. See the ordering note in phase2.js _checkContinuous: any larger
  // and the nose reaches the car in front before the sim can explain what happened.
  wrongWayHeading: (9 * Math.PI) / 180,
};

// ---------------------------------------------------------------------------
// Simulview — the automatic exterior cutaway.
//
// It is triggered by the ACT OF REVERSING inside a step, and resolves once the
// learner has produced enough motion for that step to have taught its point.
// One trigger per step: the rhythm is beat -> cutaway -> beat, never one long shot.
// ---------------------------------------------------------------------------
export const SIMULVIEW = {
  enterAfterReverseTime: 0.35, // s of held reverse before the camera commits
  transitionIn: 0.75, // s of camera lerp
  transitionOut: 0.9,
  minHold: 1.2, // s — never snap back so fast it reads as a glitch
  // Each of these must be comfortably SHORTER than the step it belongs to, so the
  // camera is always back in the informative view before the learner has to make
  // that step's call. Simulview shows you the relationship; it must not be what you
  // are looking through at the moment of decision.
  resolve: {
    // Step 1 has no steering to show, so it resolves on distance travelled.
    step1DistanceM: 0.7, // TUNABLE
    // Step 2 is the whole point — resolve once the swing is unmistakable.
    step2HeadingDeg: 20, // TUNABLE
    // Step 3 shows the wheels centring and the body settling.
    step3DistanceM: 0.7, // TUNABLE
  },
};

// ---------------------------------------------------------------------------
// Camera rigs. Offsets are in the car's own frame: (forward, up, right).
// ---------------------------------------------------------------------------
// Offsets are expressed in the car's own frame:
//   forward = +x in car space (toward the nose)
//   right   = toward the curb (see the coordinate note at the top of this file)
//   up      = height above the road
// One perspective camera serves all three views; the top-down "diagram" view is a
// very high, very narrow-FOV pose rather than a true orthographic camera, purely so
// every transition in the sim can be a single continuous move.
export const CAMERAS = {
  // Every view below was composed at this aspect. Narrower viewports are corrected
  // for rather than cropped — see CameraRig._fit.
  refAspect: 1.6,
  // Past this the perspective reads as a fisheye, so further correction is taken by
  // moving the camera back instead of opening the lens.
  maxFov: 62,
  // ...but only so far. An unbounded push walks the camera out through the scenery,
  // and a slightly cropped frame beats a view of the back of a building.
  maxDist: 1.6,
  // The cover view. Always rotated so the street runs down the screen with the bay to
  // the right of the panel, in both orientations — the composition is the point here,
  // not matching the viewport shape.
  landing: {
    height: 55,
    // Two framings, because the panel covers a different part of the screen in each
    // layout and the leftover shape is completely different.
    //   wide   — panel beside the scene; the street is pushed into the clear right side
    //   narrow — panel is a sheet from the bottom, leaving a strip at the top, so the
    //            view zooms out and sits low enough to put the bay in that strip
    wide: { center: { x: 5.5, y: 12.0 }, spanAlong: 22, spanAcross: 12 },
    narrow: { center: { x: -1.5, y: 3.2 }, spanAlong: 26, spanAcross: 12 },
  },
  topDown: {
    height: 55,
    center: { x: 4.2, y: 2.6 },
    // What the plan view must always contain, in metres. fov is derived from these
    // and the viewport aspect, so the diagram frames itself on any screen shape.
    spanAlong: 27, // down the street: rear parked car through front parked car
    spanAcross: 13.5, // sidewalk, curb, both lanes
  },
  primary: {
    // ANCHORED TO THE SPOT, not to the car. An informative view has to hold the whole
    // problem — both parked cars, the gap, the curb — in a stable frame, and a camera
    // welded to the car cannot do that while the car is swinging through 45 degrees.
    // Offsets are from the spot centre, in sim-plane metres.
    // Far enough back to hold BOTH ends of the problem: the car's start position
    // (abreast of the front parked car) and the spot itself are ~6.5 m apart, and the
    // frame has to contain the whole of that plus both parked cars.
    fromSpot: { x: 18.0, y: 15.0, up: 13.0 },
    // Drift the look-at point a little toward the car so the frame breathes with it
    // without ever losing the spot.
    lookCarWeight: 0.5,
    lookOffsetY: 1.0, // push the composition off the near sidewalk and onto the cars
    fov: 30,
  },
  simulview: {
    // Follows the car's POSITION but keeps the street's orientation — the offset is in
    // world axes, not the car's. A camera bolted to the car's heading would swing with
    // it, so the car would look still while the street tumbled, which is the exact
    // opposite of the thing this view exists to show.
    offset: { alongX: 2.5, towardCurb: 12.0, up: 7.0 },
    fov: 38,
  },
};

export const DEBUG = {
  // Set true to print the end-of-run measurements to the console as well as the debrief.
  logDebrief: false,
};
