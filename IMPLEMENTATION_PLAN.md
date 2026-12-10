# Little Rage - Implementation Plan

## Overview
This document tracks the implementation of major features for the Little Rage top-down zombie shooter.

---

## Feature 1: Upgrades Selectable by Clicking (Not Only Num Keys)
**Priority:** High | **Status:** ✅ Done

### Current State
- Upgrades can only be selected via number keys (1, 2, 3)
- UI already has click handlers on upgrade cards (line 548 in ui.ts)

### Implementation Plan
1. Verify click handlers work properly in UI
2. Ensure keyboard and click both work seamlessly
3. Add visual feedback on hover/click

### Files to Modify
- `client/src/ui.ts` - Verify/update click handlers

**Done:** Click handlers already implemented in ui.ts (line 548). Both keyboard (1,2,3) and mouse click work.

---

## Feature 2: Faster Leveling
**Priority:** High | **Status:** ✅ Done

### Current State
- XP_BASE = 400, XP_STEP = 300 (config.ts)
- Level 1: 400 XP, Level 2: 700 XP, Level 3: 1000 XP, etc.
- Zombies give tier.points XP (60-140 per kill)

### Implementation Plan
1. Reduce XP_BASE from 400 to 200
2. Reduce XP_STEP from 300 to 150
3. Optionally increase XP per kill by 50%

### Files to Modify
- `shared/src/config.ts` - Adjust XP_BASE and XP_STEP
- `shared/src/sim/Game.ts` - Optionally increase XP per kill

**Done:** 
- XP_BASE reduced from 400 to 200
- XP_STEP reduced from 300 to 150
- XP per kill increased by 50% (tier.points * 1.5)

---

## Feature 3: Smarter Zombie AI
**Priority:** High | **Status:** Not Started

### Current State
- Zombies orbit players at fixed distance
- Simple steering toward orbit point
- No pathfinding, no obstacle avoidance
- No group coordination

### Implementation Plan
1. **Boids-style flocking** - Add separation, alignment, cohesion
2. **Better target selection** - Prioritize closest, consider downed players
3. **Obstacle awareness** - Avoid walls and other zombies
4. **Wave-based behavior changes** - More aggressive at higher waves
5. **Flanking behavior** - Some zombies try to circle around

### Files to Modify
- `shared/src/sim/Game.ts` - `updateZombie` method
- `shared/src/zombies.ts` - Add AI behavior parameters per tier

---

## Feature 4: Remove Reserve Ammo and Ammo Boxes
**Priority:** High | **Status:** ✅ Done

### Current State
- Weapons have `mag` and `reserve` ammo
- Ammo crates (kind: 'ammo') on map cost 600 points
- Pack-a-Punch upgrades ammo capacity
- Bandolier upgrade gives +25% reserve ammo

### Implementation Plan
1. Remove `reserve` from WeaponInst and WeaponDef
2. Remove ammo crate interactable
3. Make magazines infinite (or very large)
4. Remove Bandolier upgrade (replace with something else)
5. Remove AMMO_COST, PAP_AMMO_MULT constants
5. Update Pack-a-Punch to only increase damage/fire rate
6. Update maxammo powerup to just fill current mag

### Files to Modify
- `shared/src/weapons.ts` - Remove reserve, adjust PAP
- `shared/src/sim/Game.ts` - Remove reserve logic, ammo crate, maxammo powerup
- `shared/src/upgrades.ts` - Replace Bandolier upgrade
- `shared/src/perks.ts` - Speed Cola still works for reload
- `client/src/ui.ts` - Remove reserve from HUD
- `client/src/textures.ts` - Remove ammo crate texture

**Done:**
- Removed `reserve` from WeaponDef, WeaponInst, WeaponSnap
- Removed ammo crate from map
- Removed Bandolier upgrade, replaced with Penetration (Armor Piercing)
- Removed AMMO_COST, PAP_AMMO_MULT
- Pack-a-Punch now only upgrades damage (no ammo changes)
- MaxAmmo powerup now fills current magazine
- Updated HUD to remove reserve display
- Removed ammo crate texture reference

---

## Feature 5: More Chill Gameplay (AOE Damage Upgrades)
**Priority:** Medium | **Status:** Partially Done

### Current State
- Explosive Rounds upgrade (aoe) - bullets explode on hit
- Death Touch upgrade (deathaura) - zombies die on contact at wave 12+
- Ray Gun has splash damage
- Nuke powerup clears all zombies
- **NEW:** Penetration (Armor Piercing) - bullets penetrate through zombies

