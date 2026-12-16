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
  radius: number,
  bend: number,
): void {
  const dist = Math.hypot(bx - ax, by - ay);
  const steps = Math.max(12, Math.ceil(dist * 1.7));
  const curve = Math.min(bend, dist * 0.24);
  const mx = (ax + bx) / 2 + (rng() - 0.5) * 2 * curve;
  const my = (ay + by) / 2 + (rng() - 0.5) * 2 * curve;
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
  interface Glade {
    cx: number;
    cy: number;
    rx: number;
    ry: number;
    tier: 'workshop' | 'inner' | 'mid' | 'outer';
  }
  const glades: Glade[] = [];

  // The workshop sits in a wide, fully open yard in the middle of the forest.
  const wsCx = MAP_W / 2;
  const wsCy = MAP_H / 2;
  const wsR = 15;
  carveClearing(tiles, pathMask, wsCx, wsCy, wsR, wsR, seed, false);
  rooms.push(makeRoomRect(wsCx, wsCy, wsR, wsR));
  glades.push({ cx: wsCx, cy: wsCy, rx: wsR, ry: wsR, tier: 'workshop' });

  /** Distance from the centre where a glade still leaves a forest border. */
  const maxReach = (angle: number, radius: number): number => {
    const cos = Math.abs(Math.cos(angle));
    const sin = Math.abs(Math.sin(angle));
    const limit = MAP_W / 2 - 3.5 - radius;
    const tx = cos > 0.001 ? limit / cos : Infinity;
    const ty = sin > 0.001 ? limit / sin : Infinity;
    return Math.min(tx, ty);
  };

  const tooClose = (x: number, y: number, r: number, slack: number): boolean =>
    glades.some(
      (g, i) =>
        i > 0 && Math.hypot(x - g.cx, y - g.cy) < (r + Math.max(g.rx, g.ry)) * slack,
    );

  const addGlade = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    tier: Glade['tier'],
    slack: number,
  ): number => {
    const pad = Math.max(rx, ry) + 3.2;
    const x = Math.max(pad, Math.min(MAP_W - pad, cx));
    const y = Math.max(pad, Math.min(MAP_H - pad, cy));
    if (Math.hypot(x - wsCx, y - wsCy) < wsR + Math.max(rx, ry) + 2.2) return -1;
    if (tooClose(x, y, Math.max(rx, ry), slack)) return -1;
    carveClearing(tiles, pathMask, x, y, rx, ry, seed + 31 * (glades.length + 1), false);
    glades.push({ cx: x, cy: y, rx, ry, tier });
    rooms.push(makeRoomRect(x, y, rx, ry));
    return glades.length - 1;
  };

  // ---- inner ring: broad glades close to the workshop, one per branch
  const angleOffset = rng() * Math.PI * 2;
  const innerCount = 7;
  const innerIds: number[] = [];
  const innerAngles: number[] = [];
  for (let i = 0; i < innerCount; i++) {
    const angle = angleOffset + (i / innerCount) * Math.PI * 2 + (rng() - 0.5) * 0.28;
    const dist = 28 + rng() * 2.5;
    const rx = 6.6 + rng() * 1.6;
    const ry = 6.6 + rng() * 1.6;
    const id = addGlade(
      wsCx + Math.cos(angle) * dist,
      wsCy + Math.sin(angle) * dist,
      rx,
      ry,
      'inner',
      0.55,
    );
    if (id >= 0) {
      innerIds.push(id);
      innerAngles.push(angle);
    }
  }

  // ---- middle and outer rings: pushed out along the square map's diagonal
  // so every direction gets a stopping point without crowding the sides.
  const ringDefs: {
    tier: 'mid' | 'outer';
    count: number;
    fracLo: number;
    fracHi: number;
    rLo: number;
    rHi: number;
    phase: number;
  }[] = [
    {
      tier: 'mid',
      count: 10,
      fracLo: 0.68,
      fracHi: 0.82,
      rLo: 7.0,
      rHi: 8.8,
      phase: Math.PI / 10,
    },
    {
      tier: 'outer',
      count: 10,
      fracLo: 0.86,
      fracHi: 0.99,
      rLo: 6.6,
      rHi: 8.2,
      phase: 0,
    },
  ];
  for (const ring of ringDefs) {
    for (let i = 0; i < ring.count; i++) {
      const angle =
        angleOffset +
        ring.phase +
        (i / ring.count) * Math.PI * 2 +
        (rng() - 0.5) * 0.22;
      const rx = ring.rLo + rng() * (ring.rHi - ring.rLo);
      const ry = ring.rLo + rng() * (ring.rHi - ring.rLo);
      const radius = Math.max(rx, ry);
      const maxD = maxReach(angle, radius);
      let id = -1;
      for (let attempt = 0; attempt < 4 && id < 0; attempt++) {
        const frac =
          ring.fracLo + (ring.fracHi - ring.fracLo) * ((rng() + attempt * 0.27) % 1);
        const dist = Math.max(wsR + radius + 4, maxD * frac);
        id = addGlade(
          wsCx + Math.cos(angle) * dist,
          wsCy + Math.sin(angle) * dist,
          rx,
          ry,
          ring.tier,
          0.72,
        );
      }
    }
  }

  // ---- sector guarantee: every 45 degree wedge gets at least one glade
  // beyond the inner ring so branches radiate all around the workshop.
  for (let sector = 0; sector < 8; sector++) {
    const centreAngle = angleOffset + ((sector + 0.5) / 8) * Math.PI * 2;
    const has = glades.some((g, i) => {
      if (i === 0) return false;
      const d = Math.hypot(g.cx - wsCx, g.cy - wsCy);
      if (d < 24) return false;
      const a = Math.atan2(g.cy - wsCy, g.cx - wsCx);
      let diff = Math.abs(a - centreAngle);
      while (diff > Math.PI) diff = Math.abs(diff - Math.PI * 2);
      return diff <= Math.PI / 8;
    });
    if (has) continue;
    for (let attempt = 0; attempt < 8; attempt++) {
      const angle = centreAngle + (rng() - 0.5) * 0.35;
      const rx = 6.6 + rng() * 1.4;
      const ry = 6.6 + rng() * 1.4;
      const radius = Math.max(rx, ry);
      const maxD = maxReach(angle, radius);
      const dist = Math.max(24, maxD * (0.62 + rng() * 0.28));
      const id = addGlade(
        wsCx + Math.cos(angle) * dist,
        wsCy + Math.sin(angle) * dist,
        rx,
        ry,
        'mid',
        0.66,
      );
      if (id >= 0) break;
    }
  }

  // ---- trails: build a cyclic, branching network of forest paths
  const edgeSet = new Set<string>();
  const edges: { a: number; b: number; kind: 'hub' | 'ring' | 'link' }[] = [];
  const addEdge = (a: number, b: number, kind: 'hub' | 'ring' | 'link'): void => {
    if (a === b || a < 0 || b < 0) return;
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const key = `${lo}:${hi}`;
    if (edgeSet.has(key)) return;
    edgeSet.add(key);
    edges.push({ a, b, kind });
  };
  const distBetween = (a: number, b: number): number =>
    Math.hypot(glades[a].cx - glades[b].cx, glades[a].cy - glades[b].cy);

  // Every inner-ring glade gets its own branch out of the middle.
  for (const id of innerIds) addEdge(0, id, 'hub');

  // A few extra branches from the middle slip between the inner glades to
  // reach mid-ring glades, giving the hub more than just a single ring.
  const hubExtraCandidates = glades
    .map((g, i) => ({ g, i, d: Math.hypot(g.cx - wsCx, g.cy - wsCy) }))
    .filter((v) => v.i !== 0 && v.g.tier !== 'inner' && v.d > 30)
    .sort((a, b) => a.d - b.d);
  if (hubExtraCandidates.length) {
    const picks: number[] = [];
    const gapAngles = innerAngles.map((a, i) => {
      const next = innerAngles[(i + 1) % innerAngles.length] ?? a + Math.PI * 2;
      return a + (((next - a + Math.PI * 2) % (Math.PI * 2)) / 2);
    });
    for (const gap of gapAngles) {
      let best = -1;
      let bestScore = Infinity;
      for (const cand of hubExtraCandidates) {
        if (picks.includes(cand.i)) continue;
        const ca = Math.atan2(cand.g.cy - wsCy, cand.g.cx - wsCx);
        let diff = Math.abs(ca - gap);
        while (diff > Math.PI) diff = Math.abs(diff - Math.PI * 2);
        const score = diff * 18 + Math.abs(cand.d - 36) * 0.25;
        if (score < bestScore) {
          bestScore = score;
          best = cand.i;
        }
      }
      if (best >= 0) {
        picks.push(best);
        addEdge(0, best, 'hub');
      }
      if (picks.length >= 3) break;
    }
  }

  // Ring roads linking neighbours within the same tier.
  const ringIds = (tier: Glade['tier']): number[] =>
    glades
      .map((g, i) => ({ g, i }))
      .filter((v) => v.g.tier === tier)
      .sort(
        (a, b) =>
          Math.atan2(a.g.cy - wsCy, a.g.cx - wsCx) -
          Math.atan2(b.g.cy - wsCy, b.g.cx - wsCx),
      )
      .map((v) => v.i);
  for (const tier of ['inner', 'mid', 'outer'] as const) {
    const ids = ringIds(tier);
    for (let i = 0; i < ids.length; i++) {
      const a = ids[i];
      const b = ids[(i + 1) % ids.length];
      if (ids.length > 1 && distBetween(a, b) <= (tier === 'inner' ? 34 : 32)) {
        addEdge(a, b, 'ring');
      }
    }
  }

  // Each glade links to its two nearest neighbours, with a distance cap so
  // trails do not cross the whole map. Together with the ring roads this forms
  // loops and flanking routes rather than chokepoints.
  for (let i = 1; i < glades.length; i++) {
    const near = glades
      .map((g, j) => ({ j, d: distBetween(i, j) }))
      .filter((v) => v.j !== i && v.j !== 0 && v.d <= 34)
      .sort((a, b) => a.d - b.d);
    for (const n of near.slice(0, 2)) addEdge(i, n.j, 'link');
  }

  // Guarantee every glade is reachable from the workshop.
  for (let guard = 0; guard < glades.length; guard++) {
    const adj = new Map<number, number[]>();
    for (let i = 0; i < glades.length; i++) adj.set(i, []);
    for (const e of edges) {
      adj.get(e.a)!.push(e.b);
      adj.get(e.b)!.push(e.a);
    }
    const seen = new Set<number>([0]);
    const stack = [0];
    while (stack.length) {
      const cur = stack.pop()!;
      for (const nxt of adj.get(cur) ?? []) {
        if (seen.has(nxt)) continue;
        seen.add(nxt);
        stack.push(nxt);
      }
    }
    if (seen.size >= glades.length) break;
    let bestA = 0;
    let bestB = -1;
    let bestD = Infinity;
    for (const a of seen) {
      if (a === 0) continue;
      for (let b = 0; b < glades.length; b++) {
        if (seen.has(b)) continue;
        const d = distBetween(a, b);
        if (d < bestD) {
          bestD = d;
          bestA = a;
          bestB = b;
        }
      }
    }
    if (bestB < 0) break;
    addEdge(bestA, bestB, 'link');
  }

  // Remove dead ends: any glade with a single trail gets a second link to the
  // nearest other glade so there are no traps or single chokepoints.
  for (let pass = 0; pass < 2; pass++) {
    const adj = new Map<number, number[]>();
    for (let i = 0; i < glades.length; i++) adj.set(i, []);
    for (const e of edges) {
      adj.get(e.a)!.push(e.b);
      adj.get(e.b)!.push(e.a);
    }
    for (let i = 1; i < glades.length; i++) {
      if ((adj.get(i) ?? []).length !== 1) continue;
      const near = glades
        .map((g, j) => ({ j, d: distBetween(i, j) }))
        .filter(
          (v) =>
            v.j !== i &&
            v.j !== 0 &&
            !edgeSet.has(`${Math.min(i, v.j)}:${Math.max(i, v.j)}`) &&
            v.d <= 40,
        )
        .sort((a, b) => a.d - b.d);
      if (near.length) addEdge(i, near[0].j, 'link');
    }
  }

  // Carve all trails: wide spokes from the middle, tighter ring links.
  let edgeSeed = seed + 211;
  for (const e of edges) {
    const a = glades[e.a];
    const b = glades[e.b];
    let radius: number;
    let bend: number;
    if (e.kind === 'hub') {
      radius = 2.9 + rng() * 0.6;
      bend = 3.4;
    } else if (e.kind === 'ring') {
      radius = 2.5 + rng() * 0.6;
      bend = 4.2;
    } else {
      radius = 2.3 + rng() * 0.8;
      bend = 4.0;
    }
    carveTrail(tiles, pathMask, a.cx, a.cy, b.cx, b.cy, rng, edgeSeed, radius, bend);
    edgeSeed += 17;
  }

  // Thickets and boulders inside glades: kept away from centres and existing
  // trails, and kept small so the forest stays open with cover to weave around.
  for (let i = 1; i < glades.length; i++) {
    const g = glades[i];
    const clusters = 1 + Math.floor(rng() * 2);
    for (let k = 0; k < clusters; k++) {
      const ang = rng() * Math.PI * 2;
      const rr = 0.46 + rng() * 0.38;
      const ox = g.cx + Math.cos(ang) * g.rx * rr;
      const oy = g.cy + Math.sin(ang) * g.ry * rr;
      const size = rng() < 0.4 ? 2 : 1;
      const horizontal = rng() < 0.5;
      for (let by = 0; by < size; by++) {
        for (let bx = 0; bx < size; bx++) {
          if (size === 2 && ((horizontal && bx === 1) || (!horizontal && by === 1))) continue;
          const tx = Math.floor(horizontal ? ox + bx : ox);
          const ty = Math.floor(horizontal ? oy : oy + by);
          if (tx < 4 || ty < 4 || tx >= MAP_W - 4 || ty >= MAP_H - 4) continue;
          const idx = ty * MAP_W + tx;
          if (tiles[idx] === 0 || pathMask[idx]) continue;
          if (Math.hypot(tx + 0.5 - g.cx, ty + 0.5 - g.cy) < 3.4) continue;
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

  // Spawn zones: well-separated glades far from the workshop, with a
  // guaranteed open 5x5 tile centre so any zombie tier can stand there.
  const ordered = glades
    .map((g, i) => ({ g, i, distance: Math.hypot(g.cx - wsCx, g.cy - wsCy) }))
    .filter((v) => v.i !== 0)
    .sort((a, b) => b.distance - a.distance);

  const chosenZones: typeof ordered = [];
  for (const cand of ordered) {
    if (chosenZones.length >= 9) break;
    if (cand.distance < 26) continue;
    if (
      chosenZones.some((z) => Math.hypot(z.g.cx - cand.g.cx, z.g.cy - cand.g.cy) < 17)
    ) {
      continue;
    }
    chosenZones.push(cand);
  }

  const spawnRooms: { x: number; y: number; roomIndex: number }[] = [];
  for (const cand of chosenZones) {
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
