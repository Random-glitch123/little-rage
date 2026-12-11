import {
  ARENA_CX,
  ARENA_CY,
  ARENA_H,
  ARENA_W,
  HARDCORE_CENTER_ARENA_SIZE,
  HARDCORE_MAZE_CORRIDOR_WIDTH,
} from './config';

/** A solid axis-aligned wall in world space (top-left origin). */
export interface WallRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Wall thickness in world units (3 pixel-art tiles at 4x scale). */
export const WALL_THICKNESS = 24;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Split a wall run around a single doorway. Returns 0, 1 or 2 wall rects.
 */
function splitRun(
  x1: number,
  x2: number,
  gapCenter: number,
  gapWidth: number,
): Array<[number, number]> {
  const gapStart = clamp(gapCenter - gapWidth / 2, x1, x2);
  const gapEnd = clamp(gapCenter + gapWidth / 2, x1, x2);
  const out: Array<[number, number]> = [];
  if (gapStart - x1 > 42) out.push([x1, gapStart]);
  if (x2 - gapEnd > 42) out.push([gapEnd, x2]);
  return out;
}

/**
 * Generate the hardcore arena: concentric, offset rectangular maze rings with
 * random doorways, wrapped around a 500x500 open centre square.
 *
 * The layout is deterministic for a given seed so the server simulation and
 * every client render exactly the same walls without sending wall geometry.
 */
export function generateHardcoreWalls(seed: number): WallRect[] {
  const rng = mulberry32(seed || 1);
  const walls: WallRect[] = [];
  const T = WALL_THICKNESS;
  const plazaHalf = HARDCORE_CENTER_ARENA_SIZE / 2;
  const ringStep = HARDCORE_MAZE_CORRIDOR_WIDTH + T;
  const rings = 8;
  const maxHalf = Math.min(ARENA_W, ARENA_H) / 2 - 198;

  for (let r = 0; r < rings; r++) {
    const half = plazaHalf + ringStep * (r + 1);
    if (half > maxHalf) break;
    const top = ARENA_CY - half;
    const bottom = ARENA_CY + half;
    const left = ARENA_CX - half;
    const right = ARENA_CX + half;

    // Stagger the doorway positions ring to ring so paths snake.
    const bias = (r % 2 === 0 ? 1 : -1) * half * 0.22;
    const gapW = 104 + rng() * 32;

    const gapTop = ARENA_CX + bias + (rng() - 0.5) * half * 0.9;
    for (const [a, b] of splitRun(left - T / 2, right + T / 2, gapTop, gapW)) {
      walls.push({ x: a, y: top - T / 2, w: b - a, h: T });
    }

    const gapBottom = ARENA_CX - bias + (rng() - 0.5) * half * 0.9;
    for (const [a, b] of splitRun(left - T / 2, right + T / 2, gapBottom, gapW)) {
      walls.push({ x: a, y: bottom - T / 2, w: b - a, h: T });
    }

    const gapLeft = ARENA_CY - bias + (rng() - 0.5) * half * 0.9;
    for (const [a, b] of splitRun(top - T / 2, bottom + T / 2, gapLeft, gapW)) {
      walls.push({ x: left - T / 2, y: a, w: T, h: b - a });
    }

    const gapRight = ARENA_CY + bias + (rng() - 0.5) * half * 0.9;
    for (const [a, b] of splitRun(top - T / 2, bottom + T / 2, gapRight, gapW)) {
      walls.push({ x: right - T / 2, y: a, w: T, h: b - a });
    }
  }

  // Four short barricades in the centre plaza. They give the open square some
  // cover without trapping players. The shop itself sits at the centre.
  const cover = 110;
  const off = 168;
  const segments: WallRect[] = [
    { x: ARENA_CX - off - cover / 2, y: ARENA_CY - off - T / 2, w: cover, h: T },
    { x: ARENA_CX + off - cover / 2, y: ARENA_CY + off - T / 2, w: cover, h: T },
    { x: ARENA_CX - off - T / 2, y: ARENA_CY + off - cover / 2, w: T, h: cover },
    { x: ARENA_CX + off - T / 2, y: ARENA_CY - off - cover / 2, w: T, h: cover },
  ];
  walls.push(...segments);

  return walls;
}

/** True when a circle of radius `pad` centred on (x, y) overlaps any wall. */
export function pointInWalls(
  x: number,
  y: number,
  pad: number,
  walls: WallRect[],
): boolean {
  if (!walls.length) return false;
  const r2 = pad * pad;
  for (const w of walls) {
    const cx = clamp(x, w.x, w.x + w.w);
    const cy = clamp(y, w.y, w.y + w.h);
    const dx = x - cx;
    const dy = y - cy;
    if (dx * dx + dy * dy < r2) return true;
  }
  return false;
}

/**
 * Push a circle out of any wall it overlaps. Mutates `entity`.
 * Returns true when a correction was applied.
 */
export function collideCircleWithWalls(
  entity: { x: number; y: number },
  radius: number,
  walls: WallRect[],
): boolean {
  if (!walls.length) return false;
  let hit = false;
  const r2 = radius * radius;
  for (const w of walls) {
    const right = w.x + w.w;
    const bottom = w.y + w.h;
    const cx = clamp(entity.x, w.x, right);
    const cy = clamp(entity.y, w.y, bottom);
    let dx = entity.x - cx;
    let dy = entity.y - cy;
    const d2v = dx * dx + dy * dy;

    if (d2v >= r2) continue;
    hit = true;

    if (d2v > 0.0001) {
      const d = Math.sqrt(d2v);
      entity.x = cx + (dx / d) * radius;
      entity.y = cy + (dy / d) * radius;
    } else {
      // Centre is inside the wall: push out through the nearest face.
      const toLeft = entity.x - w.x;
      const toRight = right - entity.x;
      const toTop = entity.y - w.y;
      const toBottom = bottom - entity.y;
      const min = Math.min(toLeft, toRight, toTop, toBottom);
      if (min === toLeft) entity.x = w.x - radius;
      else if (min === toRight) entity.x = right + radius;
      else if (min === toTop) entity.y = w.y - radius;
      else entity.y = bottom + radius;
    }
  }
  return hit;
}

/**
 * Nearest wall intersection along a ray. Returns the distance or null.
 * Standard slab test, but only in the positive ray direction.
 */
export function rayWallHit(
  px: number,
  py: number,
  dx: number,
  dy: number,
  range: number,
  walls: WallRect[],
): number | null {
  if (!walls.length) return null;
  let best: number | null = null;

  for (const w of walls) {
    let tmin = 0;
    let tmax = range;

    if (Math.abs(dx) < 1e-8) {
      if (px < w.x || px > w.x + w.w) continue;
    } else {
      const inv = 1 / dx;
      let t1 = (w.x - px) * inv;
      let t2 = (w.x + w.w - px) * inv;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) continue;
    }

    if (Math.abs(dy) < 1e-8) {
      if (py < w.y || py > w.y + w.h) continue;
    } else {
      const inv = 1 / dy;
      let t1 = (w.y - py) * inv;
      let t2 = (w.y + w.h - py) * inv;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) continue;
    }

    if (tmin >= 0 && tmin <= range && (best === null || tmin < best)) best = tmin;
  }

  return best;
}
