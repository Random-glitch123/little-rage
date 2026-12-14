# PLAN.md — Little Rage Complete Rework Specification

## 1. Vision

Transform the wave-based arena shooter into a **procedural dungeon workshop defense**:

- Players defend a central **Workshop** from continuous zombie hordes in a winding, dungeon-like map (caves/corridors/chambers).
- No traditional waves (optional Wave Survival mode exists). Zombies spawn in clusters endlessly and scale stronger over time.
- **Workshop/Tech Tree** with ~15 nodes unlocks 8 turret types, player stats, and workshop upgrades.
- **Lighting is gameplay**: Every player has an always-on infinite-charge flashlight; darkness means near-zero visibility. Turrets and workshop have lamps that illuminate areas.
- **Friendly fire always on.** Match-only progression. Max 6 players with chat.

---

## 2. Core Gameplay

### 2.1 Map
- **Size:** 3200 × 3200 world units (100 × 100 tiles @ 32px tiles).
- **Generation:** BSP (Binary Space Partitioning) dungeon generator — winding corridors, chambers, junctions, dead ends.
- **Deterministic per seed:** Same seed = same map for server + all clients.
- **Workshop room:** Central-ish chamber containing the Workshop entity. Distinct tile set + glowing core.
- **Biomes:** Cave / Ruins / Depths variants by depth (darker tiles deeper down).
- **Spawn zones:** Rooms far from workshop where zombies can spawn.

### 2.2 Game Modes
| Mode | Description |
|------|-------------|
| **Wave Survival** | Host sets wave count (5–50). Survive all waves to win. Wave timer shown. |
| **Endless** | No waves. Continuous cluster spawning forever. Separate leaderboard on main menu (top 50 by survival time). |

### 2.3 Zombie Strength Scaling
- Base multiplier starts at **1.0**.
- Grows **15% per minute** (linear), capped at **10.0×**.
- Notification `"ZOMBIES ARE NOW X% STRONGER"` at every 25% interval (125%, 150%, 175%, …).
- Multiplier applies to zombie HP, damage, and speed at spawn time.

### 2.4 Difficulty Scaling
| Players | Difficulty Multiplier |
|---------|----------------------|
| 1 (solo) | 0.70 × |
| 2 | 1.00 × |
| 3 | 1.50 × |
| 4 | 2 × |
| 5 | 2.50 × |
| 6 | 3 × |

- Solo is slightly easier (70%).
- Lobby difficulty scales per additional player.

### 2.5 Progression
- **Match-only.** No meta-progression between games.
- Tech points are rarely dropped (5% chance) by zombies and as the tech tree goes on you need more tech points to unlock certain technology 

---

## 3. Workshop & Tech Tree

### 3.1 Workshop
- Central entity with HP bar visible at top of screen.
- Base HP: **5,000**; +1,000 HP per level; max level **10**.
- No Regen (unless bought fix kit in shop which heals 20%)
- If workshop HP reaches 0 → Play breaking down animation and getting overpowered by zombies → Game Over.
- Workshop lamps illuminate a radius around it.

### 3.2 Tech Tree
- **~15 nodes**, mostly linear with 3–4 small branches.
- Branches: `manual` / `automatic` / `workshop` / `player` / `utility`.
- Tech points are per-player in solo; shared pool in coop.

### 3.3 Turrets (8 Types)

| Type | Category | Cost | Damage | Range | Fire Rate | Projectile | Special |
|------|----------|------|--------|-------|-----------|------------|---------|
| `manual` | Manual | 300 | 40 | 600 | 2.0/s | Bullet | Player-aimed |
| `manual_heavy` | Manual | 600 | 120 | 500 | 0.6/s | Bullet | High dmg, slow |
| `manual_fire` | Manual | 800 | 35 | 350 | 4.0/s | Flame | Splash 60 |
| `manual_arc` | Manual | 1000 | 60 | 450 | 1.2/s | Arc | Chain 80 |
| `auto` | Automatic | 800 | 30 | 500 | 3.0/s | Bullet | Auto-target |
| `auto_heavy` | Automatic | 1500 | 90 | 550 | 1.0/s | Bullet | Auto-target |
| `auto_fire` | Automatic | 1800 | 25 | 300 | 5.0/s | Flame | Splash 50 |
| `auto_arc` | Automatic | 2200 | 50 | 400 | 1.5/s | Arc | Chain 70 |

