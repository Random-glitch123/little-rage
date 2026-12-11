[x] Leveling cost scales with level (exponential XP growth: 1.18^level)
[x] You can move during upgrade selection (simulation doesn't pause player movement)
[x] Run WebGL if browser supports it (defaults to WebGL, falls back to Canvas, `?canvas=1` opt-out)
[x] Max 2 guns (if buying another one as perk allow to swap 1 gun for the other permanently) - DONE (shop with slot selection)
[x] Rebalance death touch (zombies take damage over time while in range, player takes 50% reduced damage)
[x] Add a lifesteal upgrade (undead: "Become one of them and heal when killing") - heals 2-22 HP per kill based on level
[x] Add ability to revive players (by sacrificing 25% of your current health to give them that amount of health) - 2 second channel time
[x] Remove healing (medkits/bandages/stims refund points + 20% bonus instead of healing)
[x] Smarter zombie AI (Boids flocking: separation, alignment, cohesion, flanking behavior, obstacle avoidance)
[x] Make game more chill (more AOE upgrades: Chain Lightning, Fire Trail, Gravity Well, Toxic Cloud)
[x] Make game more graphically advanced (8x8 pixel art for everything + simple light shaders from firing and flashlight)
[x] Fix: Can't revive dead players (only downed) - implemented correctly, only downed players can be revived
[x] Less lag on server (spatial-hash boids, capped neighbour queries, cached hardcore flow field; no client splitting needed)
[x] Add a Hardcore mode (maze formation, 1.5x more zombies per round, center open square) - full mode: deterministic maze, wall collision/raycasts, flow-field pathing, permadeath, friendly fire, shop lockout
[x] Upgrades are voted for by everyone (5-second voting, majority wins, tiebreaker random)
[x] Rebalance upgrades, guns and leveling (it is too fast) - exponential upgrade costs, slower XP curve
[x] Add different gun effects specific to each weapon (ray gun has blue blast, shotgun has orange triangle, PTRS red, MG42 yellow) and killing touch upgrade visible as red circle around you
[x] Flashlight feature currently not visible (I can't tell what for) - now visible with light shader, toggle with F key

## Remaining / Future Work:
- [x] Full Hardcore mode implementation (maze generation, collision, pathfinding, permadeath, friendly fire)
- [x] Server-side zombie AI optimization (spatial hashing + capped neighbour queries + flow field)
- [x] Weapon-specific visual effects for all guns (colour-coded tracers, muzzle flashes, impact sparks, wall sparks)
- [x] Sound effects for new upgrades/weapons (chain lightning, fire trail, gravity well, toxic cloud, lifesteal, revive, vote start, hardcore death)
- [x] UI for upgrade voting (live vote counts, voter progress, YOUR VOTE highlight)
- [x] Hardcore mode UI selector + lobby/HUD badge
