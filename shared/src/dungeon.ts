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
  /** Flat row-major tile grid. 0 rock, 1 cave, 2 ruins, 3 depths, 4 workshop. */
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

function ri(rng: () => number, lo: number, hi: number): number {
  if (hi <= lo) return lo;
  return lo + Math.floor(rng() * (hi - lo + 1));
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

function carveRect(tiles: Uint8Array, r: Rect, value: number): void {
  const x0 = Math.max(0, r.x);
  const y0 = Math.max(0, r.y);
  const x1 = Math.min(MAP_W, r.x + r.w);
  const y1 = Math.min(MAP_H, r.y + r.h);
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) tiles[y * MAP_W + x] = value;
  }
}

function carveLine(tiles: Uint8Array, x0: number, y0: number, x1: number, y1: number, width: number): void {
  const w = Math.max(1, width);
  if (y0 === y1) {
    const a = Math.min(x0, x1);
    const b = Math.max(x0, x1);
    carveRect(tiles, { x: a, y: y0, w: b - a + 1, h: w }, 1);
  } else {
    const a = Math.min(y0, y1);
    const b = Math.max(y0, y1);
    carveRect(tiles, { x: x0, y: a, w: w, h: b - a + 1 }, 1);
  }
}

function carveCorridor(
  tiles: Uint8Array,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  rng: () => number,
): void {
  const width = rng() < 0.35 ? 3 : 2;
  const loX = Math.min(ax, bx);
  const hiX = Math.max(ax, bx);
  const loY = Math.min(ay, by);
  const hiY = Math.max(ay, by);
  const midX = ri(rng, Math.min(hiX, loX + 3), Math.max(loX, hiX - 3));
  const midY = ri(rng, Math.min(hiY, loY + 3), Math.max(loY, hiY - 3));

  if (rng() < 0.5) {
    carveLine(tiles, ax, ay, midX, ay, width);
    carveLine(tiles, midX, ay, midX, midY, width);
    carveLine(tiles, midX, midY, bx, midY, width);
    carveLine(tiles, bx, midY, bx, by, width);
  } else {
    carveLine(tiles, ax, ay, ax, midY, width);
    carveLine(tiles, ax, midY, midX, midY, width);
    carveLine(tiles, midX, midY, midX, by, width);
    carveLine(tiles, midX, by, bx, by, width);
  }
}

interface BspNode {
  rect: Rect;
  left: BspNode | null;
  right: BspNode | null;
  rooms: DungeonRoom[];
}

function makeRoom(node: Rect, rng: () => number): DungeonRoom {
  const maxW = Math.max(6, Math.min(20, node.w - 4));
  const maxH = Math.max(6, Math.min(20, node.h - 4));
  const w = ri(rng, Math.min(7, maxW), maxW);
  const h = ri(rng, Math.min(7, maxH), maxH);
  const x = ri(rng, node.x + 2, node.x + Math.max(2, node.w - w - 2));
  const y = ri(rng, node.y + 2, node.y + Math.max(2, node.h - h - 2));
  return { x, y, w, h, biome: 1 };
}

