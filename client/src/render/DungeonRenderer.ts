import Phaser from 'phaser';
import { MAP_H, MAP_W, TILE, WORLD_H, WORLD_W } from '../../../shared/src/index';
import type { Dungeon } from '../../../shared/src/dungeon';

const CELL = 16;

interface FloorPalette {
  base: string;
  alt: string;
  dark: string;
  light: string;
}

const FLOOR: Record<number, FloorPalette> = {
  1: { base: '#28361f', alt: '#2f3f25', dark: '#1c2716', light: '#40532f' }, // glade grass
  2: { base: '#3a3024', alt: '#43382a', dark: '#2a2218', light: '#574631' }, // trail dirt
  3: { base: '#1b2a20', alt: '#203226', dark: '#131f17', light: '#2d4532' }, // deep moss
  4: { base: '#3b3024', alt: '#45392b', dark: '#2b231a', light: '#564534' }, // workshop yard
};

function hash(x: number, y: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

function fill(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function pixel(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
  fill(ctx, x, y, 1, 1, color);
}

/** Chunky pixel ellipse made from scanline rectangles. */
function blob(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: string,
): void {
  const x0 = Math.floor(cx - rx);
  const x1 = Math.ceil(cx + rx);
  const y0 = Math.floor(cy - ry);
  const y1 = Math.ceil(cy + ry);
  ctx.fillStyle = color;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const nx = (x + 0.5 - cx) / Math.max(0.5, rx);
      const ny = (y + 0.5 - cy) / Math.max(0.5, ry);
      if (nx * nx + ny * ny <= 1.02) ctx.fillRect(x, y, 1, 1);
    }
  }
}

const TREE_DARK = ['#0c1710', '#101d14', '#132118'];
const TREE_MID = ['#1b2f20', '#203526', '#243c29'];
const TREE_LIGHT = ['#2d4a31', '#365738', '#3f6440'];
const AUTUMN = ['#3d211b', '#51271f', '#6b3025'];

function drawTree(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  h: number,
  deep: boolean,
): void {
  const dark = TREE_DARK[h % TREE_DARK.length];
  const mid = TREE_MID[h % TREE_MID.length];
  const light = TREE_LIGHT[h % TREE_LIGHT.length];

  blob(ctx, cx + 2, cy + 3, r * 1.02, r * 0.8, 'rgba(0,0,0,0.34)');
  if (!deep) {
    fill(ctx, cx - 1, cy + 2, 3, 7, '#241a12');
    fill(ctx, cx, cy + 2, 1, 5, '#3a2a1c');
  }

  blob(ctx, cx, cy, r, r * 0.94, dark);
  blob(ctx, cx - 1, cy - 1, r * 0.8, r * 0.76, mid);
  blob(ctx, cx - 2, cy - 2, r * 0.54, r * 0.5, light);
  // Sun-caught leaves and shadow pockets.
  for (let i = 0; i < 5; i++) {
    const a = (h % 97) / 97 + i * 1.7;
    const rr = r * (0.18 + ((h >> (i + 2)) & 7) / 20);
    pixel(ctx, cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.85, i % 2 === 0 ? light : dark);
  }
  // Occasional dead/red canopy to tie the forest to the red palette.
  if (h % 7 === 0) {
    const ac = AUTUMN[h % AUTUMN.length];
    blob(ctx, cx + r * 0.34, cy - r * 0.3, r * 0.42, r * 0.36, ac);
    pixel(ctx, cx + r * 0.5, cy - r * 0.42, '#8a4030');
  }
}

function drawRock(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, h: number): void {
  blob(ctx, cx + 1, cy + 2, r * 1.05, r * 0.72, 'rgba(0,0,0,0.38)');
  blob(ctx, cx, cy, r, r * 0.86, '#202723');
  blob(ctx, cx - 0.5, cy - 1, r * 0.78, r * 0.66, '#343d36');
  blob(ctx, cx - 1.5, cy - 2, r * 0.46, r * 0.38, '#4b564b');
  pixel(ctx, cx - 2, cy - 3, '#677263');
  if (h % 3 === 0) blob(ctx, cx + r * 0.3, cy + r * 0.2, r * 0.34, r * 0.26, '#2c4027');
  if (h % 5 === 0) {
    pixel(ctx, cx + r * 0.55, cy - r * 0.25, '#7d8a76');
    pixel(ctx, cx - r * 0.5, cy + r * 0.15, '#151a16');
  }
}

