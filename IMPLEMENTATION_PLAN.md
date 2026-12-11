# Little Rage - Comprehensive Implementation Plan

## Goal & Scope
Implement all remaining todo items with emphasis on **8x8 pixel art for everything (MUST HAVE)**, plus gameplay improvements, visual enhancements, and new features. The plan prioritizes the pixel art rendering system as the foundation for all visual upgrades.

---

## Phase 1: 8x8 Pixel Art Rendering System (MUST HAVE - Highest Priority)

### Goal
Replace all procedural graphics with a proper 8x8 pixel art rendering system that supports:
- 8x8 base tiles for all entities (players, zombies, weapons, pickups, tiles)
- Sprite sheets / atlases for animations
- Pixel-perfect rendering with integer scaling
- Light shaders for flashlight, muzzle flash, explosions
- Particle systems with pixel art particles

### Affected Files
- `client/src/textures.ts` - Complete rewrite for pixel art generation/loading
- `client/src/scenes/BootScene.ts` - Load pixel art assets
- `client/src/scenes/ArenaScene.ts` - Use pixel art sprites, add light shaders
- `client/src/scenes/ArenaScene.ts` - Add particle systems
- `client/src/app.ts` - Enable WebGL by default with Canvas fallback
- `client/src/scenes/ArenaScene.ts` - Flashlight shader system
- `shared/src/config.ts` - Add pixel art config constants

### New Files
- `client/src/rendering/PixelArtRenderer.ts` - Core pixel art rendering utilities
- `client/src/rendering/LightShader.ts` - Flashlight/muzzle flash light shaders
- `client/src/rendering/ParticleSystem.ts` - Pixel art particle system
- `client/src/assets/pixelart/` - Directory for pixel art assets (or generated at runtime)

### Step-by-Step Execution Order

#### 1.1 Create Pixel Art Asset System
1. Create `client/src/assets/pixelart/` directory structure
2. Create `client/src/rendering/PixelArtAssets.ts` - Generate 8x8 pixel art at runtime or load from files
3. Define 8x8 sprites for:
   - Player (idle, walk 4-frames, shoot, reload, hurt, death)
   - Each zombie tier (normal, fast, baby, mutated, radioactive) - idle, walk 4-frames, attack, death
   - Weapons (muzzle flash, projectiles)
   - Pickups (powerups, meds, ammo)
   - Floor tiles (8x8 variants for variety)
   - Shop/environment objects
   - Effects (muzzle flash, blood splatter, explosions, sparks)

#### 1.2 Implement Pixel Art Renderer
1. Create `client/src/rendering/PixelArtRenderer.ts` with:
   - `createSpriteSheet(frames, frameWidth, frameHeight)` - Generate sprite sheets from frames
   - `createAnimatedSprite(key, frames, frameRate)` - Create animated sprites
   - `renderPixelPerfect(context, image, x, y, scale)` - Pixel-perfect drawing with integer scaling
   - `createTileset(tileSize, tiles)` - Create tilemaps from 8x8 tiles

#### 1.3 Light Shader System
1. Create `client/src/rendering/LightShader.ts`:
   - Flashlight cone shader with falloff
   - Muzzle flash additive light
   - Explosion light pulse
   - Dynamic light system for multiple sources
   - Vignette/darkness overlay

#### 1.4 Particle System
1. Create `client/src/rendering/ParticleSystem.ts`:
   - Blood splatter (pixel particles)
   - Muzzle flash particles
   - Explosion debris
   - Spark particles
   - Footstep dust
   - Healing/med particles

#### 1.5 Update BootScene & Asset Loading
1. Modify `BootScene.ts` to load pixel art assets
2. Update `createTextures()` to use pixel art assets instead of procedural graphics
3. Add WebGL as default renderer with Canvas fallback

#### 1.6 Update ArenaScene Rendering
1. Replace procedural graphics with pixel art sprites
2. Add light shader system for flashlight
3. Add muzzle flash lights
4. Integrate particle system for effects
5. Update zombie/player rendering to use animated sprites

### Data & Interface Contracts
```typescript
// PixelArtAssets.ts
interface PixelArtFrame {
  data: Uint8Array; // RGBA data for 8x8 frame
  width: number;    // 8
  height: number;   // 8
}

interface SpriteSheet {
  key: string;
  frames: PixelArtFrame[];
  frameWidth: number;
  frameHeight: number;
  frameRate: number;
}

// LightShader.ts
interface LightSource {
  x: number;
  y: number;
  radius: number;
  color: number;      // 0xRRGGBB
  intensity: number;  // 0-1
  falloff: number;    // 0-1
  type: 'flashlight' | 'muzzle' | 'explosion' | 'ambient';
}

// ParticleSystem.ts
interface ParticleConfig {
  texture: string;        // 8x8 pixel art texture key
  count: number;
  life: number;           // seconds
  speed: { min: number; max: number };
  angle: { min: number; max: number };
  scale: { start: number; end: number };
  alpha: { start: number; end: number };
  color?: number;         // tint color
  gravity?: number;
}
```

