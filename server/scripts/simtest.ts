import {
  GameSim,
  TICK_DT,
  TIERS,
  circleClearOfWalls,
  difficultyMultiplier,
  generateDungeon,
  MAP_H,
  MAP_W,
  strengthMultiplier,
  TECH_MAP,
  LOOT_MIN_WORKSHOP_DIST,
  LOOT_SCRAP_AMOUNT,
  LOOT_MEDKIT_AMOUNT,
} from '../../shared/src/index';

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
  if (!ok) failures++;
}

function flood(tiles: Uint8Array, startX: number, startY: number): number {
  const seen = new Uint8Array(tiles.length);
  const q = new Int32Array(tiles.length);
  let head = 0;
  let tail = 0;
  const s = startY * MAP_W + startX;
  if (!tiles[s]) return 0;
  seen[s] = 1;
  q[tail++] = s;
  while (head < tail) {
    const idx = q[head++];
    const x = idx % MAP_W;
    const y = (idx / MAP_W) | 0;
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        if (!ox && !oy) continue;
        const nx = x + ox;
        const ny = y + oy;
        if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) continue;
        const n = ny * MAP_W + nx;
        if (seen[n] || !tiles[n]) continue;
        seen[n] = 1;
        q[tail++] = n;
      }
    }
  }
  let count = 0;
  for (let i = 0; i < seen.length; i++) if (seen[i]) count++;
  return count;
}

function floorCount(tiles: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < tiles.length; i++) if (tiles[i]) n++;
  return n;
}

// ---- 1. dungeon generation / connectivity -------------------------------
for (const seed of [1, 42, 1234, 9001]) {
  const d = generateDungeon(seed);
  const startX = Math.floor(d.workshop.x / 32);
  const startY = Math.floor(d.workshop.y / 32);
  const reachable = flood(d.tiles, startX, startY);
  const total = floorCount(d.tiles);
  check(
    `dungeon seed ${seed} fully connected`,
    reachable === total,
    `${reachable}/${total} floor tiles reachable; ${d.rooms.length} rooms; ${d.spawns.length} spawn zones`,
  );
  check(`dungeon seed ${seed} has spawn zones`, d.spawns.length >= 3, `${d.spawns.length}`);
  check(
    `dungeon seed ${seed} workshop is a large chamber`,
    d.rooms[d.workshop.roomIndex].w >= 19 && d.rooms[d.workshop.roomIndex].h >= 19,
  );
}

// ---- 2. strength scaling ------------------------------------------------
check('strength at 0s = 1.0x', Math.abs(strengthMultiplier(0) - 1) < 1e-9);
check('strength at 60s = 1.15x', Math.abs(strengthMultiplier(60) - 1.15) < 1e-9);
check('strength at 600s = 2.5x', Math.abs(strengthMultiplier(600) - 2.5) < 1e-9);
check('strength cap at 10x', strengthMultiplier(60 * 500) === 10);

// ---- 3. difficulty scaling ---------------------------------------------
const diffs = [1, 2, 3, 4, 5, 6].map((n) => difficultyMultiplier(n));
check(
  'difficulty solo 0.8 then +0.15/player',
  Math.abs(diffs[0] - 0.8) < 1e-9 &&
    Math.abs(diffs[1] - 0.95) < 1e-9 &&
    Math.abs(diffs[2] - 1.1) < 1e-9 &&
    Math.abs(diffs[5] - 1.55) < 1e-9,
  diffs.map((d) => d.toFixed(2)).join(', '),
);

// ---- 4. tech prerequisites enforced ------------------------------------
{
  const sim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }], { seed: 42 });
  const bot = sim.players.get('bot')!;
  sim.tech.points = 20;
  const homeX = bot.x;
  const homeY = bot.y;
  bot.x = sim.workshop.x + 600;
  bot.y = sim.workshop.y;
  check(
    'research is rejected away from the workshop',
    sim.unlockTech('bot', 'man1') === false && !sim.hasTech('man1'),
  );
  bot.x = homeX;
  bot.y = homeY;
  const bad = sim.unlockTech('bot', 'man2');
  check('cannot unlock child node before parent', bad === false);
  const good = sim.unlockTech('bot', 'man1');
  const after = sim.unlockTech('bot', 'man2');
  check('unlock parent then child', good === true && after === true);
  check('tech points deducted', sim.tech.points === 20 - (TECH_MAP.man1.cost + TECH_MAP.man2.cost));
  check('workshop upgrade node raises workshop level', (() => {
    sim.unlockTech('bot', 'ws1');
    return sim.workshop.level === 2 && sim.workshop.maxHp >= 6000;
  })());
}

