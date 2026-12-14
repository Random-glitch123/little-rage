import Phaser from 'phaser';
import { MAP_H, MAP_W, TILE, WORLD_H, WORLD_W } from '../../../shared/src/index';
import type { Dungeon } from '../../../shared/src/dungeon';
import { mulberry32 } from '../../../shared/src/dungeon';

const CELL = 16;

const BIOME_FLOOR: Record<number, [string, string, string]> = {
  1: ['#262b27', '#2c322d', '#20241f'],
  2: ['#2f2b25', '#38332b', '#26221d'],
  3: ['#241d26', '#2b2230', '#1b1520'],
  4: ['#38302f', '#403635', '#2c2524'],
};

function hash(x: number, y: number): number {
  let h = x * 374761393 + y * 668265263;
  h = (h ^ (h >>> 13)) * 1274126177;
  return (h ^ (h >>> 16)) >>> 0;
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

  const rng = mulberry32((dungeon.seed ^ 0x9e3779b9) >>> 0);
  const w = canvas.width;
  const h = canvas.height;

  // Solid rock base.
  ctx.fillStyle = '#070809';
  ctx.fillRect(0, 0, w, h);

  // Rock speckle so walls do not read as flat black.
  for (let i = 0; i < 26000; i++) {
    const x = (rng() * w) | 0;
    const y = (rng() * h) | 0;
    const t = rng();
    ctx.fillStyle = t < 0.55 ? '#0b0d0f' : t < 0.85 ? '#111417' : '#171b1f';
    const s = rng() < 0.8 ? 1 : 2;
    ctx.fillRect(x, y, s, s);
  }

  // Deep cracks through the rock.
  for (let i = 0; i < 90; i++) {
    let x = rng() * w;
    let y = rng() * h;
    ctx.fillStyle = rng() < 0.3 ? '#1d1417' : '#0d1012';
    const steps = 6 + ((rng() * 18) | 0);
    for (let s = 0; s < steps; s++) {
      ctx.fillRect(x | 0, y | 0, 1, 1 + ((rng() * 2) | 0));
      x += (rng() - 0.5) * 7;
      y += (rng() - 0.3) * 6;
    }
  }

  const tile = (tx: number, ty: number): number => {
    if (tx < 0 || ty < 0 || tx >= dungeon.w || ty >= dungeon.h) return 0;
    return dungeon.tiles[ty * dungeon.w + tx];
  };
  const solid = (tx: number, ty: number): boolean => tile(tx, ty) === 0;

  // Floors.
  for (let ty = 0; ty < dungeon.h; ty++) {
    for (let tx = 0; tx < dungeon.w; tx++) {
      const kind = tile(tx, ty);
      if (kind === 0) continue;
      const pal = BIOME_FLOOR[kind] ?? BIOME_FLOOR[1];
      const x = tx * CELL;
      const y = ty * CELL;
      const hsh = hash(tx, ty);
      const base = pal[hsh % pal.length];
      ctx.fillStyle = base;
      ctx.fillRect(x, y, CELL, CELL);

      // Tile checker / plate seams.
      if (kind === 2) {
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.fillRect(x, y, CELL, 1);
        ctx.fillRect(x, y, 1, CELL);
        ctx.fillRect(x + CELL - 1, y, 1, CELL);
        ctx.fillStyle = 'rgba(255,255,255,0.035)';
        ctx.fillRect(x + 1, y + 1, CELL - 2, 1);
      } else if (kind === 3) {
        ctx.fillStyle = 'rgba(90, 24, 46, 0.12)';
        if ((hsh & 7) === 0) ctx.fillRect(x + 2, y + 4, CELL - 4, 2);
      } else if (kind === 4) {
        ctx.fillStyle = 'rgba(0,0,0,0.26)';
        ctx.fillRect(x, y, CELL, 1);
        ctx.fillRect(x, y, 1, CELL);
        ctx.fillStyle = 'rgba(255, 90, 70, 0.05)';
        if ((hsh & 3) === 0) ctx.fillRect(x + 2, y + 2, CELL - 4, 1);
        ctx.fillStyle = 'rgba(255,255,255,0.03)';
        ctx.fillRect(x + 2, y + 2, CELL - 4, CELL - 4);
      }

      // Speckle / grain.
      const grain = 5 + (hsh % 5);
      for (let i = 0; i < grain; i++) {
        const gx = x + ((hash(tx * 31 + i, ty * 17 - i) % CELL) | 0);
        const gy = y + ((hash(tx * 7 - i, ty * 41 + i) % CELL) | 0);
        const dark = (hash(i + tx, i + ty) & 1) === 0;
        ctx.fillStyle = dark ? 'rgba(0,0,0,0.28)' : 'rgba(255,255,255,0.035)';
        ctx.fillRect(gx, gy, 1, 1);
      }

      // Wall lips give the dungeon depth.
      if (solid(tx, ty - 1)) {
        ctx.fillStyle = kind === 3 ? '#3a2838' : '#3d3a31';
        ctx.fillRect(x, y, CELL, 2);
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fillRect(x, y + 2, CELL, 2);
      } else {
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.fillRect(x, y, CELL, 1);
      }
      if (solid(tx, ty + 1)) {
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(x, y + CELL - 2, CELL, 2);
      }
      if (solid(tx - 1, ty)) {
        ctx.fillStyle = 'rgba(0,0,0,0.32)';
        ctx.fillRect(x, y, 2, CELL);
      }
      if (solid(tx + 1, ty)) {
        ctx.fillStyle = 'rgba(0,0,0,0.32)';
        ctx.fillRect(x + CELL - 2, y, 2, CELL);
      }

      // Props.
      if (rng() < 0.07) {
        const prop = rng();
        const ox = x + 2 + ((rng() * 10) | 0);
        const oy = y + 2 + ((rng() * 10) | 0);
        if (prop < 0.28) {
          // bones
          ctx.fillStyle = '#8d8570';
          ctx.fillRect(ox, oy, 4, 1);
          ctx.fillRect(ox + 1, oy + 1, 1, 2);
          ctx.fillStyle = '#5b5546';
          ctx.fillRect(ox + 4, oy, 1, 1);
        } else if (prop < 0.55) {
          // rubble
          ctx.fillStyle = '#3b3f40';
          ctx.fillRect(ox, oy, 2, 2);
          ctx.fillRect(ox + 2, oy + 1, 2, 1);
          ctx.fillStyle = '#1b1d1e';
          ctx.fillRect(ox + 1, oy + 2, 2, 1);
        } else if (prop < 0.78) {
          // old blood
          ctx.fillStyle = 'rgba(96, 14, 26, 0.55)';
          ctx.fillRect(ox, oy, 3, 2);
          ctx.fillRect(ox - 1, oy + 1, 2, 1);
          ctx.fillStyle = 'rgba(140, 24, 38, 0.4)';
          ctx.fillRect(ox + 1, oy, 1, 1);
        } else if (kind === 3) {
          // red crystal
          ctx.fillStyle = '#5c1a26';
          ctx.fillRect(ox, oy, 2, 3);
          ctx.fillStyle = '#b33a3a';
          ctx.fillRect(ox, oy, 1, 2);
          ctx.fillStyle = '#ff8a6a';
          ctx.fillRect(ox, oy, 1, 1);
        } else if (kind === 1) {
          // pale mushrooms
          ctx.fillStyle = '#4a5a48';
          ctx.fillRect(ox, oy + 1, 1, 2);
          ctx.fillStyle = '#8fb39a';
          ctx.fillRect(ox - 1, oy, 3, 1);
        } else {
          ctx.fillStyle = '#211d18';
          ctx.fillRect(ox, oy, 2, 1);
          ctx.fillRect(ox + 1, oy + 1, 1, 1);
        }
      }

      // Cracks.
      if (rng() < 0.02) {
        ctx.fillStyle = 'rgba(0,0,0,0.4)';
        let cx = x + 3;
        let cy = y + 3;
        for (let s = 0; s < 6; s++) {
          ctx.fillRect(cx | 0, cy | 0, 1, 1);
          cx += rng() < 0.5 ? 2 : 1;
          cy += rng() < 0.5 ? 1 : 0;
        }
      }
    }
  }

  // Workshop chamber gets a hazard ring painted under the structure.
  const ws = dungeon.workshop;
  const scale = CELL / TILE;
  const wcx = ws.x * scale;
  const wcy = ws.y * scale;
  ctx.save();
  ctx.translate(wcx, wcy);
  ctx.strokeStyle = 'rgba(150, 40, 32, 0.5)';
  ctx.lineWidth = 6;
  ctx.setLineDash([18, 18]);
  ctx.beginPath();
  ctx.arc(0, 0, 240 * scale, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(40, 20, 18, 0.9)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 252 * scale, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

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
