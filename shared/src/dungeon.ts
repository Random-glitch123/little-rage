import { MAP_H, MAP_W, TILE, WORLD_CX, WORLD_CY } from './config';
import type { DungeonRoomWire, DungeonWire } from './types';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DungeonRoom extends Rect {
  biome: number;
}

export interface Dungeon {
  seed: number;
  w: number;
  h: number;
  /**
   * Flat row-major tile grid.
   * 0 = dense forest / rock, 1 = glade grass, 2 = forest trail,
   * 3 = deep moss, 4 = workshop yard.
   */
  tiles: Uint8Array;
  rooms: DungeonRoom[];
  workshop: { x: number; y: number; roomIndex: number };
  spawns: { x: number; y: number; roomIndex: number }[];
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic 2D hash in the 0..1 range. */
function noise2(x: number, y: number, seed: number): number {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 69069);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function tileIndex(tx: number, ty: number): number {
  return ty * MAP_W + tx;
}

export function tileAt(d: Dungeon, tx: number, ty: number): number {
  if (tx < 0 || ty < 0 || tx >= d.w || ty >= d.h) return 0;
  return d.tiles[ty * d.w + tx];
}

export function isFloorTile(d: Dungeon, tx: number, ty: number): boolean {
  return tileAt(d, tx, ty) !== 0;
}

export function floorAtWorld(d: Dungeon, x: number, y: number): boolean {
  return isFloorTile(d, Math.floor(x / TILE), Math.floor(y / TILE));
}

export function worldToTile(x: number, y: number): { tx: number; ty: number } {
  return { tx: Math.floor(x / TILE), ty: Math.floor(y / TILE) };
}

export function tileCenter(tx: number, ty: number): { x: number; y: number } {
  return { x: tx * TILE + TILE / 2, y: ty * TILE + TILE / 2 };
}

/** Carve an irregular elliptical clearing into the forest. */
function carveClearing(
  tiles: Uint8Array,
  pathMask: Uint8Array,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  seed: number,
  markPath: boolean,
): void {
  const x0 = Math.max(3, Math.floor(cx - rx - 1));
  const x1 = Math.min(MAP_W - 4, Math.ceil(cx + rx + 1));
  const y0 = Math.max(3, Math.floor(cy - ry - 1));
  const y1 = Math.min(MAP_H - 4, Math.ceil(cy + ry + 1));
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const nx = (tx + 0.5 - cx) / rx;
      const ny = (ty + 0.5 - cy) / ry;
      const wobble = (noise2(tx, ty, seed) - 0.5) * 0.22;
      if (Math.hypot(nx, ny) > 1 + wobble) continue;
      const idx = ty * MAP_W + tx;
      tiles[idx] = 1;
      if (markPath) pathMask[idx] = 1;
    }
  }
}

/** Wide, gently curved forest trail between two clearing centres. */
function carveTrail(
  tiles: Uint8Array,
  pathMask: Uint8Array,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  rng: () => number,
  seed: number,
): void {
  const dist = Math.hypot(bx - ax, by - ay);
  const steps = Math.max(12, Math.ceil(dist * 1.7));
  const bend = Math.min(11, dist * 0.3);
  const mx = (ax + bx) / 2 + (rng() - 0.5) * bend;
  const my = (ay + by) / 2 + (rng() - 0.5) * bend;
  const radius = 2.4 + rng() * 1.3;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const it = 1 - t;
    const x = it * it * ax + 2 * it * t * mx + t * t * bx;
    const y = it * it * ay + 2 * it * t * my + t * t * by;
    carveClearing(tiles, pathMask, x, y, radius, radius, seed, true);
  }
}

function makeRoomRect(cx: number, cy: number, rx: number, ry: number): DungeonRoom {
  const x = Math.max(3, Math.min(MAP_W - 4, Math.floor(cx - rx)));
  const y = Math.max(3, Math.min(MAP_H - 4, Math.floor(cy - ry)));
  const w = Math.max(1, Math.min(MAP_W - 4 - x, Math.ceil(rx * 2)));
  const h = Math.max(1, Math.min(MAP_H - 4 - y, Math.ceil(ry * 2)));
  return { x, y, w, h, biome: 1 };
}

function bfsReachable(tiles: Uint8Array, start: number): Uint8Array {
  const seen = new Uint8Array(tiles.length);
  const queue = new Int32Array(tiles.length);
  let head = 0;
  let tail = 0;
  if (tiles[start] === 0) return seen;
  seen[start] = 1;
  queue[tail++] = start;
  while (head < tail) {
    const idx = queue[head++];
    const x = idx % MAP_W;
    const y = (idx / MAP_W) | 0;
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        if (!ox && !oy) continue;
        const nx = x + ox;
        const ny = y + oy;
        if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) continue;
        const n = ny * MAP_W + nx;
        if (seen[n] || tiles[n] === 0) continue;
        seen[n] = 1;
        queue[tail++] = n;
      }
    }
  }
  return seen;
}

