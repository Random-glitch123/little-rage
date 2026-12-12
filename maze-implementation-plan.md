# Implementation Plan: Grid-Based Maze for Hardcore Mode

## Goal & Scope
Replace the current concentric ring maze with a **grid-based maze using randomized DFS** that produces:
- Long corridors with dead ends
- Multiple branching paths
- Natural maze topology (not rings)
- Deterministic generation per seed
- 500×500 open center plaza preserved

**Out of scope:** Changing collision/raycast/flow field systems (they work with `WallRect[]`), modifying client rendering (works with `WallRect[]`), or modifying the snapshot format.

---

## Affected Files

| File | Change Type | Description |
|------|-------------|-------------|
| `shared/src/maze.ts` | **Major rewrite** | New `generateHardcoreWalls()` using grid DFS; keep all helper exports (`WallRect`, `pointInWalls`, `collideCircleWithWalls`, `rayWallHit`) |
| `shared/src/config.ts` | Minor | Add new constants: `MAZE_CELL_SIZE`, `MAZE_GRID_COLS`, `MAZE_GRID_ROWS`, `MAZE_LOOP_FACTOR` |
| `shared/src/sim/Game.ts` | Minor | Tune `flowTimer` from 0.4s → 0.2s for denser maze; verify spawn logic works with new maze density |
| `client/src/scenes/ArenaScene.ts` | None | Works unchanged (reads `mazeWalls` from snapshot) |
| `client/src/ui.ts` | None | Works unchanged (reads `mazeWalls` for minimap) |
| `server/scripts/simtest.ts` | Minor | Add verification that maze is connected and zombies can path |

---

## Step-by-Step Execution Order

### Phase 1: Maze Generation (Core)

1. **Add maze config constants** to `shared/src/config.ts`
   - `MAZE_CELL_SIZE = 64` (matches `FLOW_CELL`)
   - `MAZE_GRID_COLS = Math.floor((ARENA_W - HARDCORE_CENTER_ARENA_SIZE) / MAZE_CELL_SIZE)` 
   - `MAZE_GRID_ROWS = Math.floor((ARENA_H - HARDCORE_CENTER_ARENA_SIZE) / MAZE_CELL_SIZE)`
   - `MAZE_LOOP_FACTOR = 0.10` (10% of walls broken for loops)

2. **Rewrite `generateHardcoreWalls()`** in `shared/src/maze.ts`
   - Create 2D grid of cells: `walkable[gridY][gridX]` (boolean)
   - Mark center plaza cells as walkable (open)
   - Run **Randomized DFS** from multiple entry points around plaza
   - Convert cell grid → `WallRect[]` (walls between non-walkable cells)
   - Add loop factor: randomly break `MAZE_LOOP_FACTOR` walls
   - Add 4 guaranteed openings to plaza (N/S/E/W)

3. **Export new helper** `getMazeWalkableGrid(seed)` returning the boolean grid for spawn validation

### Phase 2: Integration & Tuning

4. **Update `GameSim` constructor** (`shared/src/sim/Game.ts`)
   - Call new `generateHardcoreWalls()` (same API, no change)
   - Reduce `flowTimer` from `0.4` → `0.2` (denser maze needs more frequent flow rebuilds)
   - Verify `pointInWalls` spawn rejection works with new maze density

5. **Update spawn logic** (`updateSpawning` in `GameSim`)
   - Use `getMazeWalkableGrid()` to pick valid corridor centers instead of pure random
   - Increase max attempts from 24 → 48 (denser maze = harder to find valid spawn)

### Phase 3: Verification

6. **Run `simtest`** - verify:
   - Maze generates without errors
   - Zombies path through maze (flow field works)
   - No entities stuck in walls
   - Performance acceptable (tick rate)

7. **Run CDP test** - verify:
   - Maze renders correctly in browser
   - Minimap shows maze
   - Wall collisions work
   - Player can navigate

---

## Data & Interface Contracts