### Risks & Edge Cases
- WebGL context loss on some browsers/devices - need Canvas fallback
- Integer scaling for pixel-perfect rendering across different screen resolutions
- Performance with many particles (cap at 500-1000 particles)
- Sprite sheet memory usage for multiple animations
- Cross-browser WebGL shader compatibility

### Verification Plan
- Visual verification: All entities render as crisp 8x8 pixel art
- Animations play smoothly at 60fps
- Flashlight cone visible with smooth falloff
- Muzzle flashes emit light
- Particles spawn and fade correctly
- No visual artifacts at different screen scales
- Works in both WebGL and Canvas modes

---

## Phase 2: Gameplay Balance & Mechanics

### 2.1 Leveling Cost Scales with Level
**File:** `shared/src/config.ts`
- Modify `xpForLevel(level)` to use exponential scaling
- Current: `XP_BASE + (level - 1) * XP_STEP` (linear)
- New: `XP_BASE * Math.pow(XP_GROWTH, level - 1)` with `XP_GROWTH = 1.15`

### 2.2 Fix: Can't Move During Upgrade Selection
**File:** `shared/src/sim/Game.ts` (tick method) & `client/src/ui.ts`
- Currently: `this.paused = true` pauses entire simulation
- Fix: Only pause zombie AI/spawning, allow player movement
- Client: Don't disable movement keys during upgrade selection

### 2.3 Rebalance Death Touch
**File:** `shared/src/sim/Game.ts` (updateZombie method)
- Current: Zombies die instantly when touching player with deathaura
- New: Zombies take damage over time while touching, player takes reduced damage
- Add visual indicator (red circle) for deathaura range

### 2.4 Add Lifesteal Upgrade (Undead)
**File:** `shared/src/upgrades.ts`, `shared/src/sim/Game.ts`
- New upgrade: `lifesteal` - "Become one of them and heal when killing"
- Heal 2-5 HP per kill (scales with level)
- Visual: Green flash on kill

### 2.5 Add Ability to Revive Players (Sacrifice Health)
**File:** `shared/src/sim/Game.ts`, `client/src/ui.ts`
- Hold E on downed teammate to revive
- Cost: 25% of current health
- Channel time: 2 seconds
- Can't revive dead players (only downed)

### 2.6 Remove Healing (Natural Regen Only)
**File:** `shared/src/sim/Game.ts`
- Remove medkits/bandages/stims from shop
- Keep only natural regen (DAMAGE_REGEN_RATE after DAMAGE_REGEN_DELAY)
- Stim becomes temporary speed boost only

### 2.7 Smarter Zombie AI (Boids Flocking)
**File:** `shared/src/sim/Game.ts` (updateZombie method)
- Separation: Avoid other zombies
- Alignment: Match nearby zombie velocity
- Cohesion: Move toward swarm center
- Flanking: Some zombies circle around players
- Obstacle avoidance (walls, other zombies)
- Wave-based behavior: More aggressive at higher waves

### 2.8 More AOE Upgrades
**File:** `shared/src/upgrades.ts`, `shared/src/sim/Game.ts`
- Chain Lightning: Hits chain to 3 nearby zombies
- Fire Trail: Bullets leave burning ground (DoT)
- Gravity Well: Kill creates pull effect
- Toxic Cloud: Kills leave damaging gas cloud

### 2.9 Rebalance Upgrades, Guns & Leveling
**File:** `shared/src/upgrades.ts`, `shared/src/weapons.ts`, `shared/src/config.ts`
- Increase upgrade costs exponentially
- Reduce base gun damage, increase upgrade impact
- Slow leveling curve (XP scaling)
- Weapon-specific upgrades

### 2.10 Weapon-Specific Visual Effects
**File:** `client/src/textures.ts`, `client/src/scenes/ArenaScene.ts`
- Ray Gun: Blue blast particles
- Shotgun: Orange triangle spread
- MG-42: Yellow tracer rounds
- PTRS-41: Large piercing beam
- Death Touch: Red circle aura visible around player

### 2.11 Flashlight Visibility
**File:** `client/src/scenes/ArenaScene.ts`, `client/src/rendering/LightShader.ts`
- Visible flashlight cone with smooth falloff
- Edge fade effect
- Toggle with F key
- Battery system (optional)

### 2.12 Fix: Can't Revive Dead Players
**File:** `shared/src/sim/Game.ts`
- Only allow reviving downed (not dead) players
- Dead players spectate until wave ends or all dead

### 2.13 Less Server Lag (Distributed AI)
**File:** `server/src/Room.ts`, `shared/src/sim/Game.ts`
- Distribute zombie AI across connected clients
- Client-side prediction for zombie positions
- Server authoritative correction

### 2.14 Hardcore Mode
**File:** `shared/src/config.ts`, `shared/src/sim/Game.ts`, `server/src/Room.ts`
- New game mode: "Hardcore"
- Maze generation (walls creating corridors)
- 1.5x more zombies per wave
- Center of map: open square arena
- No shop during waves (only intermission)
- Friendly fire enabled
- Permadeath (no revives)

### 2.15 Upgrade Voting
**File:** `shared/src/sim/Game.ts`, `client/src/ui.ts`, `client/src/net.ts`
- On level up, all players see same 3 upgrade options
- Vote for 5 seconds, majority wins
- Tiebreaker: random