// ---- 5. turret unlock + placement + auto targeting ---------------------
{
  const sim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }], { seed: 42 });
  const me = sim.players.get('bot')!;
  sim.tech.points = 10;
  check('auto turret locked until tech', sim.buildTurret('bot', 'auto', me.x + 90, me.y) === false);
  sim.unlockTech('bot', 'auto1');
  me.scrap = 5000;
  const built = sim.buildTurret('bot', 'auto', me.x + 90, me.y);
  check('auto turret builds after tech + cost', built === true);

  const anySim = sim as unknown as {
    spawnOne: (zone?: number, spread?: number) => void;
    zombies: Map<number, { id: number; x: number; y: number; hp: number; maxHp: number }>;
    turrets: Map<number, { targetId: number | null; angle: number; x: number; y: number }>;
  };
  anySim.spawnOne(0, 10);
  const turret = Array.from(anySim.turrets.values())[0];
  const z = Array.from(anySim.zombies.values())[0];
  if (z) {
    z.x = turret.x + 120;
    z.y = turret.y;
    z.hp = 1e6;
    z.maxHp = 1e6;
  }
  for (let i = 0; i < 30; i++) sim.tick(TICK_DT);
  check('auto turret acquires a target', turret.targetId !== null, `target=${turret.targetId}`);
}

// ---- 5b. zombie spawns always stand on open floor -----------------------
{
  const sim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }], { seed: 42, gameMode: 'endless' });
  const anySim = sim as unknown as {
    spawnOne: (zone?: number, spread?: number) => void;
    zombies: Map<number, { x: number; y: number; tier: keyof typeof TIERS }>;
  };
  const zones = sim.map.spawns.length;
  for (let i = 0; i < 240; i++) anySim.spawnOne(i % zones, i % 3 === 0 ? 160 : 55);
  const list = Array.from(anySim.zombies.values());
  const badZones = sim.map.spawns.filter(
    (s) => !circleClearOfWalls(sim.map, s.x, s.y, TIERS.normal.radius),
  );
  const bad = list.filter((z) => !circleClearOfWalls(sim.map, z.x, z.y, TIERS[z.tier].radius));
  check('spawn zones are clear of walls', badZones.length === 0, `${badZones.length} bad zones`);
  check(
    'every spawned zombie stands in open floor',
    list.length > 0 && bad.length === 0,
    `${bad.length} bad of ${list.length}`,
  );
}

// ---- 5c. world loot spawns away from the workshop, on open floor --------
{
  const sim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }], { seed: 42, gameMode: 'endless' });
  const anySim = sim as unknown as {
    pickups: { id: number; x: number; y: number; type: string; ttl: number }[];
    decayPickups: (dt: number) => void;
  };
  const list = anySim.pickups;
  const ws = sim.workshop;
  const badFloor = list.filter((p) => !circleClearOfWalls(sim.map, p.x, p.y, 14));
  const tooClose = list.filter(
    (p) => Math.hypot(p.x - ws.x, p.y - ws.y) < LOOT_MIN_WORKSHOP_DIST - 1,
  );
  check('world loot spawns on open floor', list.length >= 8 && badFloor.length === 0, `${list.length} caches, ${badFloor.length} blocked`);
  check(
    'world loot stays away from the workshop',
    tooClose.length === 0,
    `${tooClose.length} too close`,
  );
  check(
    'world loot has several cache kinds',
    new Set(list.map((p) => p.type)).size >= 3,
    [...new Set(list.map((p) => p.type))].join(', '),
  );
  const me = sim.players.get('bot')!;
  const place = (type: 'scrap' | 'medkit' | 'tech' | 'ammo') => {
    anySim.pickups = [{ id: 9000, x: me.x, y: me.y, type, ttl: 30 }];
  };
  const scrapBefore = me.scrap;
  place('scrap');
  anySim.decayPickups(TICK_DT);
  check('scrap cache grants scrap', me.scrap === scrapBefore + LOOT_SCRAP_AMOUNT, `+${me.scrap - scrapBefore}`);
  me.hp = 40;
  place('medkit');
  anySim.decayPickups(TICK_DT);
  check('medkit cache heals', me.hp === 40 + LOOT_MEDKIT_AMOUNT, `hp=${me.hp}`);
  me.mag = 1;
  place('ammo');
  anySim.decayPickups(TICK_DT);
  check('ammo cache refills the magazine', me.mag === 8, `mag=${me.mag}`);
  const tpBefore = sim.tech.points;
  place('tech');
  anySim.decayPickups(TICK_DT);
  check('tech cache grants a tech point', sim.tech.points === tpBefore + 1, `tp=${sim.tech.points}`);
}


