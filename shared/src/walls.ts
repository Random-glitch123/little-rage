import { WALL_LENGTH, WALL_THICKNESS } from './config';

export interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** A barricade is placed across the survivor's aim line. */
export function wallAngleForPlayer(playerAngle: number): number {
  return playerAngle + Math.PI / 2;
}

export function wallSegment(
  cx: number,
  cy: number,
  angle: number,
  length: number = WALL_LENGTH,
): Segment {
  const dx = Math.cos(angle) * (length / 2);
  const dy = Math.sin(angle) * (length / 2);
  return { x1: cx - dx, y1: cy - dy, x2: cx + dx, y2: cy + dy };
}

export function closestPointOnSegment(
  px: number,
  py: number,
  seg: Segment,
): { x: number; y: number; distSq: number; t: number } {
  const vx = seg.x2 - seg.x1;
  const vy = seg.y2 - seg.y1;
  const lenSq = vx * vx + vy * vy;
  let t = lenSq > 0 ? ((px - seg.x1) * vx + (py - seg.y1) * vy) / lenSq : 0;
  t = Math.max(0, Math.min(1, t));
  const x = seg.x1 + vx * t;
  const y = seg.y1 + vy * t;
  const dx = px - x;
  const dy = py - y;
  return { x, y, distSq: dx * dx + dy * dy, t };
}

export function pointSegmentDistSq(px: number, py: number, seg: Segment): number {
  return closestPointOnSegment(px, py, seg).distSq;
}

function cross(ax: number, ay: number, bx: number, by: number): number {
  return ax * by - ay * bx;
}

export function segmentsIntersect(a: Segment, b: Segment): boolean {
  const d1x = a.x2 - a.x1;
  const d1y = a.y2 - a.y1;
  const d2x = b.x2 - b.x1;
  const d2y = b.y2 - b.y1;
  const den = cross(d1x, d1y, d2x, d2y);
  if (Math.abs(den) < 1e-9) return false;
  const t = cross(b.x1 - a.x1, b.y1 - a.y1, d2x, d2y) / den;
  const u = cross(b.x1 - a.x1, b.y1 - a.y1, d1x, d1y) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

export function segmentDistance(a: Segment, b: Segment): number {
  if (segmentsIntersect(a, b)) return 0;
  const d = Math.sqrt(
    Math.min(
      pointSegmentDistSq(a.x1, a.y1, b),
      pointSegmentDistSq(a.x2, a.y2, b),
      pointSegmentDistSq(b.x1, b.y1, a),
      pointSegmentDistSq(b.x2, b.y2, a),
    ),
  );
  return d;
}

/**
 * Push a circle out of a barricade. Barricades use a capsule footprint around
 * their centreline (length 90, thickness 16), which is cheap and stable for
 * both 30 Hz movement and placement checks.
 */
export function collideWallCircle(
  ent: { x: number; y: number },
  radius: number,
  wall: { x: number; y: number; angle: number },
  length: number = WALL_LENGTH,
  thickness: number = WALL_THICKNESS,
): boolean {
  const seg = wallSegment(wall.x, wall.y, wall.angle, length);
  const cp = closestPointOnSegment(ent.x, ent.y, seg);
  const minDist = radius + thickness / 2;
  if (cp.distSq >= minDist * minDist) return false;
  const dx = ent.x - cp.x;
  const dy = ent.y - cp.y;
  const dist = Math.sqrt(cp.distSq);
  if (dist > 0.0001) {
    ent.x = cp.x + (dx / dist) * minDist;
    ent.y = cp.y + (dy / dist) * minDist;
  } else {
    // Centre lies on the wall centreline: push along the wall normal.
    const nx = -Math.sin(wall.angle);
    const ny = Math.cos(wall.angle);
    ent.x = cp.x + nx * minDist;
    ent.y = cp.y + ny * minDist;
  }
  return true;
}

/** Distance along a ray to the nearest barricade centreline, or null. */
export function raySegmentDistance(
  px: number,
  py: number,
  dx: number,
  dy: number,
  maxDist: number,
  seg: Segment,
): number | null {
  const sx = seg.x2 - seg.x1;
  const sy = seg.y2 - seg.y1;
  const den = cross(dx, dy, sx, sy);
  if (Math.abs(den) < 1e-9) return null;
  const qx = seg.x1 - px;
  const qy = seg.y1 - py;
  const t = cross(qx, qy, sx, sy) / den;
  const u = cross(qx, qy, dx, dy) / den;
  if (t < 0 || t > maxDist || u < 0 || u > 1) return null;
  return t;
}
