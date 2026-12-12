import {
  ARENA_CX,
  ARENA_CY,
  ARENA_H,
  ARENA_W,
  HARDCORE_CENTER_ARENA_SIZE,
  MAZE_CELL_SIZE,
  MAZE_LOOP_FACTOR,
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

/** Grid cell state for maze generation. */
interface MazeCell {
  walkable: boolean;
  visited: boolean;
  // Walls on each side: 0=up, 1=right, 2=down, 3=left
  walls: [boolean, boolean, boolean, boolean];
}

/** Convert grid coordinates to world coordinates (top-left of cell). */
function gridToWorld(gx: number, gy: number, offsetX: number, offsetY: number): { x: number; y: number } {
  return {
    x: offsetX + gx * MAZE_CELL_SIZE,
    y: offsetY + gy * MAZE_CELL_SIZE,
  };
}

/** Randomized DFS maze generation on a grid. */
function generateMazeGrid(
  rng: () => number,
  gridCols: number,
  gridRows: number,
  plazaGx: number,
  plazaGy: number,
  plazaRadius: number,
): MazeCell[][] {
  // Initialize grid: all walls, not walkable, not visited
  const grid: MazeCell[][] = [];
  for (let gy = 0; gy < gridRows; gy++) {
    const row: MazeCell[] = [];
    for (let gx = 0; gx < gridCols; gx++) {
      // Check if this cell is in the center plaza
      const dx = gx - plazaGx;
      const dy = gy - plazaGy;
      const inPlaza = Math.abs(dx) <= plazaRadius && Math.abs(dy) <= plazaRadius;

      row.push({
        walkable: inPlaza,
        visited: inPlaza, // plaza cells are pre-visited so DFS doesn't enter them
        walls: [true, true, true, true], // up, right, down, left
      });
    }
    grid.push(row);
  }

  // Four entrance points from plaza to maze (N, S, E, W)
  const entrances: Array<{ gx: number; gy: number; dir: number }> = [
    { gx: plazaGx, gy: plazaGy - plazaRadius - 1, dir: 2 }, // North (going down into maze)
    { gx: plazaGx, gy: plazaGy + plazaRadius + 1, dir: 0 }, // South (going up into maze)
    { gx: plazaGx + plazaRadius + 1, gy: plazaGy, dir: 3 }, // East (going left into maze)
    { gx: plazaGx - plazaRadius - 1, gy: plazaGy, dir: 1 }, // West (going right into maze)
  ];

  // Directions: 0=up, 1=right, 2=down, 3=left
  const DIRS = [
    { dx: 0, dy: -1, opposite: 2 }, // up
    { dx: 1, dy: 0, opposite: 3 },  // right
    { dx: 0, dy: 1, opposite: 0 },  // down
    { dx: -1, dy: 0, opposite: 1 }, // left
  ];

  // Run DFS from each entrance
  for (const entrance of entrances) {
    const stack: Array<{ gx: number; gy: number }> = [{ gx: entrance.gx, gy: entrance.gy }];

    // Mark entrance as walkable and remove wall toward plaza
    if (
      entrance.gx >= 0 && entrance.gx < gridCols &&
      entrance.gy >= 0 && entrance.gy < gridRows
    ) {
      const cell = grid[entrance.gy][entrance.gx];
      cell.walkable = true;
      cell.visited = true;
      // Remove wall between entrance and plaza
      cell.walls[entrance.dir] = false;
      // Also remove opposite wall on plaza side
      const plazaGx2 = entrance.gx + DIRS[entrance.dir].dx;
      const plazaGy2 = entrance.gy + DIRS[entrance.dir].dy;
      if (plazaGx2 >= 0 && plazaGx2 < gridCols && plazaGy2 >= 0 && plazaGy2 < gridRows) {
        grid[plazaGy2][plazaGx2].walls[DIRS[entrance.dir].opposite] = false;
      }
    }

    while (stack.length > 0) {
      const current = stack[stack.length - 1];
      const cgx = current.gx;
      const cgy = current.gy;

      // Find unvisited neighbors
      const neighbors: Array<{ gx: number; gy: number; dir: number }> = [];
      for (let dir = 0; dir < 4; dir++) {
        const ngx = cgx + DIRS[dir].dx;
        const ngy = cgy + DIRS[dir].dy;

        if (ngx < 0 || ngx >= gridCols || ngy < 0 || ngy >= gridRows) continue;
        if (grid[ngy][ngx].visited) continue;
        // Don't carve into plaza
        if (grid[ngy][ngx].walkable) continue;

        neighbors.push({ gx: ngx, gy: ngy, dir });
      }

      if (neighbors.length === 0) {
        stack.pop();
        continue;
      }

      // Pick random neighbor
      const idx = Math.floor(rng() * neighbors.length);
      const next = neighbors[idx];

      // Carve passage: remove walls between current and next
      grid[cgy][cgx].walls[next.dir] = false;
      grid[next.gy][next.gx].walls[DIRS[next.dir].opposite] = false;

      // Mark next as walkable and visited
      grid[next.gy][next.gx].walkable = true;
      grid[next.gy][next.gx].visited = true;

      stack.push({ gx: next.gx, gy: next.gy });
    }
  }

  // Loop factor: randomly remove some walls to create loops/shortcuts
  for (let gy = 0; gy < gridRows; gy++) {
    for (let gx = 0; gx < gridCols; gx++) {
      if (!grid[gy][gx].walkable) continue; // Only consider walls between walkable areas

      for (let dir = 0; dir < 4; dir++) {
        const ngx = gx + DIRS[dir].dx;
        const ngy = gy + DIRS[dir].dy;

        if (ngx < 0 || ngx >= gridCols || ngy < 0 || ngy >= gridRows) continue;
        if (!grid[ngy][ngx].walkable) continue; // Both sides must be walkable
        if (gx > ngx || (gx === ngx && gy > ngy)) continue; // Process each wall once

        if (rng() < MAZE_LOOP_FACTOR) {
          grid[gy][gx].walls[dir] = false;
          grid[ngy][ngx].walls[DIRS[dir].opposite] = false;
        }
      }
    }
  }

  return grid;
}

/** Convert maze grid to WallRect array. */
function gridToWalls(
  grid: MazeCell[][],
  gridCols: number,
  gridRows: number,
  offsetX: number,
  offsetY: number,
): WallRect[] {
  const walls: WallRect[] = [];
  const T = WALL_THICKNESS;
  const halfT = T / 2;

  for (let gy = 0; gy < gridRows; gy++) {
    for (let gx = 0; gx < gridCols; gx++) {
      const cell = grid[gy][gx];
      const world = gridToWorld(gx, gy, offsetX, offsetY);

      // Only add walls for walkable cells (corridors) and their boundaries
      // Non-walkable cells are solid rock - their boundaries are handled by adjacent walkable cells
      if (!cell.walkable) continue;

      // Up wall (top edge of cell) - add if wall exists AND (top row OR neighbor above is not walkable)
      if (cell.walls[0] && (gy === 0 || !grid[gy - 1][gx].walkable)) {
        walls.push({
          x: world.x - halfT,
          y: world.y - halfT,
          w: MAZE_CELL_SIZE + T,
          h: T,
        });
      }
      // Right wall (right edge of cell) - add if wall exists AND (right col OR neighbor right is not walkable)
      if (cell.walls[1] && (gx === gridCols - 1 || !grid[gy][gx + 1].walkable)) {
        walls.push({
          x: world.x + MAZE_CELL_SIZE - halfT,
          y: world.y - halfT,
          w: T,
          h: MAZE_CELL_SIZE + T,
        });
      }
      // Down wall (bottom edge of cell) - add if wall exists AND (bottom row OR neighbor below is not walkable)
      if (cell.walls[2] && (gy === gridRows - 1 || !grid[gy + 1][gx].walkable)) {
        walls.push({
          x: world.x - halfT,
          y: world.y + MAZE_CELL_SIZE - halfT,
          w: MAZE_CELL_SIZE + T,
          h: T,
        });
      }
      // Left wall (left edge of cell) - add if wall exists AND (left col OR neighbor left is not walkable)
      if (cell.walls[3] && (gx === 0 || !grid[gy][gx - 1].walkable)) {
        walls.push({
          x: world.x - halfT,
          y: world.y - halfT,
          w: T,
          h: MAZE_CELL_SIZE + T,
        });
      }
    }
  }

  return walls;
}

/**
 * Generate the hardcore arena: a grid-based maze with dead ends and branches,
 * wrapped around a 500x500 open centre square.
 *
 * The layout is deterministic for a given seed so the server simulation and
 * every client render exactly the same walls without sending wall geometry.
 */
export function generateHardcoreWalls(seed: number): WallRect[] {
  const rng = mulberry32(seed || 1);

  // Maze area excludes the center plaza
  const plazaHalf = HARDCORE_CENTER_ARENA_SIZE / 2;
  const mazeLeft = ARENA_CX - plazaHalf;
  const mazeRight = ARENA_CX + plazaHalf;
  const mazeTop = ARENA_CY - plazaHalf;
  const mazeBottom = ARENA_CY + plazaHalf;

  // Grid covers the area outside the plaza
  const gridCols = Math.floor((ARENA_W - HARDCORE_CENTER_ARENA_SIZE) / MAZE_CELL_SIZE);
  const gridRows = Math.floor((ARENA_H - HARDCORE_CENTER_ARENA_SIZE) / MAZE_CELL_SIZE);

  // Plaza center in grid coordinates
  const plazaGx = Math.floor(gridCols / 2);
  const plazaGy = Math.floor(gridRows / 2);
  const plazaRadius = Math.floor((HARDCORE_CENTER_ARENA_SIZE / 2) / MAZE_CELL_SIZE);

  // Maze offset (top-left of grid in world coords)
  const offsetX = (ARENA_W - gridCols * MAZE_CELL_SIZE) / 2;
  const offsetY = (ARENA_H - gridRows * MAZE_CELL_SIZE) / 2;

  // Generate maze grid
  const grid = generateMazeGrid(rng, gridCols, gridRows, plazaGx, plazaGy, plazaRadius);

  // Convert to walls
  const walls = gridToWalls(grid, gridCols, gridRows, offsetX, offsetY);

  // Add arena boundary walls
  const T = WALL_THICKNESS;
  const halfT = T / 2;
  walls.push(
    // Top
    { x: 0 - halfT, y: 0 - halfT, w: ARENA_W + T, h: T },
    // Bottom
    { x: 0 - halfT, y: ARENA_H - halfT, w: ARENA_W + T, h: T },
    // Left
    { x: 0 - halfT, y: 0 - halfT, w: T, h: ARENA_H + T },
    // Right
    { x: ARENA_W - halfT, y: 0 - halfT, w: T, h: ARENA_H + T },
  );

  return walls;
}

/** Get the walkable grid for spawn validation. */
export function getMazeWalkableGrid(seed: number): boolean[][] {
  const rng = mulberry32(seed || 1);

  const plazaHalf = HARDCORE_CENTER_ARENA_SIZE / 2;
  const gridCols = Math.floor((ARENA_W - HARDCORE_CENTER_ARENA_SIZE) / MAZE_CELL_SIZE);
  const gridRows = Math.floor((ARENA_H - HARDCORE_CENTER_ARENA_SIZE) / MAZE_CELL_SIZE);
  const plazaGx = Math.floor(gridCols / 2);
  const plazaGy = Math.floor(gridRows / 2);
  const plazaRadius = Math.floor((HARDCORE_CENTER_ARENA_SIZE / 2) / MAZE_CELL_SIZE);

  const grid = generateMazeGrid(rng, gridCols, gridRows, plazaGx, plazaGy, plazaRadius);

  // Return just the walkable boolean grid
  return grid.map(row => row.map(cell => cell.walkable));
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