### `shared/src/maze.ts` - Public API (unchanged)
```typescript
export interface WallRect { x: number; y: number; w: number; h: number; }
export const WALL_THICKNESS = 24;
export function generateHardcoreWalls(seed: number): WallRect[];
export function pointInWalls(x, y, pad, walls): boolean;
export function collideCircleWithWalls(entity, radius, walls): boolean;
export function rayWallHit(px, py, dx, dy, range, walls): number | null;

// NEW: for spawn validation
export function getMazeWalkableGrid(seed: number): boolean[][];
```

### `shared/src/config.ts` - New Constants
```typescript
export const MAZE_CELL_SIZE = 64;
export const MAZE_LOOP_FACTOR = 0.10;
// Derived (not exported, used internally):
// MAZE_GRID_COLS = Math.floor((ARENA_W - HARDCORE_CENTER_ARENA_SIZE) / MAZE_CELL_SIZE)
// MAZE_GRID_ROWS = Math.floor((ARENA_H - HARDCORE_CENTER_ARENA_SIZE) / MAZE_CELL_SIZE)
```

### `GameSim` - Internal (no external API change)
- `this.walls: WallRect[]` - populated by `generateHardcoreWalls()`
- `this.flowWalkable: Uint8Array` - built from walls
- `flowTimer: number` - changed from 0.4 → 0.2

---

## Risks & Edge Cases

| Risk | Mitigation |
|------|------------|
| **Maze too dense** → spawn failures | Use walkable grid for spawn picks; increase max attempts; fallback to plaza ring |
| **Disconnected components** → zombies/players trapped | DFS guarantees connectivity; verify 4 plaza openings |
| **Flow field too slow** for dense maze | Reduce `flowTimer` to 0.2s; `FLOW_CELL=64` matches maze cell |
| **Performance regression** (more walls = more raycasts) | Wall count similar (~60-80 rects); `rayWallHit` is O(walls) per shot - acceptable |
| **Determinism broken** | Use existing `mulberry32` seeded RNG; same seed = same maze |
| **Center plaza not open** | Explicitly mark plaza cells walkable; carve 4 guaranteed openings |

---

## Verification Plan

### Unit-Level (simtest)
- [ ] `npm run simtest` passes (normal + hardcore)
- [ ] Hardcore: `sim.walls.length > 20` (maze exists)
- [ ] Hardcore: No player/zombie stuck in walls after 3600 ticks
- [ ] Hardcore: Zombies visible in snapshot (flow field working)

### Integration (CDP Browser Test)
- [ ] `lr-hardcore.png` shows maze walls rendered
- [ ] `lr-minimap-crop.png` shows maze on minimap
- [ ] Wall collision: player cannot walk through walls
- [ ] Raycast: bullets hit walls (id=-1 event)
- [ ] Zombies navigate corridors (not hugging walls)

### Regression
- [ ] Normal mode (non-hardcore) unchanged: `walls.length === 0`
- [ ] Coop voting still works
- [ ] Upgrade system unchanged
- [ ] Leaderboard/net test passes

---

## Maze Algorithm Details (DFS)

```
Grid coordinate system:
- (0,0) = top-left of maze area (outside plaza)
- Center plaza occupies middle cells: 
  plazaX = MAZE_GRID_COLS / 2 ± plazaRadiusCells
  plazaY = MAZE_GRID_ROWS / 2 ± plazaRadiusCells

Algorithm:
1. Initialize all cells as walls (walkable = false)
2. Mark plaza cells as walkable = true
3. Pick 4 entrance cells (N/S/E/W of plaza), mark walkable
4. For each entrance, run DFS:
   - Stack = [entrance]
   - While stack not empty:
     - current = stack.pop()
     - neighbors = unvisited adjacent cells (up/down/left/right)
     - shuffle(neighbors)
     - For each neighbor:
       - Mark neighbor walkable
       - Mark wall between current & neighbor as "open" (no wall)
       - Push neighbor to stack
5. After DFS: iterate all cell boundaries
   - If both cells non-walkable → add WallRect
   - If one walkable, one not → add WallRect (boundary)
6. Loop factor: for each wall, with probability MAZE_LOOP_FACTOR, remove it
7. Convert to world coordinates: cell (gx, gy) → world (gx*CELL + offset, gy*CELL + offset)
```

---

**Review the plan above. Let me know if you want any adjustments or confirm to start implementation.**