export function buildDungeonTexture(scene: Phaser.Scene, dungeon: Dungeon): string {
  const key = `dungeon_${dungeon.seed}_${dungeon.w}x${dungeon.h}`;
  if (scene.textures.exists(key)) return key;

  const canvas = document.createElement('canvas');
  canvas.width = dungeon.w * CELL;
  canvas.height = dungeon.h * CELL;
  const ctx = canvas.getContext('2d');
  if (!ctx) return key;
  ctx.imageSmoothingEnabled = false;

  const w = canvas.width;
  const h = canvas.height;

  // Dense forest base: near-black green with leaf litter.
  ctx.fillStyle = '#07110b';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 22000; i++) {
    const x = (hash(i, 7) % w) | 0;
    const y = (hash(i, 19) % h) | 0;
    const t = hash(i, 31) % 100;
    ctx.fillStyle = t < 55 ? '#0a150e' : t < 84 ? '#0d1a11' : t < 95 ? '#121f14' : '#1d1a12';
    ctx.fillRect(x, y, t < 88 ? 1 : 2, 1);
  }
  // Broad canopy clumps so uncarved forest reads as dense treetops.
  for (let i = 0; i < 2600; i++) {
    const x = (hash(i, 113) % w) | 0;
    const y = (hash(i, 241) % h) | 0;
    const r = 2 + (hash(i, 313) % 3);
    ctx.fillStyle = i % 3 === 0 ? '#0b160e' : i % 5 === 0 ? '#102014' : '#0d1a11';
    ctx.fillRect(x, y, r * 2, r);
    ctx.fillRect(x + r, y - 1, r, r);
  }

  const tile = (tx: number, ty: number): number => {
    if (tx < 0 || ty < 0 || tx >= dungeon.w || ty >= dungeon.h) return 0;
    return dungeon.tiles[ty * dungeon.w + tx];
  };
  const solid = (tx: number, ty: number): boolean => tile(tx, ty) === 0;

  // ------------------------------------------------------------- floor pass
  for (let ty = 0; ty < dungeon.h; ty++) {
    for (let tx = 0; tx < dungeon.w; tx++) {
      const kind = tile(tx, ty);
      if (kind === 0) continue;
      const pal = FLOOR[kind] ?? FLOOR[1];
      const x = tx * CELL;
      const y = ty * CELL;
      const hsh = hash(tx, ty);
      fill(ctx, x, y, CELL, CELL, hsh % 3 === 0 ? pal.alt : pal.base);

      // Soft edge shadow where the forest wall meets the clearing.
      if (solid(tx, ty - 1)) {
        fill(ctx, x, y, CELL, 3, 'rgba(0,0,0,0.42)');
        fill(ctx, x, y + 3, CELL, 3, 'rgba(0,0,0,0.18)');
      }
      if (solid(tx, ty + 1)) fill(ctx, x, y + CELL - 2, CELL, 2, 'rgba(0,0,0,0.26)');
      if (solid(tx - 1, ty)) fill(ctx, x, y, 2, CELL, 'rgba(0,0,0,0.28)');
      if (solid(tx + 1, ty)) fill(ctx, x + CELL - 2, y, 2, CELL, 'rgba(0,0,0,0.28)');

      // Ground grain.
      for (let i = 0; i < 4; i++) {
        const gx = x + (hash(tx * 13 + i, ty * 7 - i) % CELL);
        const gy = y + (hash(tx * 5 - i, ty * 17 + i) % CELL);
        const dark = (hash(i + tx, i + ty) & 1) === 0;
        pixel(ctx, gx, gy, dark ? pal.dark : pal.light);
      }

      const prop = hsh % 1000;
      if (kind === 2 || kind === 4) {
        // Packed dirt: pebbles, ruts and roots.
        if (prop < 90) {
          const ox = x + 3 + (hsh % 9);
          const oy = y + 3 + ((hsh >> 4) % 9);
          fill(ctx, ox, oy, 2, 1, '#2a231a');
          pixel(ctx, ox, oy - 1, '#5b4a34');
        } else if (prop < 120) {
          fill(ctx, x + 2, y + 8, 9, 1, 'rgba(30,24,16,0.45)');
          pixel(ctx, x + 7, y + 9, '#6a563b');
        } else if (prop < 136) {
          // twig
          fill(ctx, x + 4, y + 5, 5, 1, '#241b12');
          pixel(ctx, x + 8, y + 4, '#3d2d1d');
        }
      } else {
        // Grass and moss: tufts, flowers, mushrooms.
        if (prop < 190) {
          const ox = x + 3 + ((hsh >> 2) % 9);
          const oy = y + 3 + ((hsh >> 6) % 9);
          pixel(ctx, ox, oy, pal.light);
          pixel(ctx, ox + 1, oy - 1, pal.light);
          pixel(ctx, ox - 1, oy - 1, pal.dark);
        } else if (prop < 212) {
          const ox = x + 4 + ((hsh >> 3) % 7);
          const oy = y + 4 + ((hsh >> 7) % 7);
          pixel(ctx, ox, oy, '#9c3f36');
          pixel(ctx, ox + 1, oy + 1, '#5d2a24');
        } else if (prop < 224) {
          // pale mushroom
          const ox = x + 4 + ((hsh >> 2) % 7);
          const oy = y + 5 + ((hsh >> 5) % 6);
          fill(ctx, ox, oy + 1, 1, 2, '#6f7c5b');
          fill(ctx, ox - 1, oy, 3, 1, '#b7c49a');
          pixel(ctx, ox, oy - 1, '#d7e0bc');
        } else if (prop < 234) {
          // fallen leaves
          const ox = x + 3 + ((hsh >> 1) % 9);
          const oy = y + 3 + ((hsh >> 4) % 9);
          pixel(ctx, ox, oy, '#5b3a22');
          pixel(ctx, ox + 1, oy, '#7a4a28');
          pixel(ctx, ox, oy + 1, '#3f2a1a');
        } else if (prop < 240) {
          // old blood trail / bones
          fill(ctx, x + 4, y + 6, 5, 2, 'rgba(92, 18, 24, 0.5)');
          fill(ctx, x + 8, y + 8, 3, 1, 'rgba(92, 18, 24, 0.4)');
          pixel(ctx, x + 5, y + 7, '#b8504a');
        }
      }
    }
  }

  // ------------------------------------------------------- forest wall pass
  // Draw every solid tile as trees / boulders, brighter at the edge of a
  // clearing so the treeline reads clearly against the playable ground.
  for (let ty = 0; ty < dungeon.h; ty++) {
    for (let tx = 0; tx < dungeon.w; tx++) {
      if (!solid(tx, ty)) continue;
      const hsh = hash(tx, ty);
      const edge =
        !solid(tx - 1, ty) || !solid(tx + 1, ty) || !solid(tx, ty - 1) || !solid(tx, ty + 1);
      const nearEdge =
        edge ||
        !solid(tx - 1, ty - 1) ||
        !solid(tx + 1, ty - 1) ||
        !solid(tx - 1, ty + 1) ||
        !solid(tx + 1, ty + 1);
      // Deep forest is mostly canopy texture; only sample it so texture
      // generation stays fast on large maps.
      if (!nearEdge && hsh % 3 !== 0) continue;
      const cx = tx * CELL + CELL / 2 + ((hsh % 5) - 2);
      const cy = ty * CELL + CELL / 2 + (((hsh >> 3) % 5) - 2);

      const rockChance = edge ? 21 : nearEdge ? 9 : 4;
      if (hsh % 100 < rockChance) {
        drawRock(ctx, cx, cy, edge ? 5.5 + (hsh % 3) : 4 + (hsh % 2), hsh);
      } else {
        const r = edge ? 8.5 + (hsh % 4) : nearEdge ? 6.5 + (hsh % 3) : 4.5 + (hsh % 3);
        drawTree(ctx, cx, cy, r, hsh, !nearEdge);
      }
    }
  }

  // A few fallen logs and stumps on the open floor for texture.
  for (let ty = 1; ty < dungeon.h - 1; ty++) {
    for (let tx = 1; tx < dungeon.w - 1; tx++) {
      const kind = tile(tx, ty);
      if (kind === 0 || kind === 4) continue;
      const hsh = hash(tx + 91, ty + 37);
      if (hsh % 1000 > 12) continue;
      if (solid(tx - 1, ty) || solid(tx + 1, ty) || solid(tx, ty - 1) || solid(tx, ty + 1)) continue;
      const x = tx * CELL;
      const y = ty * CELL;
      if (hsh % 2 === 0) {
        // fallen log
        fill(ctx, x + 2, y + 7, 12, 4, '#2a1d12');
        fill(ctx, x + 2, y + 7, 12, 1, '#4a3320');
        fill(ctx, x + 2, y + 10, 12, 1, '#19120b');
        pixel(ctx, x + 3, y + 8, '#5e4128');
        pixel(ctx, x + 11, y + 8, '#6b4a2c');
        pixel(ctx, x + 12, y + 8, '#3a2718');
      } else {
        // stump
        blob(ctx, x + 8, y + 9, 5, 3, '#241a10');
        blob(ctx, x + 8, y + 8, 4, 2.4, '#4a3420');
        fill(ctx, x + 5, y + 7, 6, 1, '#6b4a2c');
        pixel(ctx, x + 8, y + 8, '#2b1e12');
      }
    }
  }

  scene.textures.addCanvas(key, canvas);
  return key;
}

export function dungeonDisplaySize(): { width: number; height: number } {
  return {
    width: WORLD_W,
    height: WORLD_H,
  };
}

export function worldToCell(x: number, y: number): { x: number; y: number } {
  return { x: Math.floor(x / TILE), y: Math.floor(y / TILE) };
}

export function gridSize(): { w: number; h: number } {
  return { w: MAP_W, h: MAP_H };
}