- **Manual turrets** rotate instantly toward mouse cursor; player-aimed. Player has to use turrent (e) and can't move when doing so (sits behind turret)
- **Automatic turrets** rotate at set speed and auto-target nearest zombie in range.
- Max **2 turrets per player**, **12 total server-wide**.
- Turrets can be upgraded (damage/range/fire rate; cost increases per level).
- Turrets take damage and can be repaired.
- **Turrets have lamps** that are stronger than normal players flashlight and light up where they aim.

---

## 4. Lighting & Visibility

### 4.1 Flashlight
- Every player has an **always-on infinite-charge flashlight** (no toggle).
- Flashlight illuminates a cone ahead of the player.
- **Without light: near-zero visibility.** Players can only see entities very close (touch distance).
- The flashlight is permanently active; there is no F-key toggle.
- Darkness is a translucent overlay; lights draw above sprites.

### 4.2 Environmental Light Sources
- **Workshop lamps:** Illuminate a radius around the workshop core.
- **Turret lamps:** Each turret has a small lamp illuminating its target.
- Lights are **Graphics-only** (no RenderTexture/masks/pipelines) to avoid framebuffer issues.
- Darkness overlay is translucent; lights draw above sprites.

---

## 5. User Interface

### 5.1 HUD Layout (Spacious Pixel UI)
```
┌─────────────────────────────────────────────────────────────────┐
│  WORKSHOP HP: ████████░░ 3,240/5,000      TIME: 12:34           │
│  ZOMBIE STRENGTH: 245%   ▲   [Wave 3 / 12]                      │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│                    GAME WORLD (Phaser Canvas)                   │
│                                                                 │
│                                                                 │
|_______________                        __________________________|
│   CHAT       │                       │   PLAYER STATS           │
│  [on left]   │                       │   HP ████████░░          │
│              │                       │   AMMO ████░░░░          │
│              │                       │   WEAPON: PTRS-41        │
│ Translucent  │                       │   TECH PTS: 1,247        │
│   PIxelated  │                       │   [T] Tech Tree          │
│    Ui        │                       │   [B] Build Turret       │
│              │                       │   [R] Repair (500)       │
└──────────────┴───────────────────────┴─────────────────────────┘
```

### 5.2 UI Components
1. **HUD** — Top bar (workshop HP, zombie strength %, time, wave), bottom panel (stats right).
2. **TechTreeUI** — Full-screen overlay; ~15 node graph with prerequisites lines; pixel-art nodes; branch color-coding.
3. **WorkshopUI** — Context panel when near workshop (level, HP, repair, tech tree access).
4. **NotificationToast** — Large pixel banner: `"ZOMBIES ARE NOW 245% STRONGER"`; wave start/end messages.
5. **ChatUI** — Left side; max 50 messages; scrollable; pixel font.
6. **MenuUI** — Clean main menu; mode selection (Wave/Endless); wave count slider; create/join room.

### 5.3 Visual Style
- Pixel font for all UI text.
- 8×8 pixel art sprites scaled at 4× (32×32 rendered).
- Pixelated CSS skin (menus, buttons, bars, shop, cards, minimap, scanlines).
- Local font: `client/public/fonts/press-start-2p.woff2`.
- Spacious / not Crammed.
- Overall red color scheme

---

## 6. Zombies

### 6.1 Appearance
- **Detailed pixel art zombies** (like the reference image): distinct head/torso/limbs, glowing eyes, varied colors per tier.
- 5 base tiers: Normal, Fast, Baby, Mutated, Radioactive.
- Optional: Spitter, Exploder as scaled variants.

### 6.2 Behavior
- Spawn in clusters continuously (endless) or per-wave (wave mode).
- Pathfind via **A*** on dungeon grid toward workshop/players.
- Boids flocking (separation, alignment, cohesion) with spatial hash — O(n) instead of O(n²).
- Scale HP/damage/speed by zombie strength multiplier at spawn.
- Friendly fire applies (players can hit each other) but do only 20% damage.

---

## 7. Network & Server

### 7.1 Server Stays
- Authoritative simulation at **30 Hz**.
- Room system (4-character codes), lobby, ready, host migration.
- Kicking players (via X button on the right of their name)
- WebSocket (`ws`) transport.