### Implementation Plan
1. Add more AOE upgrade options:
   - **Chain Lightning** - Hits chain to nearby zombies
   - **Fire Trail** - Bullets leave burning ground
   - **Gravity Well** - Kill pulls nearby zombies
   - **Toxic Cloud** - Kills leave damaging gas
2. Enhance existing AOE upgrades with visual effects
3. Add upgrade synergies (e.g., Explosive + Chain = bigger chains)

### Files to Modify
- `shared/src/upgrades.ts` - Add new AOE upgrades
- `shared/src/sim/Game.ts` - Implement new AOE effects
- `client/src/textures.ts` - Add visual effects for new AOE
- `client/src/scenes/ArenaScene.ts` - Render new effects

---

## Feature 6: Graphically Advanced (8x8 Pixel Art + Light Shaders)
**Priority:** High | **Status:** Not Started

### Current State
- Procedural graphics via Phaser Graphics API
- Floor: 160x160 tile with noise
- Players: 48x48 procedural sprites
- Zombies: Procedural circles with tier colors
- Flashlight: 512x512 radial gradient overlay
- Vignette: 512x512 radial gradient
- Muzzle flash: 6x6 white square

### Implementation Plan
1. **Create 8x8 pixel art sprites** for all entities:
   - Player (idle, move, shoot frames)
   - Each zombie tier (idle, move, hit, death)
   - Weapons (muzzle flash, projectile)
   - Powerups, machines, pickups
2. **Implement light shader system**:
   - Flashlight as dynamic light source
   - Muzzle flash lights
   - Explosion lights
   - Powerup glow effects
4. **Add particle systems**:
   - Blood splatter
   - Bullet impacts
   - Explosion debris
   - Footstep dust
5. **Upgrade floor texture** to 8x8 tile-based
6. **Add normal maps** for dynamic lighting

### Files to Modify
- `client/src/textures.ts` - Replace procedural with pixel art loader
- `client/src/scenes/BootScene.ts` - Load pixel art assets
- `client/src/scenes/ArenaScene.ts` - Add particle systems, light rendering
- Create new pixel art asset files (or generate procedurally at 8x8)

---

## Feature 7: Client Connect to https://little-rage.onrender.com/
**Priority:** Critical | **Status:** ✅ Done

### Current State
- `defaultServerUrl()` in net.ts auto-detects ws://localhost:8080 or wss://same-host
- Server runs on Render but client may not connect properly

### Implementation Plan
1. Verify server is deployed and accessible at wss://little-rage.onrender.com
2. Update `defaultServerUrl()` to use the Render URL as fallback
3. Add connection retry logic
4. Show connection status in UI

### Files to Modify
- `client/src/net.ts` - Update defaultServerUrl()
- `client/src/ui.ts` - Add connection status indicator

**Done:** Updated `defaultServerUrl()` in `client/src/net.ts` to use `wss://little-rage.onrender.com` as fallback for Render deployments.

---

## Feature 8: Server-Dependent Leaderboard
**Priority:** High | **Status:** Not Started

### Current State
- Leaderboard stored in localStorage (client-side only)
- Scores saved per-browser
- No persistence across devices/browsers

### Implementation Plan
1. Add leaderboard endpoints to server:
   - GET /leaderboard - Get top scores
   - POST /leaderboard - Submit score (with validation)
2. Store scores in memory (or Redis/file for persistence)
4. Update client to fetch/submit to server
5. Add anti-cheat validation (basic sanity checks)
5. Keep localStorage as fallback/offline cache

### Files to Modify
- `server/src/index.ts` - Add leaderboard routes
- `server/src/Room.ts` - Or new leaderboard module
- `client/src/net.ts` - Add leaderboard API calls
- `client/src/ui.ts` - Use server leaderboard
- `shared/src/types.ts` - Add leaderboard types

---

## Implementation Order

| Phase | Features | Dependencies |
|-------|----------|--------------|
| 1 | Fix server connection (7), Faster leveling (2), Click upgrades (1) | None |
| 2 | Remove reserve ammo (4), Server leaderboard (8) | Phase 1 |
| 3 | Smarter zombie AI (3), More AOE upgrades (5) | Phase 1 |
| 4 | Graphics overhaul (6) | Can start anytime |

---

## Documentation Plan
After each major feature:
1. Update this IMPLEMENTATION_PLAN.md with status
2. Update README.md with user-facing changes
3. Add inline code comments for complex logic
4. Create CHANGELOG.md entry

---

## Notes
- All shared code changes must maintain compatibility between server and client simulation
- Test both solo and coop modes after each change
- Keep build passing (npm run typecheck, npm run build)