/** True when every tile in a (2r+1) square around the tile is open floor. */
function openCentre(tiles: Uint8Array, reachable: Uint8Array, tx: number, ty: number, r: number): boolean {
  for (let oy = -r; oy <= r; oy++) {
    for (let ox = -r; ox <= r; ox++) {
      const nx = tx + ox;
      const ny = ty + oy;
      if (nx < 1 || ny < 1 || nx >= MAP_W - 1 || ny >= MAP_H - 1) return false;
      const idx = ny * MAP_W + nx;
      if (tiles[idx] === 0 || !reachable[idx]) return false;
    }
  }
  return true;
}

export function generateDungeon(seed: number): Dungeon {
  const rng = mulberry32(seed || 1);
  const tiles = new Uint8Array(MAP_W * MAP_H);
  const pathMask = new Uint8Array(MAP_W * MAP_H);
  const rooms: DungeonRoom[] = [];
  const glades: { cx: number; cy: number; rx: number; ry: number }[] = [];

  // The workshop sits in a wide, fully open yard in the middle of the forest.
  const wsCx = MAP_W / 2;
  const wsCy = MAP_H / 2;
  const wsR = 15;
  carveClearing(tiles, pathMask, wsCx, wsCy, wsR, wsR, seed, false);
  rooms.push(makeRoomRect(wsCx, wsCy, wsR, wsR));
  glades.push({ cx: wsCx, cy: wsCy, rx: wsR, ry: wsR });

  // Broad forest glades on a jittered grid. Radii are deliberately large so
  // the map plays as connected open forest instead of narrow corridors.
  const cell = 18;
  const base = 9;
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 5; col++) {
      const cx = base + col * cell + cell / 2 + (rng() - 0.5) * 5;
      const cy = base + row * cell + cell / 2 + (rng() - 0.5) * 5;
      if (Math.hypot(cx - wsCx, cy - wsCy) < 23) continue;
      if (rng() < 0.12) continue;
      const rx = 8.0 + rng() * 3.6;
      const ry = 8.0 + rng() * 3.6;
      carveClearing(tiles, pathMask, cx, cy, rx, ry, seed + rooms.length * 17, false);
      rooms.push(makeRoomRect(cx, cy, rx, ry));
      glades.push({ cx, cy, rx, ry });
    }
  }

  // Connect every glade to the closest already-connected glade using broad
  // trails, so the whole forest stays traversable.
  const connected = new Set<number>([0]);
  while (connected.size < glades.length) {
    let bestA = 0;
    let bestB = 1;
    let bestDist = Infinity;
    for (const a of connected) {
      for (let b = 1; b < glades.length; b++) {
        if (connected.has(b)) continue;
        const d = Math.hypot(glades[a].cx - glades[b].cx, glades[a].cy - glades[b].cy);
        if (d < bestDist) {
          bestDist = d;
          bestA = a;
          bestB = b;
        }
      }
    }
    if (!connected.has(bestB)) {
      carveTrail(
        tiles,
        pathMask,
        glades[bestA].cx,
        glades[bestA].cy,
        glades[bestB].cx,
        glades[bestB].cy,
        rng,
        seed + bestB * 31 + 7,
      );
      connected.add(bestB);
    }
  }

  // Loop trails make the forest less linear and give flanking routes.
  for (let i = 0; i < 6; i++) {
    const a = 1 + Math.floor(rng() * Math.max(1, glades.length - 1));
    const b = 1 + Math.floor(rng() * Math.max(1, glades.length - 1));
    if (a === b) continue;
    const d = Math.hypot(glades[a].cx - glades[b].cx, glades[a].cy - glades[b].cy);
    if (d < 18 || d > 38) continue;
    carveTrail(
      tiles,
      pathMask,
      glades[a].cx,
      glades[a].cy,
      glades[b].cx,
      glades[b].cy,
      rng,
      seed + 201 + i * 13,
    );
  }

  // Small thickets and boulders inside glades. Kept away from clearing centres
  // and trails so the open spaces stay open while still offering cover.
  for (let i = 1; i < glades.length; i++) {
    const g = glades[i];
    const clusters = 2 + Math.floor(rng() * 3);
    for (let k = 0; k < clusters; k++) {
      const ang = rng() * Math.PI * 2;
      const rr = 0.42 + rng() * 0.46;
      const ox = g.cx + Math.cos(ang) * g.rx * rr;
      const oy = g.cy + Math.sin(ang) * g.ry * rr;
      const size = 1 + (rng() < 0.4 ? 1 : 0) + (rng() < 0.16 ? 1 : 0);
      for (let by = 0; by < size; by++) {
        for (let bx = 0; bx < size; bx++) {
          const tx = Math.floor(ox) + bx;
          const ty = Math.floor(oy) + by;
          if (tx < 4 || ty < 4 || tx >= MAP_W - 4 || ty >= MAP_H - 4) continue;
          const idx = ty * MAP_W + tx;
          if (tiles[idx] === 0 || pathMask[idx]) continue;
          if (Math.hypot(tx + 0.5 - g.cx, ty + 0.5 - g.cy) < 3) continue;
          tiles[idx] = 0;
        }
      }
    }
  }

  // Paint the forest floor: packed yard around the workshop, dirt trails,
  // grass glades and deeper moss toward the edges.
  for (let ty = 0; ty < MAP_H; ty++) {
    for (let tx = 0; tx < MAP_W; tx++) {
      const idx = ty * MAP_W + tx;
      if (tiles[idx] === 0) continue;
      const dWs = Math.hypot(tx + 0.5 - wsCx, ty + 0.5 - wsCy);
      if (dWs <= wsR + 0.5) {
        tiles[idx] = 4;
      } else if (pathMask[idx]) {
        tiles[idx] = 2;
      } else {
        const n = noise2(tx, ty, seed + 77);
        if (dWs > 28) tiles[idx] = n < 0.16 ? 1 : 3;
        else tiles[idx] = n < 0.12 ? 3 : 1;
      }
    }
  }

  // Drop unreachable pockets so every walkable tile is connected.
  const start = tileIndex(Math.floor(wsCx), Math.floor(wsCy));
  const reachable = bfsReachable(tiles, start);
  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i] !== 0 && !reachable[i]) tiles[i] = 0;
  }

  // Spawn zones are the glades furthest from the workshop, with a guaranteed
  // open 5x5 tile centre so any zombie tier can stand there.
  const candidates = glades
    .map((g, i) => ({
      g,
      i,
      distance: Math.hypot(g.cx - wsCx, g.cy - wsCy),
    }))
    .filter((v) => v.i !== 0)
    .sort((a, b) => b.distance - a.distance);

  const spawnRooms: { x: number; y: number; roomIndex: number }[] = [];
  for (const cand of candidates) {
    const g = cand.g;
    const tx0 = Math.max(4, Math.floor(g.cx - g.rx));
    const tx1 = Math.min(MAP_W - 5, Math.ceil(g.cx + g.rx));
    const ty0 = Math.max(4, Math.floor(g.cy - g.ry));
    const ty1 = Math.min(MAP_H - 5, Math.ceil(g.cy + g.ry));
    let best: { tx: number; ty: number; score: number } | null = null;
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        if (!openCentre(tiles, reachable, tx, ty, 2)) continue;
        const score = Math.hypot(tx + 0.5 - g.cx, ty + 0.5 - g.cy);
        if (!best || score < best.score) best = { tx, ty, score };
      }
    }
    if (!best) continue;
    spawnRooms.push({
      x: (best.tx + 0.5) * TILE,
      y: (best.ty + 0.5) * TILE,
      roomIndex: cand.i,
    });
    if (spawnRooms.length >= 7) break;
  }

  return {
    seed: seed || 1,
    w: MAP_W,
    h: MAP_H,
    tiles,
    rooms,
    workshop: { x: wsCx * TILE, y: wsCy * TILE, roomIndex: 0 },
    spawns: spawnRooms,
  };
}