function buildBsp(rect: Rect, depth: number, rng: () => number, tiles: Uint8Array): BspNode {
  const canSplitH = rect.h >= 38;
  const canSplitV = rect.w >= 38;
  if (depth >= 6 || (!canSplitH && !canSplitV)) {
    const room = makeRoom(rect, rng);
    carveRect(tiles, room, 1);
    return { rect, left: null, right: null, rooms: [room] };
  }

  const vertical = canSplitV && (!canSplitH || rect.w > rect.h || (rect.w === rect.h && rng() < 0.5));
  const node: BspNode = { rect, left: null, right: null, rooms: [] };
  if (vertical) {
    const min = Math.floor(rect.w * 0.38);
    const max = Math.floor(rect.w * 0.62);
    const split = rect.x + ri(rng, min, max);
    node.left = buildBsp({ x: rect.x, y: rect.y, w: split - rect.x, h: rect.h }, depth + 1, rng, tiles);
    node.right = buildBsp(
      { x: split, y: rect.y, w: rect.x + rect.w - split, h: rect.h },
      depth + 1,
      rng,
      tiles,
    );
  } else {
    const min = Math.floor(rect.h * 0.38);
    const max = Math.floor(rect.h * 0.62);
    const split = rect.y + ri(rng, min, max);
    node.left = buildBsp({ x: rect.x, y: rect.y, w: rect.w, h: split - rect.y }, depth + 1, rng, tiles);
    node.right = buildBsp(
      { x: rect.x, y: split, w: rect.w, h: rect.y + rect.h - split },
      depth + 1,
      rng,
      tiles,
    );
  }
  node.rooms = [...node.left.rooms, ...node.right.rooms];

  const a = node.left.rooms[ri(rng, 0, node.left.rooms.length - 1)];
  const b = node.right.rooms[ri(rng, 0, node.right.rooms.length - 1)];
  carveCorridor(
    tiles,
    Math.floor(a.x + a.w / 2),
    Math.floor(a.y + a.h / 2),
    Math.floor(b.x + b.w / 2),
    Math.floor(b.y + b.h / 2),
    rng,
  );
  return node;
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

export function generateDungeon(seed: number): Dungeon {
  const rng = mulberry32(seed || 1);
  const tiles = new Uint8Array(MAP_W * MAP_H);
  const rootRect = { x: 4, y: 4, w: MAP_W - 8, h: MAP_H - 8 };
  const root = buildBsp(rootRect, 0, rng, tiles);
  const rooms = root.rooms;

  // Pick the chamber nearest the middle of the map and turn it into the
  // workshop room. Expanding the existing room keeps the BSP corridor tree
  // intact and guarantees a connected workshop.
  let wsIndex = 0;
  let best = Infinity;
  for (let i = 0; i < rooms.length; i++) {
    const r = rooms[i];
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const d = (cx - MAP_W / 2) ** 2 + (cy - MAP_H / 2) ** 2;
    if (d < best) {
      best = d;
      wsIndex = i;
    }
  }
  const wsRoom = rooms[wsIndex];
  const wcx = Math.floor(wsRoom.x + wsRoom.w / 2);
  const wcy = Math.floor(wsRoom.y + wsRoom.h / 2);
  const half = 10;
  const nx = Math.max(4, Math.min(MAP_W - 4 - half * 2, wcx - half));
  const ny = Math.max(4, Math.min(MAP_H - 4 - half * 2, wcy - half));
  wsRoom.x = nx;
  wsRoom.y = ny;
  wsRoom.w = half * 2 + 1;
  wsRoom.h = half * 2 + 1;
  carveRect(tiles, wsRoom, 4);

  // Add a handful of winding dead ends and alcoves.
  for (let i = 0; i < 18; i++) {
    const tx = ri(rng, 6, MAP_W - 7);
    const ty = ri(rng, 6, MAP_H - 7);
    if (tiles[ty * MAP_W + tx] !== 1) continue;
    const dir = ri(rng, 0, 3);
    const len = ri(rng, 3, 8);
    let x = tx;
    let y = ty;
    for (let s = 0; s < len; s++) {
      if (dir === 0) y--;
      else if (dir === 1) x++;
      else if (dir === 2) y++;
      else x--;
      if (x < 3 || y < 3 || x >= MAP_W - 3 || y >= MAP_H - 3) break;
      const idx = y * MAP_W + x;
      if (tiles[idx] === 0) tiles[idx] = 1;
    }
  }

  const wsWorld = {
    x: (wsRoom.x + wsRoom.w / 2) * TILE,
    y: (wsRoom.y + wsRoom.h / 2) * TILE,
  };

  // Paint biome floors by distance from the workshop (deeper = farther).
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const idx = y * MAP_W + x;
      if (tiles[idx] !== 1) continue;
      const wx = x * TILE + TILE / 2;
      const wy = y * TILE + TILE / 2;
      const dist = Math.hypot(wx - wsWorld.x, wy - wsWorld.y) + ((x * 73 + y * 151) % 11) * 22;
      tiles[idx] = dist < 920 ? 1 : dist < 1720 ? 2 : 3;
    }
  }

  // Remove any stray unreachable pockets, then keep only rooms connected to
  // the workshop as spawn zones.
  const start = tileIndex(Math.floor(wsWorld.x / TILE), Math.floor(wsWorld.y / TILE));
  const reachable = bfsReachable(tiles, start);
  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i] !== 0 && !reachable[i]) tiles[i] = 0;
  }

  const candidateSpawns = rooms
    .map((r, i) => {
      const cx = (r.x + r.w / 2) * TILE;
      const cy = (r.y + r.h / 2) * TILE;
      return { r, i, distance: Math.hypot(cx - wsWorld.x, cy - wsWorld.y) };
    })
    .filter((v) => v.i !== wsIndex)
    .sort((a, b) => b.distance - a.distance);

  const spawnRooms: { x: number; y: number; roomIndex: number }[] = [];
  for (const cand of candidateSpawns) {
    const cx = Math.floor(cand.r.x + cand.r.w / 2);
    const cy = Math.floor(cand.r.y + cand.r.h / 2);
    if (!reachable[tileIndex(cx, cy)]) continue;
    spawnRooms.push({
      x: (cand.r.x + cand.r.w / 2) * TILE,
      y: (cand.r.y + cand.r.h / 2) * TILE,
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
    workshop: { x: wsWorld.x, y: wsWorld.y, roomIndex: wsIndex },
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
  const test = { x, y };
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
