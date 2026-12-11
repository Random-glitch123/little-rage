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

Open the client, enter a name, then choose **Normal** or **Hardcore**, then **Play solo** or
**Create coop room**. Share the 4-character room code so friends can join.

### Controls

| Input | Action |
| --- | --- |
| `W A S D` | Move |
| Mouse | Aim |
| Left mouse | Fire (hold for automatic weapons) |
| `R` | Reload |
| `E` | Shop / Pack-a-Punch / revive a teammate |
| `F` | Toggle flashlight |
| `1` `2` | Swap weapon |
| `1` `2` `3` | Pick or vote for a level-up card |
| Click | Select or vote for an upgrade card |

### Renderer

The game defaults to Phaser's **WebGL** renderer for the 8x8 pixel-art light shader, and
falls back to **Canvas** automatically when WebGL is unavailable. If WebGL misbehaves in your
browser, force Canvas with `?canvas=1` on the client URL.

---

## Gameplay

- **Modes:** **Normal** is the open arena with downed revives and an always-open shop.
  **Hardcore** generates a deterministic ring maze around a central plaza, spawns **1.5x**
  zombies, enforces **permadeath**, enables **friendly fire**, and keeps the **shop closed
  during active waves**. The host picks the mode when creating a coop room; the lobby and
  HUD show a HARDCORE badge.
- **Waves** spawn continuously across the whole arena. Zombies approach from every
  direction and orbit/encircle the players rather than queueing up in a line. In Hardcore
  they path through the maze using a cached flow field.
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
  your combined upgrade levels in the HUD. In **coop**, everyone votes on one shared
  set of cards: majority wins, live vote counts are shown on the cards, and ties are
  broken randomly after **5 seconds**. In **solo**, you pick directly or the game
  auto-selects after **12 seconds**. Zombies freeze while any choice is unresolved.
  Starting at wave 12, zombies that touch the player just die.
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
                     Pack-a-Punch, power-ups, level-ups/voting, revive, snapshots
  src/maze.ts       deterministic hardcore maze generation + wall collision/raycasts
  src/types.ts      wire types (InputState, Snapshot, ClientMsg, ServerMsg, …)
  src/config.ts     arena size, tick rate, flashlight, XP, pause time, hardcore tuning
  src/zombies.ts    tier stats + wave weights
  src/weapons.ts    weapon table + upgrade pool + costs (no reserve ammo)
  src/perks.ts      perk table
  src/upgrades.ts   level-up card pool (weapon unlocks, AOE, penetration)

server/   authoritative room server
  src/index.ts      HTTP + WebSocket entry, static client hosting, flood limits
  src/Room.ts       room codes, lobby/ready, 30 Hz loop, host migration, disconnect

client/   Phaser game + HTML/CSS UI overlay
  src/app.ts        app controller (modes, rooms, scene lifecycle)
  src/scenes/       BootScene (procedural textures) + ArenaScene (world render)
  src/rendering/    PixelArtAssets (8x8 art), LightShader, ParticleSystem
  src/ui.ts         menus, lobby, HUD, update voting cards, game over, minimap
  src/view.ts       snapshot interpolation buffer
  src/net.ts        WebSocket client with auto ws/wss URL selection
  src/audio.ts      WebAudio synthesized SFX
```

Key decisions:

- **One simulation, two hosts.** `GameSim` runs authoritatively on the server in
  co-op and locally in solo, so gameplay is identical in both modes.
- **Server-authoritative, 30 Hz.** Clients send input at ~20 Hz, interpolate
  snapshots with a ~100 ms buffer, and predict their own movement locally. A
  large correction snaps the predicted position.
- **Per-viewer snapshots.** Zombies outside the viewer's flashlight radius are
  culled before serialization, which keeps bandwidth bounded as zombie counts grow.
- **Spatial-hash AI.** Boids only query the surrounding 3x3 cells and cap neighbour
  checks, so late waves stay near O(n) instead of O(n²). Hardcore maze pathing uses
  a multi-source BFS flow field rebuilt a few times per second.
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

- `TICK_RATE` — default `30`. Lower to `20` to save CPU, raise for smoother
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

- No PvP or player-built barriers. The Normal arena is open; Hardcore adds a fixed maze.
- The leaderboard is server-backed for online play and cached locally in the browser.
- No reconnect into an in-progress match.
