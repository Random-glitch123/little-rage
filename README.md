# Little Rage

A top-down, browser-based zombie survival shooter in the spirit of Call of Duty Zombies.
Up to **20 players co-op** against **nonstop waves of 1000+ zombies**, server-authoritative,
with a flashlight that controls both what you can see and what the server sends you.

Built with **Phaser 3 + TypeScript + Vite** on the client and **Node.js + `ws`** on the server.
All art and audio are generated at runtime — no external asset pipeline.

---

## Quick start

Requires **Node.js 20+**.

```bash
npm install
npm run dev
```

- Client: <http://localhost:5173>
- Server: <http://localhost:8080> (health at `/health`, rooms at `/rooms`)

Open the client, enter a name, then **Play solo** or **Create coop room**.
Share the 4-character room code so friends can join.

### Controls

| Input | Action |
| --- | --- |
| `W A S D` | Move |
| Mouse | Aim |
| Left mouse | Fire (hold for automatic weapons) |
| `R` | Reload |
| `E` | Buy perk / Pack-a-Punch / revive a teammate |
| `1` `2` | Swap weapon |
| `1` `2` `3` | Pick a level-up card while paused |
| Click | Select upgrade card while paused |

### Renderer

The game defaults to Phaser's **Canvas** renderer. It performs well here because the game is server-synced (12 Hz) and only draws flashlight-culled sprites, and it works in every browser — including headless or software-GL environments where WebGL framebuffers come back incomplete (which would leave a black canvas). If you know your target environment supports WebGL reliably and want it, opt in with `?webgl=1` on the client URL.

---

## Gameplay

- **Waves** spawn continuously across the whole open arena. Zombies approach from every
  direction and orbit/encircle the players rather than queueing up in a line.
- **Zombie tiers** (each wave weights later tiers in):

  | Tier | Points | Notes |
  | --- | --- | --- |
  | Normal | 60 | baseline |
  | Fast | 90 | quicker, lower HP |
  | Baby | 80 | small, very fast, low HP |
  | Mutated | 120 | tanky, slow, **always drops points** |
  | Radioactive | 140 | tough, glowing |

- **Points** buy perks and Pack-a-Punch.
  Start with 500. Kills award their point value (increased by 50%).
- **Perks** (max 4 at once, purchased individually, shared-benefit style):
  Juggernog (2500), Speed Cola (3000), Quick Revive (1500), Double Tap (2000).
- **Pack-a-Punch** (5000) upgrades the held weapon (damage only).
- **Power-ups** drop from kills: Max Ammo, Insta-Kill, Double Points, Nuke,
  Fire Sale, Bonus Points.
- **Level-ups:** kills grant XP (50% faster leveling). On level-up you get **3 random upgrade cards**.
  Upgrades include damage, fire rate, reload, move speed, health, flashlight,
  points, **weapon unlocks** (MP-40, STG-44, Trench Gun, MG-42, PTRS-41,
  Ray Gun), **Armor Piercing** (bullets penetrate zombies), **Explosive Rounds** (AOE), and **Death Touch** (zombies that get
  close die). Each upgrade can be leveled up to **20**. A **TOTAL** stat shows
  your combined upgrade levels in the HUD. Zombies **fully pause** while any
  player has an unresolved choice. If you don't pick within **12 seconds**,
  one is auto-selected (or click the card). Starting at wave 12, zombies that touch the player
  just die.
- **Downed / revive:** going down puts you in a bleed-out state; teammates stand
  next to you and hold `E` to revive. Quick Revive gives a self-revive.
- **Flashlight:** your flashlight radius determines what is visible. The server
  only serializes zombies inside each viewer's radius (+ a small margin), so it is
  also the network culling source. Upgrades make the beam larger.
- **Leaderboard:** best runs are stored locally in the browser (`localStorage`).

---

## Architecture

```
shared/   deterministic simulation + data, used by BOTH server and client
  src/sim/Game.ts   GameSim: movement, hitscan, AI, waves, points, perks,
                     Pack-a-Punch, power-ups, level-ups/pause, revive, snapshots
  src/types.ts      wire types (InputState, Snapshot, ClientMsg, ServerMsg, …)
  src/config.ts     arena size, tick rate, flashlight, XP, pause time
  src/zombies.ts    tier stats + wave weights
  src/weapons.ts    weapon table + upgrade pool + costs (no reserve ammo)
  src/perks.ts      perk table
  src/upgrades.ts   level-up card pool (weapon unlocks, AOE, penetration)

server/   authoritative room server
  src/index.ts      HTTP + WebSocket entry, static client hosting, flood limits
  src/Room.ts       room codes, lobby/ready, 12 Hz loop, host migration, disconnect

client/   Phaser game + HTML/CSS UI overlay
  src/app.ts        app controller (modes, rooms, scene lifecycle)
  src/scenes/       BootScene (procedural textures) + ArenaScene (world render)
  src/ui.ts         menus, lobby, HUD, upgrade cards, game over, minimap
  src/view.ts       snapshot interpolation buffer
  src/net.ts        WebSocket client with auto ws/wss URL selection
  src/textures.ts   procedural textures (floor, players, zombies, machines, …)
  src/audio.ts      WebAudio synthesized SFX
```