---

## Phase 3: Visual Polish & Effects

### 3.1 Gun-Specific Effects
- Ray Gun: Blue plasma blast with screen shake
- Shotgun: Orange cone particles
- MG-42: Yellow tracers + shell casings
- PTRS-41: Piercing beam effect
- Trench Gun: Wide spread + pellets

### 3.2 Death Touch Visual
- Red pulsing circle around player (deathaura range)
- Zombies glow red when in range
- Kill effect: Zombie dissolves into red particles

### 3.3 Improved Flashlight
- Cone shader with smooth edge
- Battery drain (slow)
- Toggle with F key
- Upgrade increases radius/brightness

---

## Phase 4: Hardcore Mode

### 4.1 Maze Generation
**File:** `shared/src/sim/Game.ts` (new maze generation)
- Procedural maze walls using recursive backtracking
- Corridors 2-3 tiles wide
- Center open square (500x500 units)
- Walls block movement and bullets

### 4.2 Hardcore Mode Config
**File:** `shared/src/config.ts`
```typescript
export const HARDCORE_ZOMBIE_MULT = 1.5;
export const HARDCORE_FRIENDLY_FIRE = true;
export const HARDCORE_NO_REVIVES = true;
export const HARDCORE_SHOP_CLOSED_DURING_WAVE = true;
```

### 4.3 Mode Selection UI
**File:** `client/src/ui.ts`
- Mode selection on game start: "Free Play" vs "Hardcore"
- Different HUD indicators for hardcore

---

## Phase 5: Upgrade Voting

### 5.1 Voting System
**File:** `shared/src/sim/Game.ts`, `client/src/ui.ts`, `client/src/net.ts`
- On level up: All players see same 3 cards
- 5-second vote timer
- Majority wins, tie = random
- Show vote count in real-time

---

## Implementation Priority Order

### Week 1: Pixel Art Foundation (MUST HAVE)
1. Pixel art asset system
2. Pixel art renderer
3. Light shaders
4. Particle system
5. WebGL by default
6. BootScene asset loading

### Week 2: Core Gameplay Fixes
1. Leveling cost scaling
2. Fix movement during upgrade selection
3. Death touch rebalance
4. Remove healing items
5. Fix: Can't move during upgrade selection

### Week 3: New Mechanics
1. Lifesteal upgrade
2. Revive with health sacrifice
5. Smarter zombie AI (Boids)
6. More AOE upgrades
7. Weapon-specific effects
8. Death touch visual

### Week 4: Advanced Features
1. Flashlight visibility
2. Weapon-specific effects
3. Hardcore mode (maze generation)
4. Upgrade voting system

### Week 5: Polish & Optimization
1. Performance optimization
2. Cross-browser testing
2. WebGL/Canvas fallback testing
3. Load testing with 20 players

---

## Affected Files Summary

### Core Simulation (Shared)
- `shared/src/config.ts` - Config constants
- `shared/src/upgrades.ts` - New upgrades, cost scaling
- `shared/src/weapons.ts` - Weapon effects data
- `shared/src/zombies.ts` - Zombie AI behavior
- `shared/src/sim/Game.ts` - Core simulation logic
- `shared/src/config.ts` - New constants

### Client Rendering
- `client/src/textures.ts` - **Complete rewrite** for pixel art
- `client/src/scenes/BootScene.ts` - Asset loading
- `client/src/scenes/ArenaScene.ts` - Rendering, particles, lights
- `client/src/app.ts` - WebGL default

### New Rendering System
- `client/src/rendering/PixelArtAssets.ts` - NEW
- `client/src/rendering/PixelArtRenderer.ts` - NEW
- `client/src/rendering/LightShader.ts` - NEW
- `client/src/rendering/ParticleSystem.ts` - NEW

### Client UI & Networking
- `client/src/ui.ts` - Shop UI, upgrade voting, flashlight
- `client/src/net.ts` - New message types
- `client/src/app.ts` - WebGL default

### Server
- `server/src/Room.ts` - Distributed AI, hardcore mode
- `server/src/index.ts` - New message handlers

### Config
- `shared/src/config.ts` - New constants

---

## Verification Checklist

- [ ] All entities render as crisp 8x8 pixel art
- [ ] Animations play at 60fps
- [ ] Flashlight visible with smooth falloff
- [ ] Muzzle flashes emit light
- [ ] Particles spawn/fade correctly
- [ ] WebGL works, Canvas fallback works
- [ ] Leveling costs scale exponentially
- [ ] Movement works during upgrade selection
- [ ] Death touch rebalanced (DoT + visual)
- [ ] No healing items in shop
- [ ] Zombies use Boids flocking
- [ ] New AOE upgrades work
- [ ] Weapon-specific effects visible
- [ ] Death touch red circle visible
- [ ] Flashlight toggle works
- [ ] Hardcore mode playable
- [ ] Upgrade voting works
- [ ] Build passes typecheck & build
- [ ] Simtest passes
- [ ] 20-player load test passes

---

**Review the plan above. Let me know if you want any adjustments or confirm to start implementation.**