export function serializeDungeon(d: Dungeon): DungeonWire {
  const rooms: DungeonRoomWire[] = d.rooms.map((r) => ({ x: r.x, y: r.y, w: r.w, h: r.h, biome: r.biome }));
  return {
    seed: d.seed,
    w: d.w,
    h: d.h,
    tiles: Array.from(d.tiles),
    rooms,
    workshop: d.workshop,
    spawns: d.spawns,
  };
}

export function dungeonFromWire(w: DungeonWire): Dungeon {
  return {
    seed: w.seed,
    w: w.w,
    h: w.h,
    tiles: Uint8Array.from(w.tiles),
    rooms: w.rooms,
    workshop: w.workshop,
    spawns: w.spawns,
  };
}

/** Resolve a circle away from solid tiles. Mutates entity. */
export function collideCircle(d: Dungeon, entity: { x: number; y: number }, radius: number): boolean {
  let hit = false;
  const minX = Math.floor((entity.x - radius) / TILE);
  const maxX = Math.floor((entity.x + radius) / TILE);
  const minY = Math.floor((entity.y - radius) / TILE);
  const maxY = Math.floor((entity.y + radius) / TILE);
  for (let ty = minY; ty <= maxY; ty++) {
    for (let tx = minX; tx <= maxX; tx++) {
      if (isFloorTile(d, tx, ty)) continue;
      const left = tx * TILE;
      const top = ty * TILE;
      const right = left + TILE;
      const bottom = top + TILE;
      const cx = Math.max(left, Math.min(entity.x, right));
      const cy = Math.max(top, Math.min(entity.y, bottom));
      let dx = entity.x - cx;
      let dy = entity.y - cy;
      const d2v = dx * dx + dy * dy;
      if (d2v >= radius * radius) continue;
      hit = true;
      if (d2v > 0.0001) {
        const dist = Math.sqrt(d2v);
        entity.x = cx + (dx / dist) * radius;
        entity.y = cy + (dy / dist) * radius;
      } else {
        const toLeft = entity.x - left;
        const toRight = right - entity.x;
        const toTop = entity.y - top;
        const toBottom = bottom - entity.y;
        const min = Math.min(toLeft, toRight, toTop, toBottom);
        if (min === toLeft) entity.x = left - radius;
        else if (min === toRight) entity.x = right + radius;
        else if (min === toTop) entity.y = top - radius;
        else entity.y = bottom + radius;
      }
    }
  }
  entity.x = Math.max(radius, Math.min(MAP_W * TILE - radius, entity.x));
  entity.y = Math.max(radius, Math.min(MAP_H * TILE - radius, entity.y));
  return hit;
}