Key decisions:

- **One simulation, two hosts.** `GameSim` runs authoritatively on the server in
  co-op and locally in solo, so gameplay is identical in both modes.
- **Server-authoritative, 12 Hz.** Clients send input at ~20 Hz, interpolate
  snapshots with a ~100 ms buffer, and predict their own movement locally. A
  large correction snaps the predicted position.
- **Per-viewer snapshots.** Zombies outside the viewer's flashlight radius are
  culled before serialization, which keeps bandwidth bounded as zombie counts grow.
- **HTML/CSS overlay.** Menus, lobby, HUD, minimap and upgrade cards are DOM, not
  canvas; Phaser renders only the world.
- **No asset files.** Textures are drawn to canvases at boot; SFX are synthesized
  with the Web Audio API.

---

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Run client + server together |
| `npm run dev:client` | Vite dev server only |
| `npm run dev:server` | Server with `tsx watch` only |
| `npm run typecheck` | Type-check server + client |
| `npm run simtest` | Headless simulation test (waves, points, levels, upgrades) |
| `npm run nettest` | WebSocket protocol test (run against a live server) |
| `npm run build` | Build client (`client/dist`) and server (`server/dist`) |
| `npm start` | Run the built server (also serves `client/dist`) |

`npm run nettest` expects the server on `ws://localhost:8080` by default; override
with `URL=ws://host:port`.

---

## Deploying to Render

### Single service (recommended)

The server serves the built client from `client/dist`, so one Render web service
hosts the whole game. This repo includes `render.yaml`; push it and choose
**New → Blueprint** in Render.

Manual settings:

- **Runtime:** Node (20)
- **Build command:** `npm ci && npm run build`
- **Start command:** `npm start`
- **Health check path:** `/health`

The client auto-selects its socket URL: on `https` it uses `wss://<same-host>`,
so no client env var is needed when client and server share a service.

### Split client + server

- **Server:** web service, build `npm ci && npm run build:server`, start `npm start`.
- **Client:** static site, build `npm ci && npm run build:client`,
  publish directory `client/dist`, and set **`VITE_SERVER_URL`** to the server's
  `wss://` URL (for example `wss://little-rage.onrender.com`).

### Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8080` | HTTP + WebSocket port (Render sets this) |
| `MAX_ROOMS` | `200` | Max concurrent rooms before rejecting creates |
| `CLIENT_DIR` | `<server>/../../client/dist` | Static client directory to serve |
| `VITE_SERVER_URL` | — | Client-only; explicit `ws(s)://` server URL |

---

## Tuning for small instances

The target is Render's free/starter tier (roughly 0.1 CPU, 512 MB). Defaults are
tuned to be playable there, but if you push for 20 players and huge hordes, adjust
these in `shared/src/config.ts`:

- `TICK_RATE` — default `12`. Lower to `10` to save CPU, raise to `15` for smoother
  co-op at the cost of CPU/bandwidth.
- `MAX_ZOMBIES_ALIVE` — default `1200`. Drop to `500–700` on very small instances.
- `BASE_FLASH_RADIUS` / culling margin (in `Game.snapshotFor`) — smaller radius means
  fewer zombie serializations per player per tick.
- `MAX_PLAYERS` — cap a room below 20 if egress is constrained.

Bandwidth scales with `players × visible zombies × TICK_RATE`, because each player
receives their own culled snapshot. Culling by flashlight radius is the main lever.

Because rooms are in memory, a server restart or Render cold start clears active
rooms and runs. There is no reconnect/resume yet.

---

## Known limitations

- No PvP, no barriers/traversal building — the arena is open by design.
- Leaderboard is per-browser (`localStorage`), not a global backend (server-dependent leaderboard coming soon).
- No reconnect into an in-progress match.
- Procedural visuals favor performance and clarity over detail (8x8 pixel art + shaders coming soon).
