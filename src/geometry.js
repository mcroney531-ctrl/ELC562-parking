/**
 * geometry.js — oriented-box maths in the sim plane.
 *
 * Everything the sim needs to answer "did the front of my car clear the rear bumper
 * of the car ahead?" and "how much clear air is left behind me?" reduces to
 * separating-axis tests between rotated rectangles, so that is all this file does.
 */

/** An oriented bounding box: centre (x, y), half-extents along its own axes, heading. */
export function obb(x, y, halfLength, halfWidth, heading = 0) {
  return { x, y, hl: halfLength, hw: halfWidth, h: heading };
}

/** The four corners, counter-clockwise, in the sim plane. */
export function corners(b) {
  const c = Math.cos(b.h);
  const s = Math.sin(b.h);
  // forward = (c, s), left = (-s, c)
  const fx = c * b.hl;
  const fy = s * b.hl;
  const lx = -s * b.hw;
  const ly = c * b.hw;
  return [
    { x: b.x + fx + lx, y: b.y + fy + ly }, // front-left
    { x: b.x + fx - lx, y: b.y + fy - ly }, // front-right
    { x: b.x - fx - lx, y: b.y - fy - ly }, // rear-right
    { x: b.x - fx + lx, y: b.y - fy + ly }, // rear-left
  ];
}

function project(pts, ax, ay) {
  let min = Infinity;
  let max = -Infinity;
  for (const p of pts) {
    const v = p.x * ax + p.y * ay;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return { min, max };
}

/**
 * Signed separation between two oriented boxes via SAT.
 *   > 0  -> the boxes are apart by this much (the tightest gap between them)
 *   <= 0 -> they overlap by this much
 * This single number is what the sim uses for both "is that a collision?" and
 * "how much room do I have left?", which keeps contact and clearance consistent.
 */
export function separation(a, b) {
  const ca = corners(a);
  const cb = corners(b);
  const axes = [
    { x: Math.cos(a.h), y: Math.sin(a.h) },
    { x: -Math.sin(a.h), y: Math.cos(a.h) },
    { x: Math.cos(b.h), y: Math.sin(b.h) },
    { x: -Math.sin(b.h), y: Math.cos(b.h) },
  ];
  let best = -Infinity;
  for (const ax of axes) {
    const pa = project(ca, ax.x, ax.y);
    const pb = project(cb, ax.x, ax.y);
    // Gap on this axis: positive when the intervals miss each other.
    const gap = Math.max(pa.min - pb.max, pb.min - pa.max);
    if (gap > best) best = gap;
    // Any axis with a positive gap already proves separation; keep scanning so we
    // return the largest (i.e. the true minimum distance along the best axis).
  }
  return best;
}

/** Lowest y reached by any corner — used for curb strikes (curb face is y = 0). */
export function minY(b) {
  let m = Infinity;
  for (const p of corners(b)) if (p.y < m) m = p.y;
  return m;
}

/** Distance from the curb face to the nearest part of the box. Negative = over the curb. */
export function curbDistance(b) {
  return minY(b);
}

/** Extreme x reached by any corner. dir = -1 for rearmost, +1 for foremost. */
export function extremeX(b, dir) {
  let m = dir > 0 ? -Infinity : Infinity;
  for (const p of corners(b)) {
    if (dir > 0 ? p.x > m : p.x < m) m = p.x;
  }
  return m;
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Smoothstep-eased 0..1, for camera transitions that don't feel mechanical. */
export function ease(t) {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

/** Wrap an angle to (-pi, pi]. */
export function wrapAngle(a) {
  let r = a;
  while (r > Math.PI) r -= 2 * Math.PI;
  while (r <= -Math.PI) r += 2 * Math.PI;
  return r;
}

export const toDeg = (r) => (r * 180) / Math.PI;
export const toRad = (d) => (d * Math.PI) / 180;

/** Metres -> a short human string. The debrief speaks feet-and-inches, like a driving test. */
export function metresToFeetInches(m) {
  const totalInches = Math.abs(m) * 39.3701;
  const feet = Math.floor(totalInches / 12);
  const inches = Math.round(totalInches - feet * 12);
  const sign = m < 0 ? '-' : '';
  if (feet === 0) return `${sign}${inches} in`;
  if (inches === 0) return `${sign}${feet} ft`;
  return `${sign}${feet} ft ${inches} in`;
}