export function circleClearOfWalls(d: Dungeon, x: number, y: number, radius: number): boolean {
  const minX = Math.floor((x - radius) / TILE);
  const maxX = Math.floor((x + radius) / TILE);
  const minY = Math.floor((y - radius) / TILE);
  const maxY = Math.floor((y + radius) / TILE);
  for (let ty = minY; ty <= maxY; ty++) {
    for (let tx = minX; tx <= maxX; tx++) {
      if (isFloorTile(d, tx, ty)) continue;
      const left = tx * TILE;
      const top = ty * TILE;
      const cx = Math.max(left, Math.min(x, left + TILE));
      const cy = Math.max(top, Math.min(y, top + TILE));
      if ((x - cx) ** 2 + (y - cy) ** 2 < radius * radius) return false;
    }
  }
  return true;
}

/** DDA ray march against solid dungeon tiles. Returns distance or null. */
export function raycastWalls(
  d: Dungeon,
  px: number,
  py: number,
  dx: number,
  dy: number,
  maxDist: number,
): number | null {
  let mapX = Math.floor(px / TILE);
  let mapY = Math.floor(py / TILE);
  if (!isFloorTile(d, mapX, mapY)) return 0;

  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
  const invDx = dx !== 0 ? 1 / Math.abs(dx) : Infinity;
  const invDy = dy !== 0 ? 1 / Math.abs(dy) : Infinity;
  const tDeltaX = TILE * invDx;
  const tDeltaY = TILE * invDy;

  let tMaxX =
    stepX > 0
      ? ((mapX + 1) * TILE - px) * invDx
      : stepX < 0
        ? (px - mapX * TILE) * invDx
        : Infinity;
  let tMaxY =
    stepY > 0
      ? ((mapY + 1) * TILE - py) * invDy
      : stepY < 0
        ? (py - mapY * TILE) * invDy
        : Infinity;

  for (let i = 0; i < 512; i++) {
    let t: number;
    if (tMaxX < tMaxY) {
      t = tMaxX;
      mapX += stepX;
      tMaxX += tDeltaX;
    } else {
      t = tMaxY;
      mapY += stepY;
      tMaxY += tDeltaY;
    }
    if (t > maxDist) return null;
    if (t < 0) continue;
    if (!isFloorTile(d, mapX, mapY)) return t;
  }
  return null;
}

/** Tile indices newly revealed by a circular fog reveal. */
export function revealTiles(d: Dungeon, wx: number, wy: number, radiusTiles = 6): number[] {
  const out: number[] = [];
  const cx = Math.floor(wx / TILE);
  const cy = Math.floor(wy / TILE);
  const r = radiusTiles;
  for (let ty = cy - r; ty <= cy + r; ty++) {
    for (let tx = cx - r; tx <= cx + r; tx++) {
      if (tx < 0 || ty < 0 || tx >= d.w || ty >= d.h) continue;
      if ((tx - cx) ** 2 + (ty - cy) ** 2 > (r + 0.5) ** 2) continue;
      out.push(ty * d.w + tx);
    }
  }
  return out;
}

export function dungeonCenterWorld(d: Dungeon): { x: number; y: number } {
  return { x: WORLD_CX, y: WORLD_CY };
}
