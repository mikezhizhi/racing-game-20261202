// The Sunset Ridge circuit: a closed Catmull-Rom loop through the control points, sampled
// into a dense racing line, with gates that mark lap progress and a start/finish straight.
// Everything about "where is the road" lives here: distance to the line, progress along it,
// the racing line ahead, and how sharply the road bends.

import { TRACK } from './config.js';

/** Catmull-Rom interpolation of four points at t in [0, 1]. */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/** Sample the closed loop into points about sampleStep apart along each segment. */
function sampleLoop(control, step) {
  const points = [];
  const n = control.length;
  for (let i = 0; i < n; i += 1) {
    const p0 = control[(i - 1 + n) % n];
    const p1 = control[i];
    const p2 = control[(i + 1) % n];
    const p3 = control[(i + 2) % n];
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const count = Math.max(4, Math.round(segLen / step));
    for (let k = 0; k < count; k += 1) points.push(catmullRom(p0, p1, p2, p3, k / count));
  }
  return points;
}

/** Build the track: dense points, cumulative lengths, gates, start pose and curvature. */
export function buildTrack() {
  let points = sampleLoop(TRACK.control, TRACK.sampleStep);
  // Rotate the loop so the start/finish line sits mid-way along the bottom straight:
  // the grid then lies on the straight behind it, and the cars launch dead ahead.
  let startIndex = 0;
  let bestDist = Infinity;
  for (let i = 0; i < points.length; i += 1) {
    const dx = points[i][0] - 1120;
    const dy = points[i][1] - 1440;
    const dist = dx * dx + dy * dy;
    if (dist < bestDist) {
      bestDist = dist;
      startIndex = i;
    }
  }
  points = points.slice(startIndex).concat(points.slice(0, startIndex));
  const count = points.length;
  const cumulative = new Array(count + 1);
  cumulative[0] = 0;
  for (let i = 1; i <= count; i += 1) {
    const a = points[i - 1];
    const b = points[i % count];
    cumulative[i] = cumulative[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const length = cumulative[count];
  const angles = points.map((_, i) => {
    const a = points[(i - 1 + count) % count];
    const b = points[(i + 1) % count];
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  });
  // Curvature: heading change per metre, smoothed; curbs and AI braking read it.
  const curvature = points.map((_, i) => {
    const ahead = angles[(i + 8) % count];
    const behind = angles[(i - 8 + count) % count];
    let diff = ahead - behind;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    return Math.abs(diff) / (cumulative[Math.min(i + 8, count)] - cumulative[Math.max(i - 8, 0)] + 1);
  });
  const gates = [];
  const gateCount = 8;
  const trackSoFar = { points, cumulative, length, angles, count };
  for (let g = 0; g < gateCount; g += 1) {
    const progress = (g / gateCount) * length;
    const pose = pointAtProgress(trackSoFar, progress);
    gates.push({ progress, x: pose.x, y: pose.y, angle: pose.angle });
  }
  const start = pointAtProgress(trackSoFar, 0);
  return { points, cumulative, length, angles, curvature, gates, start, count };
}

/** Index of the dense point nearest a progress distance along the loop. */
function indexAtProgress(track, progress) {
  const wrapped = ((progress % track.length) + track.length) % track.length;
  let lo = 0;
  let hi = track.count;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (track.cumulative[mid] < wrapped) lo = mid + 1;
    else hi = mid;
  }
  return lo % track.count;
}

/** The racing-line pose (position + heading) at a progress distance along the loop. */
export function pointAtProgress(track, progress) {
  const index = indexAtProgress(track, progress);
  const point = track.points[index];
  return { x: point[0], y: point[1], angle: track.angles[index], index };
}

/**
 * The closest point on the racing line to (x, y). Searches a window around a hint index
 * (the car's last known place) so a lap costs a few dozen distance checks, not a full scan.
 */
export function nearestOnTrack(track, x, y, hintIndex) {
  const count = track.count;
  const window = 48;
  let bestIndex = hintIndex % count;
  let bestDist = Infinity;
  const start = hintIndex - window;
  for (let k = 0; k < window * 2; k += 1) {
    const i = ((start + k) % count + count) % count;
    const dx = track.points[i][0] - x;
    const dy = track.points[i][1] - y;
    const dist = dx * dx + dy * dy;
    if (dist < bestDist) {
      bestDist = dist;
      bestIndex = i;
    }
  }
  // If the hint was stale (a teleport or the first frame), fall back to a full scan.
  if (bestDist > 220 * 220) {
    for (let i = 0; i < count; i += 1) {
      const dx = track.points[i][0] - x;
      const dy = track.points[i][1] - y;
      const dist = dx * dx + dy * dy;
      if (dist < bestDist) {
        bestDist = dist;
        bestIndex = i;
      }
    }
  }
  return { index: bestIndex, dist: Math.sqrt(bestDist), progress: track.cumulative[bestIndex] };
}

/** True when (x, y) is on the asphalt (inside the road half-width). */
export function isOnTrack(track, x, y, hintIndex) {
  return nearestOnTrack(track, x, y, hintIndex).dist <= TRACK.roadHalfWidth;
}

/** Heading change per metre ahead of a progress point: how hard the corner bites. */
export function bendAhead(track, progress, lookAhead) {
  const a = pointAtProgress(track, progress + lookAhead * 0.4).angle;
  const b = pointAtProgress(track, progress + lookAhead).angle;
  let diff = b - a;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  return diff;
}