// ---- 6. friendly fire is 20% -------------------------------------------
{
  const sim = new GameSim('solo', [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
  ], { seed: 42 });
  const a = sim.players.get('a')!;
  const b = sim.players.get('b')!;
  a.x = sim.workshop.x - 60;
  a.y = sim.workshop.y + 120;
  b.x = sim.workshop.x + 60;
  b.y = sim.workshop.y + 120;
  a.angle = 0;
  a.invulnUntil = 0;
  b.invulnUntil = 0;
  const before = b.hp;
  sim.setInput('a', { moveX: 0, moveY: 0, angle: 0, fire: true });
  for (let i = 0; i < 20; i++) sim.tick(TICK_DT);
  const dealt = before - b.hp;
  check(
    'friendly fire deals ~20% of 95 damage',
    Math.abs(dealt - 19) < 2,
    `dealt ${dealt.toFixed(1)}`,
  );
}

// ---- 7. wave mode completes and wins after target waves ----------------
{
  const sim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }], {
    seed: 7,
    gameMode: 'wave',
    targetWaves: 5,
  });
  const anySim = sim as unknown as {
    damageZombie: (z: { hp: number }, dmg: number, owner?: string) => void;
    zombies: Map<number, { hp: number }>;
  };
  let sawWaveStart = false;
  let sawWaveEnd = false;
  for (let i = 0; i < 30 * 240 && sim.phase !== 'gameover'; i++) {
    sim.tick(TICK_DT);
    for (const z of Array.from(anySim.zombies.values())) anySim.damageZombie(z, 1e9, 'bot');
    if (sim.events.some((e) => e.k === 'wave_start')) sawWaveStart = true;
    if (sim.events.some((e) => e.k === 'wave_end')) sawWaveEnd = true;
  }
  check('wave mode reaches victory after target waves', sim.victory && sim.phase === 'gameover', `phase=${sim.phase} wave=${sim.wave}`);
  check('wave start and end events emitted', sawWaveStart && sawWaveEnd);
}

// ---- 8. endless mode spawns continuously, no wave timer ----------------
{
  const sim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }], {
    seed: 9,
    gameMode: 'endless',
  });
  let spawned = 0;
  for (let i = 0; i < 30 * 40; i++) {
    sim.tick(TICK_DT);
    spawned = Math.max(spawned, sim.zombies.size);
  }
  check('endless starts active with no waves', sim.phase !== 'prep' && sim.wave === 0, `phase=${sim.phase}`);
  check('endless spawns a continuous horde', spawned > 8, `max alive ${spawned}`);
  check('endless has no victory', sim.victory === false);
}

// ---- 9. 600 zombie cap ------------------------------------------------
{
  const sim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }], { seed: 11, gameMode: 'endless' });
  const anySim = sim as unknown as { spawnOne: () => void };
  for (let i = 0; i < 900; i++) anySim.spawnOne();
  check('zombie population capped at 600', sim.zombies.size <= 600, `${sim.zombies.size}`);
}

// ---- 10. snapshot includes expected fields ----------------------------
{
  const sim = new GameSim('solo', [{ id: 'bot', name: 'Bot' }], { seed: 42 });
  for (let i = 0; i < 10; i++) sim.tick(TICK_DT);
  const snap = sim.snapshotFor('bot');
  check(
    'snapshot is complete',
    !!snap.workshop && !!snap.tech && Array.isArray(snap.players) && Array.isArray(snap.turrets) && snap.you === 'bot',
  );
}

void MAP_H;

console.log(failures === 0 ? '\nALL SIM TEST CHECKS PASSED' : `\n${failures} SIM TEST CHECK(S) FAILED`);
if (failures > 0) process.exit(1);