### 7.2 New Server Message Types
```
dungeon_map      — Full dungeon map sent once on game start
workshop_state   — Workshop HP, level, tech tree state
turret_state     — All turrets (position, type, HP, target)
tech_tree        — Per-player tech tree state
tech_unlocked    — Node unlocked notification
zombie_strength  — Percent + multiplier (for toast notification)
game_time        — Seconds since match start
fog_reveal       — Tile indices newly revealed to a player
chat             — Chat messages broadcast
game_mode_set    — Mode + target waves (host-set)
wave_start       — Wave number + duration
wave_end         — Wave survived flag
```

### 7.3 New Client Message Types
```
tech_unlock        — Unlock a tech tree node
turret_build       — Build a turret (type, x, y)
turret_upgrade     — Upgrade a turret (turretId)
turret_remove      — Remove a turret (partial refund)
workshop_repair    — Repair workshop (spend points)
map_reveal         — Request fog-of-war reveal at x, y
chat               — Send chat message
game_mode_vote     — Host sets mode + target waves
```

### 7.4 Difficulty & Spawning
- Difficulty = base × player-count multiplier (solo 0.8×).
- Endless: clusters spawn at rate scaled by zombie strength multiplier.
- Wave: fixed zombie count per wave per player.
- Max zombies alive: **600**.

---


## 9. Risks & Mitigations

| Risk | Mitigation |
|------|------------|
| Darkness makes game unplayable | Flashlight infinite; workshop/turret lamps provide ambient light; very close entities still visible |
| Performance: 600 zombies + A* pathfinding | Spatial hash, staggered path updates, cached paths, flow-field for open areas |
| Performance: Large dungeon texture (100×100 tiles) | Single render texture; only update fog regions per frame |
| Network: Large dungeon_map payload | Sent once at game start; compress room/wall data |
| Turret targeting O(n×m) | Spatial hash for turret-zombie queries |
| Tech tree desync | Server authoritative; client optimistic prediction with rollback |
| Framebuffer crash (WebGL) | Graphics-only lighting; no RenderTexture/masks/pipelines; `visibility:hidden` not `display:none` |

---

## 10. Verification Plan

### Server (simtest / nettest)
- [ ] Dungeon generation produces connected map with workshop room
- [ ] Tech tree prerequisites enforced server-side
- [ ] Zombie scaling formula correct (15%/min, cap 10×)
- [ ] Continuous spawn rate matches config
- [ ] Turret targeting finds nearest valid target
- [ ] Difficulty scaling: solo 0.8×, +0.15×/player
- [ ] Wave mode: win condition after N waves
- [ ] Endless mode: no wave timer, continuous spawn
- [ ] Chat relay between players
- [ ] Friendly fire applies

### Client (CDP Browser Test)
- [ ] WebGL renderer active (rendererType = 2)
- [ ] Flashlight always on; darkness without light
- [ ] Workshop and turret lamps illuminate areas
- [ ] Minimap reveals as player moves (fog of war)
- [ ] HUD shows workshop HP, zombie strength %, time, wave
- [ ] "ZOMBIES ARE NOW X% STRONGER" toast at 25% intervals
- [ ] Tech tree UI opens, shows prerequisites, allows unlock
- [ ] Turret placement ghost preview works (max 2/player)
- [ ] Manual turret aims at mouse; auto turret targets zombies
- [ ] Detailed zombie sprites render correctly
- [ ] No `display:none` on `#game-root`; no framebuffer errors
- [ ] Endless leaderboard accessible from main menu


## 11. Open Questions (Resolved ✅)

All clarifying questions answered:
1. **Tech Tree:** ~15 nodes, mostly linear, 3–4 small branches
2. **Turrets:** 8 types — Manual (base/heavy/fire/arc) + Automatic (base/heavy/fire/arc)
3. **Zombies:** Detailed pixel art (reference image style); Spitter/Exploder/Shocked variants
4. **Map:** 3200×3200 (100×100 tiles @ 32px)
5. **Players:** Max 6, chat on left
6. **Progression:** Match-only
7. **Balance:** Solo 80%, +15% per additional player
8. **Win Condition:** Wave Survival (host-settable) OR Endless (separate leaderboard)
9. **Lighting:** Infinite flashlight per player; lamps on turrets + workshop; darkness = near-zero visibility
10. **Zombie Art:** Detailed pixel zombies (head/torso/limbs, glowing eyes)
